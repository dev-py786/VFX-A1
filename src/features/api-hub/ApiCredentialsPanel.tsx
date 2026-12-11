import { useEffect, useState } from 'react';
import { Eye, EyeOff, KeyRound, Save, Trash2 } from 'lucide-react';
import { ConfirmDialog } from '../../components/ConfirmDialog';
import {
  deleteProviderApiKey,
  fetchProviderSecretStatuses,
  saveProviderApiKey,
  type ProviderSecretStatuses,
} from '../../services/studioApi';
import type { UserRole } from '../../types/studio';
import { useUiLanguage, translateUiText } from '../../lib/i18n';

interface ApiCredentialsPanelProps {
  role: UserRole;
  onStatusChange: () => void;
}

const PROVIDERS = [
  { id: 'gemini', name: 'Google Gemini', envKey: 'GEMINI_API_KEY', detail: 'تحلیل تصویر، صدا و ویدیو و تولید پرامپت' },
  { id: 'openai', name: 'OpenAI', envKey: 'OPENAI_API_KEY', detail: 'تحلیل تصویر و تولید متن و پرامپت' },
  { id: 'anthropic', name: 'Anthropic', envKey: 'ANTHROPIC_API_KEY', detail: 'تحلیل تصویر و تولید متن و پرامپت' },
] as const;

type ProviderId = (typeof PROVIDERS)[number]['id'];

export function ApiCredentialsPanel({ role, onStatusChange }: ApiCredentialsPanelProps) {
  const uiLanguage = useUiLanguage();
  const tx = (value: string) => translateUiText(uiLanguage, value);
  const [statuses, setStatuses] = useState<ProviderSecretStatuses | null>(null);
  const [drafts, setDrafts] = useState<Record<ProviderId, string>>({ gemini: '', openai: '', anthropic: '' });
  const [visible, setVisible] = useState<Record<ProviderId, boolean>>({ gemini: false, openai: false, anthropic: false });
  const [busy, setBusy] = useState<ProviderId | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [pendingDelete, setPendingDelete] = useState<ProviderId | null>(null);

  const refresh = async () => {
    try {
      setStatuses(await fetchProviderSecretStatuses());
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Could not load API credentials.');
    }
  };

  useEffect(() => {
    void refresh();
  }, []);

  const handleSave = async (provider: ProviderId) => {
    const apiKey = drafts[provider].trim();
    if (!apiKey) {
      setError(tx('Enter an API key first.'));
      return;
    }
    setBusy(provider);
    setError(null);
    setNotice(null);
    try {
      await saveProviderApiKey(provider, apiKey);
      setDrafts((current) => ({ ...current, [provider]: '' }));
      setNotice(tx('API key saved securely on this device.'));
      await refresh();
      onStatusChange();
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Could not save API key.');
    } finally {
      setBusy(null);
    }
  };

  const handleDelete = async () => {
    if (!pendingDelete) return;
    const provider = pendingDelete;
    setBusy(provider);
    setError(null);
    setNotice(null);
    try {
      await deleteProviderApiKey(provider);
      setNotice(tx('Saved API key deleted.'));
      setPendingDelete(null);
      await refresh();
      onStatusChange();
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Could not delete API key.');
    } finally {
      setBusy(null);
    }
  };

  return (
    <section className="rounded-xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#11131B] p-5 space-y-4">
      <div className="flex items-start justify-between gap-3 border-b border-slate-200 dark:border-white/10 pb-3">
        <div>
          <div className="flex items-center gap-2">
            <KeyRound className="h-4 w-4 text-violet-500" />
            <h2 className="text-sm font-semibold text-slate-900 dark:text-zinc-100">{tx('API Keys')}</h2>
          </div>
          <p className="mt-1 text-[11px] text-slate-500 dark:text-zinc-400">
            {tx('Enter, replace or remove provider keys here. Secret values are never sent back to the browser.')}
          </p>
        </div>
        <span className="rounded-full border border-emerald-500/25 bg-emerald-500/10 px-2.5 py-1 text-[10px] text-emerald-700 dark:text-emerald-300">
          {tx('Server-side storage')}
        </span>
      </div>

      {error && <p role="alert" className="rounded-lg border border-red-500/30 bg-red-500/10 p-2.5 text-xs text-red-600 dark:text-red-300">{error}</p>}
      {notice && <p role="status" className="rounded-lg border border-emerald-500/30 bg-emerald-500/10 p-2.5 text-xs text-emerald-700 dark:text-emerald-300">{notice}</p>}

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-3">
        {PROVIDERS.map((provider) => {
          const status = statuses?.[provider.id];
          const isBusy = busy === provider.id;
          return (
            <div key={provider.id} className="rounded-lg border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-black/20 p-4 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-xs font-semibold text-slate-900 dark:text-zinc-100">{provider.name}</h3>
                <span className={status?.configured ? 'text-[10px] text-emerald-600 dark:text-emerald-400' : 'text-[10px] text-amber-600 dark:text-amber-400'}>
                  {status?.configured ? tx('Configured') : tx('Not configured')}
                </span>
              </div>
              <p className="text-[11px] text-slate-500 dark:text-zinc-400">{provider.detail}</p>
              <label className="block">
                <span className="text-[11px] text-slate-600 dark:text-zinc-300">{status?.managed ? tx('Replace saved API key') : tx('API key')}</span>
                <div className="mt-1 flex gap-1.5">
                  <input
                    type={visible[provider.id] ? 'text' : 'password'}
                    value={drafts[provider.id]}
                    onChange={(event) => setDrafts((current) => ({ ...current, [provider.id]: event.target.value }))}
                    autoComplete="new-password"
                    spellCheck={false}
                    disabled={role !== 'admin' || isBusy}
                    placeholder={status?.configured ? tx('Key already saved — enter a new one to replace') : provider.envKey}
                    className="min-w-0 w-full rounded-lg border border-slate-200 dark:border-white/10 bg-white dark:bg-black/30 px-2.5 py-2 text-xs text-slate-900 dark:text-zinc-100"
                  />
                  <button type="button" disabled={role !== 'admin'} onClick={() => setVisible((current) => ({ ...current, [provider.id]: !current[provider.id] }))} className="rounded-lg border border-slate-200 dark:border-white/10 px-2 text-slate-500 hover:bg-slate-100 dark:hover:bg-white/5" aria-label={visible[provider.id] ? tx('Hide API key') : tx('Show API key')}>
                    {visible[provider.id] ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                  </button>
                </div>
              </label>
              <div className="flex flex-wrap gap-2">
                <button type="button" disabled={role !== 'admin' || isBusy || !drafts[provider.id].trim()} onClick={() => void handleSave(provider.id)} className="inline-flex items-center gap-1.5 rounded-lg bg-violet-600 px-3 py-2 text-[11px] font-medium text-white hover:bg-violet-700 disabled:opacity-40">
                  <Save className="h-3.5 w-3.5" />{isBusy ? tx('Saving...') : status?.managed ? tx('Replace key') : tx('Save key')}
                </button>
                <button type="button" disabled={role !== 'admin' || isBusy || !status?.managed} onClick={() => setPendingDelete(provider.id)} className="inline-flex items-center gap-1.5 rounded-lg border border-red-500/25 px-3 py-2 text-[11px] text-red-600 hover:bg-red-500/10 disabled:opacity-40">
                  <Trash2 className="h-3.5 w-3.5" />{tx('Delete key')}
                </button>
              </div>
              {status?.source === 'environment' && (
                <p className="text-[10px] leading-relaxed text-amber-700 dark:text-amber-300">
                  {tx('This key is supplied by the server environment. It cannot be removed here; a saved key will override it.')}
                </p>
              )}
              {status?.managed && <p className="text-[10px] text-slate-500 dark:text-zinc-400">{tx('Encrypted local vault')}</p>}
            </div>
          );
        })}
      </div>

      <p className="text-[10px] leading-relaxed text-slate-500 dark:text-zinc-400">
        {tx('For this local desktop build, keys are encrypted on the server and stored in your Windows user profile. Anyone with access to your Windows account and app data may still access local secrets.')}
      </p>

      <ConfirmDialog
        open={Boolean(pendingDelete)}
        title={tx('Delete saved API key?')}
        description={pendingDelete ? tx('The saved key will be removed. An environment-provided key, if present, will remain active.') : ''}
        confirmLabel={tx('Delete key')}
        onConfirm={() => void handleDelete()}
        onCancel={() => setPendingDelete(null)}
      />
    </section>
  );
}
