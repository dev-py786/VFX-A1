import { useEffect, useState } from 'react';
import {
  Activity,
  CheckCircle2,
  FileJson,
  Lock,
  Plus,
  Pencil,
  RefreshCw,
  Server,
  ShieldCheck,
  Trash2,
  XCircle,
} from 'lucide-react';
import type {
  ApiConnectionMetadata,
  ApiProtocol,
  ApiRequestLog,
  AuthMethod,
  ProviderCategory,
  ProviderModel,
  TaskRoutingRule,
  UserRole,
} from '../../types/studio';
import { fetchHubStatus, testHubConnection } from '../../services/studioApi';
import { parseOpenApiSpecSafe } from '../../lib/studio-logic';
import { ConfirmDialog } from '../../components/ConfirmDialog';
import { ApiCredentialsPanel } from './ApiCredentialsPanel';

import { useUiLanguage, translateUiText } from '../../lib/i18n';

interface ApiHubPageProps {
  role: UserRole;
  connections: ApiConnectionMetadata[];
  models: ProviderModel[];
  routing: TaskRoutingRule[];
  onUpdateConnections: (next: ApiConnectionMetadata[]) => void;
  onUpdateModels: (next: ProviderModel[]) => void;
  onUpdateRouting: (next: TaskRoutingRule[]) => void;
  onProviderAvailabilityChange: () => Promise<void>;
}

type HubTab = 'overview' | 'wizard' | 'models' | 'routing' | 'logs';

export function ApiHubPage({
  role,
  connections,
  models,
  routing,
  onUpdateConnections,
  onUpdateModels,
  onUpdateRouting,
  onProviderAvailabilityChange,
}: ApiHubPageProps) {
  const uiLanguage = useUiLanguage();
  const tx = (value: string) => translateUiText(uiLanguage, value);
  const [tab, setTab] = useState<HubTab>('overview');
  const [logs, setLogs] = useState<ApiRequestLog[]>([]);
  const [secretAvailability, setSecretAvailability] = useState<Record<string, boolean>>({});
  const [testingId, setTestingId] = useState<string | null>(null);
  const [testBanner, setTestBanner] = useState<{ ok: boolean; text: string } | null>(null);
  const [pendingDelete, setPendingDelete] = useState<ApiConnectionMetadata | null>(null);
  const [editingConnection, setEditingConnection] = useState<ApiConnectionMetadata | null>(null);
  const [modelDrafts, setModelDrafts] = useState<Record<string, string>>({});

  // Add Connection Wizard state
  const [newName, setNewName] = useState('');
  const [newDesc, setNewDesc] = useState('');
  const [newCategory, setNewCategory] = useState<ProviderCategory>('Custom REST API');
  const [newProtocol, setNewProtocol] = useState<ApiProtocol>('REST/JSON');
  const [newBaseUrl, setNewBaseUrl] = useState('');
  const [newApiVersion, setNewApiVersion] = useState('v1');
  const [newModelName, setNewModelName] = useState('');
  const [newAuthMethod, setNewAuthMethod] = useState<AuthMethod>('None');
  const [newSecretVar, setNewSecretVar] = useState('');
  const [newTimeoutMs, setNewTimeoutMs] = useState(15000);
  const [newRetryCount, setNewRetryCount] = useState(1);
  const [newRateLimitRpm, setNewRateLimitRpm] = useState(20);
  const [openApiText, setOpenApiText] = useState('');
  const [wizardError, setWizardError] = useState<string | null>(null);
  const [importedEndpoints, setImportedEndpoints] = useState<ApiConnectionMetadata['endpoints']>([]);

  const isAdmin = role === 'admin';

  const refreshHubStatus = async () => {
    try {
      const data = await fetchHubStatus([]);
      setSecretAvailability(data.secretAvailability);
      setLogs(data.logs);
    } catch {
      // ignore transient poll error
    }
  };

  useEffect(() => {
    refreshHubStatus();
  }, [connections.length]);

  const handleTest = async (conn: ApiConnectionMetadata) => {
    setTestingId(conn.id);
    setTestBanner(null);
    try {
      const res = await testHubConnection(conn);
      setTestBanner({ ok: res.ok, text: `${conn.name}: ${res.message}` });
      const updated = connections.map((c) =>
        c.id === conn.id
          ? {
              ...c,
              status: res.ok ? ('Healthy' as const) : ('Error' as const),
              lastTestedAt: new Date().toISOString(),
              lastTestMessage: res.message,
              lastLatencyMs: res.latencyMs,
              secretConfiguredOnServer: res.secretConfigured,
            }
          : c,
      );
      onUpdateConnections(updated);
      await refreshHubStatus();
      await onProviderAvailabilityChange();
    } catch (err) {
      setTestBanner({
        ok: false,
        text: err instanceof Error ? err.message : 'Connection test failed.',
      });
    } finally {
      setTestingId(null);
    }
  };

  const handleParseOpenApi = () => {
    setWizardError(null);
    try {
      const parsed = parseOpenApiSpecSafe(openApiText);
      if (!newName.trim()) setNewName(parsed.title);
      if (parsed.baseUrl) setNewBaseUrl(parsed.baseUrl);
      if (parsed.version) setNewApiVersion(parsed.version);
      setImportedEndpoints(parsed.endpoints);
    } catch (err) {
      setWizardError(err instanceof Error ? err.message : 'Failed to parse OpenAPI JSON.');
    }
  };

  const handleAddConnection = (e: React.FormEvent) => {
    e.preventDefault();
    setWizardError(null);
    if (!isAdmin) {
      setWizardError('Admin role required to add provider connections.');
      return;
    }
    if (!newName.trim()) {
      setWizardError('Connection name is required.');
      return;
    }
    if (newProtocol !== 'REST/JSON') {
      setWizardError(`${newProtocol} adapter is not enabled in v1. Select REST/JSON.`);
      return;
    }

    if (editingConnection) {
      const updated: ApiConnectionMetadata = {
        ...editingConnection,
        name: newName.trim(),
        description: newDesc.trim() || 'Custom REST adapter connection.',
        category: newCategory,
        protocol: newProtocol,
        protocolEnabled: true,
        baseUrl: newBaseUrl.trim(),
        apiVersion: newApiVersion.trim() || 'v1',
        modelName: newModelName.trim() || 'default',
        authMethod: newAuthMethod,
        secretEnvVarName: newSecretVar.trim(),
        timeoutMs: newTimeoutMs,
        retryCount: newRetryCount,
        rateLimitRpm: newRateLimitRpm,
        endpoints: importedEndpoints,
        status: 'Unconfigured',
      };
      onUpdateConnections(connections.map((item) => item.id === editingConnection.id ? updated : item));
    } else {
      const conn: ApiConnectionMetadata = {
        id: 'conn-' + Date.now().toString(36),
        name: newName.trim(),
        description: newDesc.trim() || 'Custom REST adapter connection.',
        category: newCategory,
        providerKey: 'custom-rest',
        protocol: newProtocol,
        protocolEnabled: true,
        baseUrl: newBaseUrl.trim(),
        apiVersion: newApiVersion.trim() || 'v1',
        modelName: newModelName.trim() || 'default',
        authMethod: newAuthMethod,
        secretEnvVarName: newSecretVar.trim(),
        timeoutMs: newTimeoutMs,
        retryCount: newRetryCount,
        rateLimitRpm: newRateLimitRpm,
        status: 'Unconfigured',
        endpoints: importedEndpoints,
        isBuiltIn: false,
      };
      onUpdateConnections([...connections, conn]);
    }
    setEditingConnection(null);
    setNewName('');
    setNewDesc('');
    setNewBaseUrl('');
    setNewModelName('');
    setNewSecretVar('');
    setOpenApiText('');
    setImportedEndpoints([]);
    setTab('overview');
  };

  const healthyCount = connections.filter(
    (c) => c.status === 'Healthy' || Boolean(c.secretEnvVarName && secretAvailability[c.secretEnvVarName]),
  ).length;
  const errorCount = connections.filter((c) => c.status === 'Error').length;

  return (
    <div className="vfx-page vfx-page-api-hub space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold text-slate-900 dark:text-zinc-100">
            {tx("API Hub & Provider Registry")}
          </h1>
          <p className="mt-1 text-xs text-slate-500 dark:text-zinc-400">
            {tx("Manage server-side AI adapters, endpoint schemas, model limits, and task routing. Raw secrets never enter browser storage.")}
          </p>
        </div>

        <button
          type="button"
          onClick={refreshHubStatus}
          className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-slate-200 dark:border-white/10 text-xs font-medium text-slate-700 dark:text-zinc-200 hover:bg-slate-100 dark:hover:bg-white/5 whitespace-nowrap shrink-0"
        >
          <RefreshCw className="h-3.5 w-3.5" />
          {tx("Refresh Status")}
        </button>
      </div>

      <section className="rounded-xl border border-violet-500/25 bg-violet-500/5 p-4 text-xs text-slate-700 dark:text-zinc-300">
        <p className="font-semibold text-slate-900 dark:text-white">{tx("Native AI provider setup")}</p>
        <p className="mt-1">{tx("You can enter, replace and delete Gemini, OpenAI and Anthropic API keys directly in the API Keys panel below. Keys are encrypted by the local server and are not stored in browser storage.")}</p>
        <p className="mt-1 text-slate-500 dark:text-zinc-400">{tx("OpenAI uses the Responses API and Anthropic uses the Messages API. These adapters pass text and images; raw music audio is currently sent only through Gemini.")}</p>
      </section>

      <ApiCredentialsPanel role={role} onStatusChange={() => {
        void refreshHubStatus();
        void onProviderAvailabilityChange();
      }} />

      {!isAdmin && (
        <div role="status" className="rounded-xl border border-amber-500/30 bg-amber-500/10 p-3.5 flex items-center gap-2.5 text-xs text-amber-800 dark:text-amber-200">
          <Lock className="h-4 w-4 shrink-0 text-amber-500" />
          <span>
            Standard User role active: API Hub configuration and connection management are restricted to Admins (switch role in Settings to manage).
          </span>
        </div>
      )}

      {/* Real Overview Stats (No fabricated telemetry) */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="rounded-xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#11131B] p-4">
          <div className="text-xs text-slate-500 dark:text-zinc-400">{tx("Registered Connections")}</div>
          <div className="mt-1 text-2xl font-semibold font-mono-tabular text-slate-900 dark:text-zinc-100">
            {connections.length}
          </div>
        </div>
        <div className="rounded-xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#11131B] p-4">
          <div className="text-xs text-slate-500 dark:text-zinc-400">{tx("Healthy / Active")}</div>
          <div className="mt-1 text-2xl font-semibold font-mono-tabular text-emerald-600 dark:text-emerald-400">
            {healthyCount}
          </div>
        </div>
        <div className="rounded-xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#11131B] p-4">
          <div className="text-xs text-slate-500 dark:text-zinc-400">{tx("Failed / Error")}</div>
          <div className="mt-1 text-2xl font-semibold font-mono-tabular text-red-500">
            {errorCount}
          </div>
        </div>
        <div className="rounded-xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#11131B] p-4">
          <div className="text-xs text-slate-500 dark:text-zinc-400">{tx("Server Logged Calls")}</div>
          <div className="mt-1 text-2xl font-semibold font-mono-tabular text-violet-600 dark:text-violet-400">
            {logs.length}
          </div>
        </div>
      </div>

      {/* Navigation Tabs */}
      <div className="flex flex-wrap items-center gap-1 p-1 rounded-xl bg-slate-100 dark:bg-[#11131B] border border-slate-200 dark:border-white/10 w-fit">
        {(
          [
            { id: 'overview', label: 'Connections' },
            { id: 'wizard', label: 'Add Connection & OpenAPI' },
            { id: 'models', label: 'Model Registry' },
            { id: 'routing', label: 'Task Routing' },
            { id: 'logs', label: `Request Logs (${logs.length})` },
          ] as const
        ).map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => { if (t.id === 'wizard') setEditingConnection(null); setTab(t.id); }}
            className={`px-3.5 py-1.5 rounded-lg text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
              tab === t.id
                ? 'bg-white dark:bg-violet-600 text-slate-900 dark:text-white shadow-xs'
                : 'text-slate-600 dark:text-zinc-400 hover:text-slate-900 dark:hover:text-zinc-100'
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {testBanner && (
        <div
          role="status"
          className={`rounded-xl border p-3.5 flex items-center gap-2.5 text-xs ${
            testBanner.ok
              ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300'
              : 'border-red-500/30 bg-red-500/10 text-red-600 dark:text-red-300'
          }`}
        >
          {testBanner.ok ? <CheckCircle2 className="h-4 w-4 shrink-0" /> : <XCircle className="h-4 w-4 shrink-0" />}
          <span>{testBanner.text}</span>
        </div>
      )}

      {/* TAB 1: Connections */}
      {tab === 'overview' && (
        <div className="space-y-4">
          {connections.map((conn) => {
            const secretOk = conn.secretEnvVarName
              ? Boolean(secretAvailability[conn.secretEnvVarName])
              : true;
            const effectiveStatus =
              conn.status !== 'Unconfigured'
                ? conn.status
                : ['gemini', 'openai', 'anthropic'].includes(conn.providerKey) && secretOk
                  ? 'Healthy'
                  : 'Unconfigured';

            return (
              <div
                key={conn.id}
                className="rounded-xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#11131B] p-5 space-y-3"
              >
                <div className="flex flex-wrap items-start justify-between gap-4">
                  <div className="space-y-1 min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <Server className="h-4 w-4 text-violet-500 shrink-0" />
                      <h2 className="text-sm font-semibold text-slate-900 dark:text-zinc-100">{conn.name}</h2>
                      <span
                        className={`text-xs font-mono-tabular font-medium ${
                          effectiveStatus === 'Healthy'
                            ? 'text-emerald-600 dark:text-emerald-400'
                            : effectiveStatus === 'Error'
                              ? 'text-red-500'
                              : 'text-amber-600 dark:text-amber-400'
                        }`}
                      >
                        · {effectiveStatus}
                      </span>
                    </div>
                    <p className="text-xs text-slate-600 dark:text-zinc-400">{conn.description}</p>
                    <div className="flex flex-wrap items-center gap-2 text-[11px] font-mono-tabular text-slate-500 dark:text-zinc-400 pt-1">
                      <span>{conn.category}</span>
                      <span aria-hidden="true">·</span>
                      <span>{conn.protocol}</span>
                      <span aria-hidden="true">·</span>
                      <span>Model: {conn.modelName}</span>
                      {conn.isBuiltIn && ['gemini', 'openai', 'anthropic'].includes(conn.providerKey) && isAdmin && (
                        <label className="inline-flex items-center gap-1">
                          <span>{tx("Model ID")}</span>
                          <input
                            value={modelDrafts[conn.id] ?? conn.modelName}
                            onChange={(event) => setModelDrafts((current) => ({ ...current, [conn.id]: event.target.value }))}
                            className="w-44 rounded border border-slate-200 bg-slate-50 px-2 py-1 text-[11px] text-slate-800 dark:border-white/10 dark:bg-black/30 dark:text-zinc-100"
                            aria-label={tx("Model ID")}
                          />
                          <button
                            type="button"
                            onClick={() => {
                              const modelName = (modelDrafts[conn.id] ?? conn.modelName).trim();
                              if (!modelName) return;
                              onUpdateConnections(connections.map((item) => item.id === conn.id ? { ...item, modelName, status: 'Unconfigured' } : item));
                              setModelDrafts((current) => ({ ...current, [conn.id]: modelName }));
                            }}
                            className="rounded bg-violet-600 px-2 py-1 text-[10px] font-medium text-white hover:bg-violet-700"
                          >
                            {tx("Save")}
                          </button>
                        </label>
                      )}
                      {conn.secretEnvVarName && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span>
                            Secret Ref: {conn.secretEnvVarName} ({secretOk ? 'Configured on server' : 'Not set in Secrets'})
                          </span>
                        </>
                      )}
                      {conn.lastLatencyMs !== undefined && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span>Last Latency: {conn.lastLatencyMs} ms</span>
                        </>
                      )}
                    </div>
                    {conn.lastTestMessage && (
                      <p className="text-[11px] text-slate-500 dark:text-zinc-400">
                        Last Check: {conn.lastTestMessage}
                      </p>
                    )}
                  </div>

                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      disabled={testingId === conn.id}
                      onClick={() => handleTest(conn)}
                      className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-violet-600 hover:bg-violet-700 disabled:opacity-50 text-white text-xs font-medium whitespace-nowrap shrink-0"
                    >
                      <Activity className="h-3.5 w-3.5" />
                      {testingId === conn.id ? 'Testing...' : 'Test Connection'}
                    </button>
                    {!conn.isBuiltIn && isAdmin && (
                      <>
                        <button
                          type="button"
                          aria-label="Edit connection"
                          onClick={() => {
                            setEditingConnection(conn);
                            setNewName(conn.name);
                            setNewDesc(conn.description);
                            setNewCategory(conn.category);
                            setNewProtocol(conn.protocol);
                            setNewBaseUrl(conn.baseUrl);
                            setNewApiVersion(conn.apiVersion);
                            setNewModelName(conn.modelName);
                            setNewAuthMethod(conn.authMethod);
                            setNewSecretVar(conn.secretEnvVarName);
                            setNewTimeoutMs(conn.timeoutMs);
                            setNewRetryCount(conn.retryCount);
                            setNewRateLimitRpm(conn.rateLimitRpm);
                            setImportedEndpoints(conn.endpoints);
                            setWizardError(null);
                            setTab('wizard');
                          }}
                          className="p-1.5 rounded-lg border border-slate-200 dark:border-white/10 text-slate-500 hover:bg-slate-100 dark:hover:bg-white/5"
                        >
                          <Pencil className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          aria-label="Delete connection"
                          onClick={() => setPendingDelete(conn)}
                          className="p-1.5 rounded-lg border border-red-500/20 text-red-500 hover:bg-red-500/10"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </>
                    )}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* TAB 2: Add Connection Wizard + OpenAPI Schema Import */}
      {tab === 'wizard' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <form
            onSubmit={handleAddConnection}
            className="rounded-xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#11131B] p-5 space-y-4"
          >
            <div className="flex items-center justify-between border-b border-slate-200 dark:border-white/10 pb-3">
              <h2 className="text-base font-semibold text-slate-900 dark:text-zinc-100">
                {tx(editingConnection ? "Edit Provider Connection" : "Add Provider Connection")}
              </h2>
              <ShieldCheck className="h-4 w-4 text-emerald-500" />
            </div>

            {wizardError && (
              <div role="alert" className="rounded-lg border border-red-500/30 bg-red-500/10 p-3 text-xs text-red-600 dark:text-red-300">
                {wizardError}
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <label className="block">
                <span className="text-xs font-medium text-slate-700 dark:text-zinc-300">{tx("Connection Name")}</span>
                <input
                  type="text"
                  required
                  value={newName}
                  onChange={(e) => setNewName(e.target.value)}
                  placeholder={tx("e.g., Custom Lip-Sync Service")}
                  className="mt-1 w-full rounded-lg border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-black/30 px-3 py-2 text-xs text-slate-900 dark:text-zinc-100"
                />
              </label>

              <label className="block">
                <span className="text-xs font-medium text-slate-700 dark:text-zinc-300">{tx("Service Category")}</span>
                <select
                  value={newCategory}
                  onChange={(e) => setNewCategory(e.target.value as ProviderCategory)}
                  className="mt-1 w-full rounded-lg border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-black/30 px-3 py-2 text-xs text-slate-900 dark:text-zinc-100"
                >
                  <option value="Custom REST API">{tx("Custom REST API")}</option>
                  <option value="Video Generation">{tx("Video Generation")}</option>
                  <option value="Alignment / Lip Sync">{tx("Alignment / Lip Sync")}</option>
                  <option value="Image Understanding">{tx("Image Understanding")}</option>
                  <option value="Audio Understanding">{tx("Audio Understanding")}</option>
                  <option value="Video Understanding">{tx("Video Understanding")}</option>
                  <option value="Transcription">{tx("Transcription")}</option>
                  <option value="LLM / Text Generation">{tx("LLM / Text Generation")}</option>
                  <option value="Storage">{tx("Storage")}</option>
                </select>
              </label>

              <label className="block">
                <span className="text-xs font-medium text-slate-700 dark:text-zinc-300">{tx("Protocol")}</span>
                <select
                  value={newProtocol}
                  onChange={(e) => setNewProtocol(e.target.value as ApiProtocol)}
                  className="mt-1 w-full rounded-lg border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-black/30 px-3 py-2 text-xs text-slate-900 dark:text-zinc-100"
                >
                  <option value="REST/JSON">{tx("REST/JSON (Active)")}</option>
                  <option value="GraphQL">{tx("GraphQL (Adapter required)")}</option>
                  <option value="WebSocket">{tx("WebSocket (Adapter required)")}</option>
                  <option value="Webhook">{tx("Webhook (Adapter required)")}</option>
                </select>
              </label>

              <label className="block">
                <span className="text-xs font-medium text-slate-700 dark:text-zinc-300">{tx("Auth Method")}</span>
                <select
                  value={newAuthMethod}
                  onChange={(e) => setNewAuthMethod(e.target.value as AuthMethod)}
                  className="mt-1 w-full rounded-lg border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-black/30 px-3 py-2 text-xs text-slate-900 dark:text-zinc-100"
                >
                  <option value="None">{tx("None — public connectivity probe only")}</option>
                  <option value="Secret Reference" disabled>{tx("Server Secret Reference (not enabled yet)")}</option>
                  <option value="Bearer Token" disabled>{tx("Bearer Token (not enabled yet)")}</option>
                  <option value="API Key Header" disabled>{tx("API Key Header (not enabled yet)")}</option>
                  <option value="OAuth2" disabled>{tx("OAuth2 (not enabled yet)")}</option>
                </select>
              </label>
            </div>

            <label className="block">
              <span className="text-xs font-medium text-slate-700 dark:text-zinc-300">
                {tx("Base URL (HTTPS public endpoint; localhost/private IPs blocked server-side)")}
              </span>
              <input
                type="url"
                value={newBaseUrl}
                onChange={(e) => setNewBaseUrl(e.target.value)}
                placeholder={tx("https://api.example.com")}
                className="mt-1 w-full rounded-lg border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-black/30 px-3 py-2 text-xs font-mono-tabular text-slate-900 dark:text-zinc-100"
              />
            </label>

            <div className="rounded-lg border border-amber-500/30 bg-amber-500/5 p-3 text-xs text-amber-800 dark:text-amber-200">
              {tx("External connection tests currently send no credentials. Secret-backed requests are intentionally disabled until an authenticated, provider-specific server adapter is configured. Never paste API keys into this form.")}
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <label className="block">
                <span className="text-xs font-medium text-slate-700 dark:text-zinc-300">{tx("API Version")}</span>
                <input
                  type="text"
                  value={newApiVersion}
                  onChange={(e) => setNewApiVersion(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-black/30 px-3 py-2 text-xs font-mono-tabular text-slate-900 dark:text-zinc-100"
                />
              </label>
              <label className="block">
                <span className="text-xs font-medium text-slate-700 dark:text-zinc-300">{tx("Model Name")}</span>
                <input
                  type="text"
                  value={newModelName}
                  onChange={(e) => setNewModelName(e.target.value)}
                  placeholder={tx("e.g., align-v2")}
                  className="mt-1 w-full rounded-lg border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-black/30 px-3 py-2 text-xs font-mono-tabular text-slate-900 dark:text-zinc-100"
                />
              </label>
              <div className="flex items-end text-xs text-slate-500 dark:text-zinc-400">
                {tx("Secret management is not available for custom providers in this build.")}
              </div>
            </div>

            <div className="grid grid-cols-3 gap-3">
              <label className="block">
                <span className="text-xs text-slate-600 dark:text-zinc-400">{tx("Timeout (ms)")}</span>
                <input
                  type="number"
                  min={1000}
                  max={60000}
                  value={newTimeoutMs}
                  onChange={(e) => setNewTimeoutMs(Number(e.target.value) || 15000)}
                  className="mt-1 w-full rounded-lg border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-black/30 px-2.5 py-1.5 text-xs font-mono-tabular text-slate-900 dark:text-zinc-100"
                />
              </label>
              <label className="block">
                <span className="text-xs text-slate-600 dark:text-zinc-400">{tx("Retries")}</span>
                <input
                  type="number"
                  min={0}
                  max={3}
                  value={newRetryCount}
                  onChange={(e) => setNewRetryCount(Number(e.target.value) || 0)}
                  className="mt-1 w-full rounded-lg border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-black/30 px-2.5 py-1.5 text-xs font-mono-tabular text-slate-900 dark:text-zinc-100"
                />
              </label>
              <label className="block">
                <span className="text-xs text-slate-600 dark:text-zinc-400">{tx("Rate Limit (RPM)")}</span>
                <input
                  type="number"
                  min={1}
                  max={300}
                  value={newRateLimitRpm}
                  onChange={(e) => setNewRateLimitRpm(Number(e.target.value) || 20)}
                  className="mt-1 w-full rounded-lg border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-black/30 px-2.5 py-1.5 text-xs font-mono-tabular text-slate-900 dark:text-zinc-100"
                />
              </label>
            </div>

            <label className="block">
              <span className="text-xs font-medium text-slate-700 dark:text-zinc-300">{tx("Description")}</span>
              <input
                type="text"
                value={newDesc}
                onChange={(e) => setNewDesc(e.target.value)}
                placeholder={tx("Describe capabilities and constraints...")}
                className="mt-1 w-full rounded-lg border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-black/30 px-3 py-2 text-xs text-slate-900 dark:text-zinc-100"
              />
            </label>

            <button
              type="submit"
              disabled={!isAdmin}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-violet-600 hover:bg-violet-700 disabled:opacity-50 text-white text-xs font-medium"
            >
              <Plus className="h-4 w-4" />
              {tx(editingConnection ? "Save Changes" : "Save Connection Metadata")}
            </button>
          </form>

          {/* OpenAPI Schema Inspector */}
          <div className="rounded-xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#11131B] p-5 space-y-4">
            <div className="flex items-center gap-2 border-b border-slate-200 dark:border-white/10 pb-3">
              <FileJson className="h-4 w-4 text-violet-500" />
              <h2 className="text-base font-semibold text-slate-900 dark:text-zinc-100">
                {tx("OpenAPI JSON Schema Import (Metadata Only)")}
              </h2>
            </div>
            <p className="text-xs text-slate-500 dark:text-zinc-400">
              {tx("Paste an OpenAPI 3.x JSON document to extract endpoint definitions safely into the connection form. No external code is executed.")}
            </p>
            <textarea
              rows={9}
              aria-label={tx("OpenAPI JSON Input")}
              value={openApiText}
              onChange={(e) => setOpenApiText(e.target.value)}
              placeholder='{"openapi":"3.0.0","info":{"title":"Video API","version":"1.0"},"servers":[{"url":"https://api.example.com"}],"paths":{"/v1/generate":{"post":{"summary":"Generate clip"}}}}'
              className="w-full rounded-lg border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-black/30 p-3 text-xs font-mono-tabular text-slate-900 dark:text-zinc-100"
            />
            <button
              type="button"
              onClick={handleParseOpenApi}
              className="px-3.5 py-2 rounded-lg border border-slate-200 dark:border-white/10 text-xs font-medium text-slate-700 dark:text-zinc-200 hover:bg-slate-100 dark:hover:bg-white/5"
            >
              {tx("Parse OpenAPI Endpoints")}
            </button>

            {importedEndpoints.length > 0 && (
              <div className="space-y-1.5 pt-2 border-t border-slate-200 dark:border-white/10">
                <div className="text-xs font-semibold text-slate-700 dark:text-zinc-200">
                  Extracted Endpoints ({importedEndpoints.length})
                </div>
                {importedEndpoints.map((ep) => (
                  <div
                    key={ep.id}
                    className="text-xs font-mono-tabular text-slate-600 dark:text-zinc-300 flex items-center gap-2"
                  >
                    <span className="text-violet-500 font-semibold">{ep.method}</span>
                    <span>{ep.path}</span>
                    <span className="text-slate-400">— {ep.name}</span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* TAB 3: Model & Capability Registry */}
      {tab === 'models' && (
        <div className="space-y-3">
          <div className="rounded-lg border border-violet-500/20 bg-violet-500/5 px-3 py-2 text-[11px] leading-5 text-slate-600 dark:text-zinc-300">
            شناسه‌ی مدل واقعی Agent از فیلد «Model ID» در اتصالِ انتخاب‌شده برای مسیر Prompt Generation خوانده می‌شود. این جدول فقط وضعیت و قابلیت مدل‌های ثبت‌شده را مدیریت می‌کند.
          </div>
          <div className="rounded-xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#11131B] overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 dark:bg-black/40 border-b border-slate-200 dark:border-white/10 text-slate-500 dark:text-zinc-400">
                <tr>
                  <th className="py-3 px-4 font-medium">{tx("Model")}</th>
                  <th className="py-3 px-4 font-medium">{tx("Inputs")}</th>
                  <th className="py-3 px-4 font-medium">{tx("Max Chars")}</th>
                  <th className="py-3 px-4 font-medium">{tx("JSON / Seed / Neg Field")}</th>
                  <th className="py-3 px-4 font-medium">{tx("Status")}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 dark:divide-white/10">
                {models.map((m) => (
                  <tr key={m.id}>
                    <td className="py-3 px-4">
                      <div className="font-semibold text-slate-900 dark:text-zinc-100">{m.displayName}</div>
                      <div className="text-[11px] font-mono-tabular text-slate-500 dark:text-zinc-400">{m.modelId}</div>
                    </td>
                    <td className="py-3 px-4 font-mono-tabular text-slate-600 dark:text-zinc-300">
                      {m.supportedInputs.join(', ')}
                    </td>
                    <td className="py-3 px-4 font-mono-tabular text-slate-600 dark:text-zinc-300">
                      {m.maxPromptChars}
                    </td>
                    <td className="py-3 px-4 font-mono-tabular text-slate-600 dark:text-zinc-300">
                      JSON: {m.supportsJson ? 'Yes' : 'No'} · Seed: {m.supportsSeed ? 'Yes' : 'No'} · Neg Field:{' '}
                      {m.supportsNegativePromptField ? 'Yes' : 'Inline'}
                    </td>
                    <td className="py-3 px-4">
                      <button
                        type="button"
                        disabled={!isAdmin}
                        onClick={() =>
                          onUpdateModels(models.map((item) => (item.id === m.id ? { ...item, enabled: !item.enabled } : item)))
                        }
                        className={`px-2.5 py-1 rounded-md text-xs font-medium disabled:opacity-50 ${
                          m.enabled
                            ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                            : 'bg-slate-200 dark:bg-white/10 text-slate-600 dark:text-zinc-400'
                        }`}
                      >
                        {m.enabled ? 'Enabled' : 'Disabled'}
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          </div>
        </div>
      )}

      {/* TAB 4: Task Routing */}
      {tab === 'routing' && (
        <div className="rounded-xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#11131B] divide-y divide-slate-200 dark:divide-white/10">
          {routing.map((rule) => (
            <div key={rule.taskType} className="p-4 flex flex-wrap items-center justify-between gap-4">
              <div>
                <div className="text-sm font-semibold text-slate-900 dark:text-zinc-100">{rule.label}</div>
                <div className="text-[11px] font-mono-tabular text-slate-500 dark:text-zinc-400">{rule.taskType}</div>
              </div>
              <div className="flex flex-wrap items-center gap-3">
                <label className="text-xs text-slate-600 dark:text-zinc-300 flex items-center gap-2">
                  <span>{tx("Primary:")}</span>
                  <select
                    disabled={!isAdmin}
                    value={rule.primaryConnectionId}
                    onChange={(e) =>
                      onUpdateRouting(
                        routing.map((r) =>
                          r.taskType === rule.taskType ? { ...r, primaryConnectionId: e.target.value } : r,
                        ),
                      )
                    }
                    className="rounded-md border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-black/30 px-2.5 py-1.5 text-xs text-slate-900 dark:text-zinc-100"
                  >
                    {connections.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name}
                      </option>
                    ))}
                  </select>
                </label>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* TAB 5: Request Logs (Sanitized) */}
      {tab === 'logs' && (
        <div className="rounded-xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#11131B] overflow-hidden">
          {logs.length === 0 ? (
            <div className="p-8 text-center text-xs text-slate-500 dark:text-zinc-400">
              {tx("No server requests recorded in this session yet. Run a Connection Test or AI Analysis to inspect sanitized logs.")}
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-50 dark:bg-black/40 border-b border-slate-200 dark:border-white/10 text-slate-500 dark:text-zinc-400">
                  <tr>
                    <th className="py-2.5 px-4 font-medium">{tx("Event ID")}</th>
                    <th className="py-2.5 px-4 font-medium">{tx("Provider")}</th>
                    <th className="py-2.5 px-4 font-medium">{tx("Task")}</th>
                    <th className="py-2.5 px-4 font-medium">{tx("Duration")}</th>
                    <th className="py-2.5 px-4 font-medium">{tx("Result")}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 dark:divide-white/10">
                  {logs.map((log) => (
                    <tr key={log.id}>
                      <td className="py-2.5 px-4 font-mono-tabular text-slate-500 dark:text-zinc-400">{log.eventId}</td>
                      <td className="py-2.5 px-4 text-slate-900 dark:text-zinc-100">{log.providerName}</td>
                      <td className="py-2.5 px-4 font-mono-tabular text-slate-600 dark:text-zinc-300">{log.taskType}</td>
                      <td className="py-2.5 px-4 font-mono-tabular text-slate-600 dark:text-zinc-300">{log.durationMs} ms</td>
                      <td className="py-2.5 px-4">
                        <span className={log.status === 'succeeded' ? 'text-emerald-600 dark:text-emerald-400' : 'text-red-500'}>
                          {log.status}: {log.message}
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      <ConfirmDialog
        open={Boolean(pendingDelete)}
        title={tx("Delete Provider Connection?")}
        description={pendingDelete ? `Remove "${pendingDelete.name}" from API Hub?` : ''}
        confirmLabel="Remove Connection"
        onConfirm={() => {
          if (pendingDelete) {
            onUpdateConnections(connections.filter((c) => c.id !== pendingDelete.id));
            if (editingConnection?.id === pendingDelete.id) setEditingConnection(null);
            setPendingDelete(null);
          }
        }}
        onCancel={() => setPendingDelete(null)}
      />
    </div>
  );
}
