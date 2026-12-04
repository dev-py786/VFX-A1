import 'dotenv/config';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import express from 'express';
import { z } from 'zod';
import {
  isGeminiConfigured,
  MediaPartInputSchema,
  runGeminiPromptAndShotGeneration,
  runGeminiReferenceAnalysis,
} from './server/gemini-adapter.ts';
import { safeOutboundFetch, validateOutboundUrl, validateSecretEnvVarName } from './server/ssrf.ts';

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

const app = express();
app.disable('x-powered-by');
app.use(express.json({ limit: '25mb' }));

// Health check (exposes boolean availability only, never key values)
app.get('/api/health', (_req, res) => {
  res.json({
    ok: true,
    geminiConfigured: isGeminiConfigured(),
    timestamp: new Date().toISOString(),
  });
});

// API Hub runtime status & sanitized request logs
app.get('/api/hub/status', (req, res) => {
  const envNamesParam = typeof req.query.envVars === 'string' ? req.query.envVars : '';
  const requestedVars = envNamesParam
    .split(',')
    .map((s) => s.trim())
    .filter((s) => s.length > 0)
    .slice(0, 20);

  const secretAvailability: Record<string, boolean> = {
    GEMINI_API_KEY: isGeminiConfigured(),
  };

  for (const varName of requestedVars) {
    if (validateSecretEnvVarName(varName)) {
      const val = process.env[varName];
      secretAvailability[varName] = Boolean(val && val.trim().length > 0);
    }
  }

  res.json({
    secretAvailability,
    logs: requestLogs,
  });
});

const TestConnectionSchema = z.object({
  connectionName: z.string().min(1).max(120),
  providerKey: z.string().min(1).max(60),
  baseUrl: z.string().max(500).optional().default(''),
  protocol: z.enum(['REST/JSON', 'GraphQL', 'WebSocket', 'Webhook']),
  secretEnvVarName: z.string().max(80).optional().default(''),
  timeoutMs: z.number().int().min(1000).max(60000).optional().default(8000),
});

app.post('/api/hub/test-connection', async (req, res) => {
  const started = Date.now();
  const parsed = TestConnectionSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ ok: false, message: 'Invalid connection test payload.' });
    return;
  }

  const { connectionName, providerKey, baseUrl, protocol, secretEnvVarName, timeoutMs } = parsed.data;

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

  if (providerKey === 'gemini') {
    const configured = isGeminiConfigured();
    const log = pushLog({
      providerName: connectionName,
      taskType: 'connection_test',
      durationMs: Date.now() - started,
      status: configured ? 'succeeded' : 'failed',
      message: configured
        ? 'GEMINI_API_KEY detected in server environment.'
        : 'GEMINI_API_KEY is missing in Google AI Studio Secrets.',
    });
    res.status(configured ? 200 : 503).json({
      ok: configured,
      eventId: log.eventId,
      latencyMs: log.durationMs,
      secretConfigured: configured,
      message: log.message,
    });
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

  let secretConfigured = true;
  const headers: Record<string, string> = { Accept: 'application/json' };
  if (secretEnvVarName.trim()) {
    if (!validateSecretEnvVarName(secretEnvVarName)) {
      res.status(400).json({ ok: false, message: 'Invalid Secret Env Var name format.' });
      return;
    }
    const secretValue = process.env[secretEnvVarName.trim()];
    secretConfigured = Boolean(secretValue && secretValue.trim().length > 0);
    if (secretConfigured && secretValue) {
      headers['Authorization'] = `Bearer ${secretValue}`;
    }
  }

  try {
    const probe = await safeOutboundFetch(urlCheck.normalizedUrl!, {
      method: 'GET',
      headers,
      timeoutMs,
    });
    const log = pushLog({
      providerName: connectionName,
      taskType: 'connection_test',
      durationMs: probe.latencyMs,
      status: probe.ok ? 'succeeded' : 'failed',
      message: `HTTP ${probe.status} from ${urlCheck.hostname} (${secretConfigured ? 'Secret bound' : 'No server secret set'})`,
    });
    res.json({
      ok: probe.ok,
      status: probe.status,
      latencyMs: probe.latencyMs,
      secretConfigured,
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
    res.status(502).json({ ok: false, eventId: log.eventId, secretConfigured, message: msg });
  }
});

const AnalyzeRequestSchema = z.object({
  projectName: z.string().min(1).max(200),
  musicGenreStyle: z.string().max(150).default(''),
  outputLanguage: z.string().max(60).default('English'),
  modelName: z.string().max(80).optional(),
  assets: z.array(MediaPartInputSchema).max(16),
});

app.post('/api/ai/analyze', async (req, res) => {
  const started = Date.now();
  if (!isGeminiConfigured()) {
    const log = pushLog({
      providerName: 'Gemini Server-Side Adapter',
      taskType: 'reference_analysis',
      durationMs: Date.now() - started,
      status: 'failed',
      message: 'GEMINI_API_KEY is not configured in Settings > Secrets.',
    });
    res.status(503).json({
      ok: false,
      eventId: log.eventId,
      message: 'Gemini API key is not configured in Google AI Studio Secrets. Please add GEMINI_API_KEY to run live AI analysis.',
    });
    return;
  }

  const parsed = AnalyzeRequestSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ ok: false, message: 'Invalid analysis request payload.' });
    return;
  }

  try {
    const out = await runGeminiReferenceAnalysis(parsed.data);
    const log = pushLog({
      providerName: `Gemini (${out.modelUsed})`,
      taskType: 'reference_analysis',
      durationMs: Date.now() - started,
      status: 'succeeded',
      message: `Analyzed ${parsed.data.assets.length} project asset(s).`,
    });
    res.json({ ok: true, eventId: log.eventId, modelUsed: out.modelUsed, analysis: out.result });
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Gemini analysis failed.';
    const log = pushLog({
      providerName: 'Gemini Server-Side Adapter',
      taskType: 'reference_analysis',
      durationMs: Date.now() - started,
      status: 'failed',
      message: msg.slice(0, 220),
    });
    res.status(502).json({
      ok: false,
      eventId: log.eventId,
      message: `AI analysis could not be completed (${log.eventId}). ${msg}`,
    });
  }
});

const GenerateRequestSchema = z.object({
  projectSummaryJson: z.string().min(2).max(30000),
  referenceMappingText: z.string().min(2).max(4000),
  targetDurationSec: z.number().min(2).max(180),
  outputLanguage: z.string().max(60).default('English'),
  detailMode: z.enum(['short', 'standard', 'detailed']).default('standard'),
  modelName: z.string().max(80).optional(),
});

app.post('/api/ai/generate-prompts', async (req, res) => {
  const started = Date.now();
  if (!isGeminiConfigured()) {
    const log = pushLog({
      providerName: 'Gemini Server-Side Adapter',
      taskType: 'prompt_generation',
      durationMs: Date.now() - started,
      status: 'failed',
      message: 'GEMINI_API_KEY is not configured in Settings > Secrets.',
    });
    res.status(503).json({
      ok: false,
      eventId: log.eventId,
      message: 'Gemini API key is not configured in Google AI Studio Secrets. Please add GEMINI_API_KEY to run AI generation.',
    });
    return;
  }

  const parsed = GenerateRequestSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ ok: false, message: 'Invalid prompt generation request payload.' });
    return;
  }

  try {
    const out = await runGeminiPromptAndShotGeneration(parsed.data);
    const log = pushLog({
      providerName: `Gemini (${out.modelUsed})`,
      taskType: 'prompt_generation',
      durationMs: Date.now() - started,
      status: 'succeeded',
      message: `Generated ${out.bundle.shots.length} shots and ${out.bundle.variations.length} variations.`,
    });
    res.json({ ok: true, eventId: log.eventId, modelUsed: out.modelUsed, bundle: out.bundle });
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Gemini prompt generation failed.';
    const log = pushLog({
      providerName: 'Gemini Server-Side Adapter',
      taskType: 'prompt_generation',
      durationMs: Date.now() - started,
      status: 'failed',
      message: msg.slice(0, 220),
    });
    res.status(502).json({
      ok: false,
      eventId: log.eventId,
      message: `Prompt generation failed (${log.eventId}). ${msg}`,
    });
  }
});

async function startServer() {
  const port = 3000;
  const isProd = process.env.NODE_ENV === 'production' && fs.existsSync(path.resolve('dist/index.html'));

  if (!isProd) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve('dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(port, '0.0.0.0', () => {
    console.log(`FARAZ_VFX AI Studio server listening on http://0.0.0.0:${port}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
