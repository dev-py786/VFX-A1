import 'dotenv/config';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import express from 'express';
import { z } from 'zod';
import { MediaPartInputSchema } from './server/gemini-adapter.ts';
import {
  getProviderAvailability,
  isProviderConfigured,
  runProviderPromptAndShotGeneration,
  runProviderReferenceAnalysis,
  runProviderAgentTurn,
  testNativeProviderConnection,
} from './server/ai-provider-adapters.ts';
import { safeOutboundFetch, validateOutboundUrl } from './server/ssrf.ts';
import { deleteStoredSecret, hasStoredSecret, setStoredSecret } from './server/secret-vault.ts';

interface ServerRequestLog {
  id: string;
  eventId: string;
  timestamp: string;
  providerName: string;
  taskType: string;
  durationMs: number;
  status: 'succeeded' | 'failed';
  message: string;
}

const requestLogs: ServerRequestLog[] = [];

function safeDiagnosticMessage(error: unknown): string {
  const raw = error instanceof Error ? error.message : String(error ?? 'Unknown error');
  return raw
    .replace(/(?:sk-ant-[A-Za-z0-9_-]{12,}|sk-[A-Za-z0-9_-]{12,}|AIza[0-9A-Za-z_-]{20,})/g, '[redacted]')
    .replace(/(api[_ -]?key|authorization|x-api-key)\s*[:=]\s*[^\s,;]+/gi, '$1=[redacted]')
    .replace(/[\r\n\t]+/g, ' ')
    .slice(0, 650);
}

function pushLog(entry: Omit<ServerRequestLog, 'id' | 'eventId' | 'timestamp'>) {
  const log: ServerRequestLog = {
    id: crypto.randomUUID(),
    eventId: `evt_${crypto.randomBytes(4).toString('hex')}`,
    timestamp: new Date().toISOString(),
    ...entry,
  };
  requestLogs.unshift(log);
  if (requestLogs.length > 80) requestLogs.length = 80;
  return log;
}

const APP_ROOT = process.env.VFX_APP_ROOT || process.cwd();

const app = express();
app.disable('x-powered-by');
app.use(express.json({ limit: '40mb' }));

// Small per-process abuse guard. Use a shared limiter (e.g. Redis) before horizontal
// scaling; never trust X-Forwarded-For unless the deployment explicitly configures a proxy.
const rateBuckets = new Map<string, { count: number; resetAt: number }>();
function rateLimit(maxRequests: number, windowMs: number) {
  return (req: express.Request, res: express.Response, next: express.NextFunction) => {
    const key = req.ip || req.socket.remoteAddress || 'unknown';
    const now = Date.now();
    const bucket = rateBuckets.get(key);
    if (!bucket || bucket.resetAt <= now) {
      rateBuckets.set(key, { count: 1, resetAt: now + windowMs });
      next();
      return;
    }
    if (bucket.count >= maxRequests) {
      res.setHeader('Retry-After', String(Math.ceil((bucket.resetAt - now) / 1000)));
      res.status(429).json({ ok: false, message: 'Rate limit exceeded. Please retry later.' });
      return;
    }
    bucket.count += 1;
    next();
  };
}

// Periodically discard expired buckets to keep memory bounded.
const rateLimitCleanup = setInterval(() => {
  const now = Date.now();
  for (const [key, value] of rateBuckets) if (value.resetAt <= now) rateBuckets.delete(key);
}, 60_000);
rateLimitCleanup.unref();

// Health check (exposes boolean availability only, never key values)
app.get('/api/health', (_req, res) => {
  res.json({
    ok: true,
    geminiConfigured: isProviderConfigured('gemini'),
    providerAvailability: getProviderAvailability(),
    timestamp: new Date().toISOString(),
  });
});

// API Hub runtime status & sanitized request logs
app.get('/api/hub/status', (_req, res) => {
  // Only expose boolean availability for known provider secrets, never their values.
  res.setHeader('Cache-Control', 'no-store');
  res.json({
    secretAvailability: {
      GEMINI_API_KEY: isProviderConfigured('gemini'),
      OPENAI_API_KEY: isProviderConfigured('openai'),
      ANTHROPIC_API_KEY: isProviderConfigured('anthropic'),
    },
    logs: requestLogs,
  });
});

const NativeProviderSchema = z.enum(['gemini', 'openai', 'anthropic']);
const NATIVE_PROVIDER_ENV_KEYS = {
  gemini: 'GEMINI_API_KEY',
  openai: 'OPENAI_API_KEY',
  anthropic: 'ANTHROPIC_API_KEY',
} as const;

// This server is intentionally loopback-only. Do not expose credential management
// on a public interface without adding real user authentication and CSRF protection.
function requireLoopback(req: express.Request, res: express.Response): boolean {
  const remote = req.socket.remoteAddress || '';
  const allowed = remote === '127.0.0.1' || remote === '::1' || remote === '::ffff:127.0.0.1';
  if (!allowed) res.status(403).json({ ok: false, message: 'Credential management is only available from this device.' });
  return allowed;
}

app.get('/api/hub/secrets/status', (req, res) => {
  if (!requireLoopback(req, res)) return;
  res.setHeader('Cache-Control', 'no-store');
  const providers = Object.fromEntries(
    (['gemini', 'openai', 'anthropic'] as const).map((provider) => {
      const environmentConfigured = Boolean(process.env[NATIVE_PROVIDER_ENV_KEYS[provider]]?.trim());
      const managed = hasStoredSecret(provider);
      return [provider, {
        configured: managed || environmentConfigured,
        managed,
        environmentConfigured,
        source: managed ? 'application-vault' : environmentConfigured ? 'environment' : 'missing',
      }];
    }),
  );
  res.json({ providers });
});

const SaveSecretSchema = z.object({
  apiKey: z.string().trim().min(1).max(4096),
});

app.put('/api/hub/secrets/:providerKey', rateLimit(12, 60_000), (req, res) => {
  if (!requireLoopback(req, res)) return;
  const providerResult = NativeProviderSchema.safeParse(req.params.providerKey);
  const secretResult = SaveSecretSchema.safeParse(req.body);
  if (!providerResult.success || !secretResult.success) {
    res.status(400).json({ ok: false, message: 'Invalid provider or API key.' });
    return;
  }
  try {
    setStoredSecret(providerResult.data, secretResult.data.apiKey);
    res.setHeader('Cache-Control', 'no-store');
    res.json({ ok: true, configured: true, managed: true });
  } catch (error) {
    res.status(500).json({ ok: false, message: error instanceof Error ? error.message : 'Could not save API key.' });
  }
});

app.delete('/api/hub/secrets/:providerKey', rateLimit(12, 60_000), (req, res) => {
  if (!requireLoopback(req, res)) return;
  const providerResult = NativeProviderSchema.safeParse(req.params.providerKey);
  if (!providerResult.success) {
    res.status(400).json({ ok: false, message: 'Invalid provider.' });
    return;
  }
  try {
    deleteStoredSecret(providerResult.data);
    const environmentConfigured = Boolean(process.env[NATIVE_PROVIDER_ENV_KEYS[providerResult.data]]?.trim());
    res.setHeader('Cache-Control', 'no-store');
    res.json({ ok: true, configured: environmentConfigured, managed: false, environmentConfigured });
  } catch (error) {
    res.status(500).json({ ok: false, message: error instanceof Error ? error.message : 'Could not delete API key.' });
  }
});

const TestConnectionSchema = z.object({
  connectionName: z.string().min(1).max(120),
  providerKey: z.string().min(1).max(60),
  modelName: z.string().max(100).optional(),
  baseUrl: z.string().max(500).optional().default(''),
  protocol: z.enum(['REST/JSON', 'GraphQL', 'WebSocket', 'Webhook']),
  timeoutMs: z.number().int().min(1000).max(60000).optional().default(8000),
});

app.post('/api/hub/test-connection', rateLimit(20, 60_000), async (req, res) => {
  const started = Date.now();
  const parsed = TestConnectionSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ ok: false, message: 'Invalid connection test payload.' });
    return;
  }

  const { connectionName, providerKey, modelName, baseUrl, protocol, timeoutMs } = parsed.data;

  if (protocol !== 'REST/JSON') {
    const log = pushLog({
      providerName: connectionName,
      taskType: 'connection_test',
      durationMs: Date.now() - started,
      status: 'failed',
      message: `${protocol} adapter is not enabled in v1; only REST/JSON and built-in Gemini are active.`,
    });
    res.status(400).json({ ok: false, eventId: log.eventId, message: log.message });
    return;
  }

  if (providerKey === 'gemini' || providerKey === 'openai' || providerKey === 'anthropic') {
    try {
      const result = await testNativeProviderConnection(providerKey, timeoutMs, modelName);
      const log = pushLog({
        providerName: connectionName,
        taskType: 'connection_test',
        durationMs: result.latencyMs,
        status: 'succeeded',
        message: result.message,
      });
      res.json({ ...result, eventId: log.eventId });
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Provider connection test failed.';
      const log = pushLog({
        providerName: connectionName,
        taskType: 'connection_test',
        durationMs: Date.now() - started,
        status: 'failed',
        message,
      });
      res.status(503).json({
        ok: false,
        eventId: log.eventId,
        latencyMs: Date.now() - started,
        secretConfigured: isProviderConfigured(providerKey),
        message,
      });
    }
    return;
  }

  if (!baseUrl.trim()) {
    const log = pushLog({
      providerName: connectionName,
      taskType: 'connection_test',
      durationMs: Date.now() - started,
      status: 'failed',
      message: 'No Base URL configured for this external adapter slot.',
    });
    res.status(400).json({ ok: false, eventId: log.eventId, message: log.message });
    return;
  }

  const urlCheck = validateOutboundUrl(baseUrl);
  if (!urlCheck.valid) {
    const log = pushLog({
      providerName: connectionName,
      taskType: 'connection_test',
      durationMs: Date.now() - started,
      status: 'failed',
      message: `URL blocked by server security policy: ${urlCheck.error}`,
    });
    res.status(400).json({ ok: false, eventId: log.eventId, message: log.message });
    return;
  }

  // A user-controlled URL must never receive an arbitrary server environment secret.
  // This endpoint is a public connectivity probe only; authenticated provider calls
  // must be implemented through a fixed, server-owned provider adapter.
  try {
    const probe = await safeOutboundFetch(urlCheck.normalizedUrl!, {
      method: 'GET',
      headers: { Accept: 'application/json' },
      timeoutMs,
    });
    const log = pushLog({
      providerName: connectionName,
      taskType: 'connection_test',
      durationMs: probe.latencyMs,
      status: probe.ok ? 'succeeded' : 'failed',
      message: `HTTP ${probe.status} from ${urlCheck.hostname}; no server Secret was sent.`,
    });
    res.json({
      ok: probe.ok,
      status: probe.status,
      latencyMs: probe.latencyMs,
      secretConfigured: false,
      eventId: log.eventId,
      message: log.message,
    });
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Connection test failed.';
    const log = pushLog({
      providerName: connectionName,
      taskType: 'connection_test',
      durationMs: Date.now() - started,
      status: 'failed',
      message: msg,
    });
    res.status(502).json({ ok: false, eventId: log.eventId, secretConfigured: false, message: msg });
  }
});

const AnalyzeRequestSchema = z.object({
  projectName: z.string().min(1).max(200),
  musicGenreStyle: z.string().max(150).default(''),
  outputLanguage: z.string().max(60).default('English'),
  modelName: z.string().max(80).optional(),
  assets: z.array(MediaPartInputSchema).max(16),
  providerKey: z.enum(['gemini', 'openai', 'anthropic']).default('gemini'),
});

app.post('/api/ai/analyze', rateLimit(8, 60_000), async (req, res) => {
  const started = Date.now();
  const parsed = AnalyzeRequestSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ ok: false, message: 'Invalid analysis request payload.' });
    return;
  }
  const providerKey = parsed.data.providerKey;
  if (!isProviderConfigured(providerKey)) {
    const envKey = { gemini: 'GEMINI_API_KEY', openai: 'OPENAI_API_KEY', anthropic: 'ANTHROPIC_API_KEY' }[providerKey];
    const log = pushLog({
      providerName: providerKey,
      taskType: 'reference_analysis',
      durationMs: Date.now() - started,
      status: 'failed',
      message: envKey + ' is not configured in the server environment.',
    });
    res.status(503).json({
      ok: false,
      eventId: log.eventId,
      message: 'The selected ' + providerKey + ' provider is not configured. Add ' + envKey + ' to server Secrets, then retry.',
    });
    return;
  }

  try {
    const out = await runProviderReferenceAnalysis(providerKey, parsed.data);
    const log = pushLog({
      providerName: providerKey + ' (' + out.modelUsed + ')',
      taskType: 'reference_analysis',
      durationMs: Date.now() - started,
      status: 'succeeded',
      message: `Analyzed ${parsed.data.assets.length} project asset(s).`,
    });
    res.json({ ok: true, eventId: log.eventId, modelUsed: out.modelUsed, analysis: out.result });
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Provider analysis failed.';
    const log = pushLog({
      providerName: providerKey + ' Server-Side Adapter',
      taskType: 'reference_analysis',
      durationMs: Date.now() - started,
      status: 'failed',
      message: 'Provider request failed. Details are withheld from public API logs.',
    });
    res.status(502).json({
      ok: false,
      eventId: log.eventId,
      message: `AI analysis could not be completed (${log.eventId}). Check server logs and provider configuration.`,
    });
  }
});

const GenerateRequestSchema = z.object({
  projectSummaryJson: z.string().min(2).max(30000),
  referenceMappingText: z.string().min(2).max(12000),
  referenceMedia: z.array(MediaPartInputSchema).max(16).default([]),
  targetDurationSec: z.number().min(2).max(180),
  outputLanguage: z.string().max(60).default('English'),
  detailMode: z.enum(['short', 'standard', 'detailed']).default('standard'),
  modelName: z.string().max(80).optional(),
  providerKey: z.enum(['gemini', 'openai', 'anthropic']).default('gemini'),
  sceneReferenceImageDataUrl: z.string().max(1_400_000).regex(/^data:image\/jpeg;base64,[A-Za-z0-9+/=]+$/).optional(),
});

app.post('/api/ai/generate-prompts', rateLimit(12, 60_000), async (req, res) => {
  const started = Date.now();
  const parsed = GenerateRequestSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ ok: false, message: 'Invalid prompt generation request payload.' });
    return;
  }
  const providerKey = parsed.data.providerKey;
  if (!isProviderConfigured(providerKey)) {
    const envKey = { gemini: 'GEMINI_API_KEY', openai: 'OPENAI_API_KEY', anthropic: 'ANTHROPIC_API_KEY' }[providerKey];
    const log = pushLog({
      providerName: providerKey,
      taskType: 'prompt_generation',
      durationMs: Date.now() - started,
      status: 'failed',
      message: envKey + ' is not configured in the server environment.',
    });
    res.status(503).json({
      ok: false,
      eventId: log.eventId,
      message: 'The selected ' + providerKey + ' provider is not configured. Add ' + envKey + ' to server Secrets, then retry.',
    });
    return;
  }

  try {
    const out = await runProviderPromptAndShotGeneration(providerKey, parsed.data);
    const log = pushLog({
      providerName: providerKey + ' (' + out.modelUsed + ')',
      taskType: 'prompt_generation',
      durationMs: Date.now() - started,
      status: 'succeeded',
      message: `Generated ${out.bundle.shots.length} shots and ${out.bundle.variations.length} variations.`,
    });
    res.json({ ok: true, eventId: log.eventId, modelUsed: out.modelUsed, bundle: out.bundle });
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Provider prompt generation failed.';
    const log = pushLog({
      providerName: providerKey + ' Server-Side Adapter',
      taskType: 'prompt_generation',
      durationMs: Date.now() - started,
      status: 'failed',
      message: msg.slice(0, 220),
    });
    res.status(502).json({
      ok: false,
      eventId: log.eventId,
      message: `Prompt generation failed (${log.eventId}). Check server logs and provider configuration.`,
    });
  }
});

async function startServer() {
  const port = Number(process.env.PORT || 3000);
  const isProd = process.env.NODE_ENV === 'production' && fs.existsSync(path.join(APP_ROOT, 'dist', 'index.html'));

  if (!isProd) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.join(APP_ROOT, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(port, '127.0.0.1', () => {
    console.log(`VFX server listening on http://0.0.0.0:${port}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});


const AgentRequestSchema = z.object({
  providerKey: z.enum(['gemini', 'openai', 'anthropic']).default('gemini'),
  modelName: z.string().max(100).optional(),
  messages: z.array(z.object({
    role: z.enum(['user', 'assistant']),
    content: z.string().min(1).max(7000),
  })).min(1).max(14),
  projectContext: z.string().min(2).max(28000),
  skills: z.array(z.object({
    name: z.string().min(1).max(100),
    description: z.string().max(500),
    instructions: z.string().min(1).max(2500),
    toolIds: z.array(z.string().max(80)).max(24),
  })).max(12).default([]),
  finalizeOnly: z.boolean().default(false),
});

app.post('/api/ai/agent', rateLimit(18, 60_000), async (req, res) => {
  const started = Date.now();
  const parsed = AgentRequestSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ ok: false, message: 'Invalid Agent request payload.' });
    return;
  }
  const providerKey = parsed.data.providerKey;
  if (!isProviderConfigured(providerKey)) {
    const envKey = { gemini: 'GEMINI_API_KEY', openai: 'OPENAI_API_KEY', anthropic: 'ANTHROPIC_API_KEY' }[providerKey];
    res.status(503).json({
      ok: false,
      message: 'The selected ' + providerKey + ' provider is not configured. Add its API key in API Hub, then retry.',
    });
    return;
  }

  try {
    const out = await runProviderAgentTurn(providerKey, parsed.data);
    const log = pushLog({
      providerName: providerKey + ' (' + out.modelUsed + ')',
      taskType: 'ai_agent',
      durationMs: Date.now() - started,
      status: 'succeeded',
      message: 'Agent returned ' + out.actions.length + ' tool action(s).',
    });
    res.json({
      ok: true,
      eventId: log.eventId,
      modelUsed: out.modelUsed,
      reply: out.reply,
      actions: out.actions,
    });
  } catch (error) {
    const diagnostic = safeDiagnosticMessage(error);
    const requestedModel = parsed.data.modelName?.trim() || '(provider default)';
    const message = providerKey.toUpperCase() + ' Agent request failed using ' + requestedModel + ': ' + diagnostic;
    const log = pushLog({
      providerName: providerKey + ' Agent Adapter (' + requestedModel + ')',
      taskType: 'ai_agent',
      durationMs: Date.now() - started,
      status: 'failed',
      message,
    });
    console.error('[VFX Agent ' + log.eventId + '] ' + message);
    res.status(502).json({
      ok: false,
      eventId: log.eventId,
      message: message + ' · Event: ' + log.eventId,
    });
  }
});
