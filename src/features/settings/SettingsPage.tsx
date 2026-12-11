import { useState } from 'react';
import { ShieldAlert, Sparkles, Trash2 } from 'lucide-react';
import type {
  AppSettings,
  AspectRatioOption,
  DetailLevelOption,
  LipSyncPriority,
  OutputLanguageOption,
  ThemeMode,
  UiLanguage,
  UserRole,
  VideoDurationPreset,
} from '../../types/studio';
import { ConfirmDialog } from '../../components/ConfirmDialog';

import { useUiLanguage, translateUiText } from '../../lib/i18n';

interface SettingsPageProps {
  settings: AppSettings;
  onUpdateSettings: (next: AppSettings) => void;
  onClearLocalData: () => Promise<void>;
}

export function SettingsPage({ settings, onUpdateSettings, onClearLocalData }: SettingsPageProps) {
  const uiLanguage = useUiLanguage();
  const tx = (value: string) => translateUiText(uiLanguage, value);
  const [confirmClearOpen, setConfirmClearOpen] = useState(false);
  const [clearedBanner, setClearedBanner] = useState(false);

  return (
    <div className="vfx-page vfx-page-settings space-y-6 max-w-5xl">
      <div>
        <h1 className="text-2xl font-semibold text-slate-900 dark:text-zinc-100">
          {tx("Studio Settings & Administration")}
        </h1>
        <p className="mt-1 text-xs text-slate-500 dark:text-zinc-400">
          {tx("Configure UI language, light/dark theme, project defaults, local privacy storage, and role preview.")}
        </p>
      </div>

      {clearedBanner && (
        <div role="status" className="rounded-lg border border-emerald-500/30 bg-emerald-500/10 p-3 text-xs text-emerald-700 dark:text-emerald-300">
          {tx("All local IndexedDB projects, uploaded media blobs, and custom API connections have been cleared.")}
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Appearance & Language */}
        <section className="rounded-xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#11131B] p-5 space-y-4">
          <h2 className="text-base font-semibold text-slate-900 dark:text-zinc-100 border-b border-slate-200 dark:border-white/10 pb-3">
            {tx("Appearance & Language")}
          </h2>

          <label className="block">
            <span className="text-xs font-medium text-slate-700 dark:text-zinc-300">{tx("Interface Language")}</span>
            <select
              aria-label={tx("Interface Language")}
              value={settings.uiLanguage}
              onChange={(e) => onUpdateSettings({ ...settings, uiLanguage: e.target.value as UiLanguage })}
              className="mt-1 w-full rounded-lg border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-black/30 px-3 py-2 text-xs text-slate-900 dark:text-zinc-100"
            >
              <option value="en">{tx("English (LTR — Default)")}</option>
              <option value="fa">فارسی / Persian (RTL)</option>
            </select>
          </label>

          <label className="block">
            <span className="text-xs font-medium text-slate-700 dark:text-zinc-300">{tx("Theme")}</span>
            <select
              aria-label={tx("Theme Mode")}
              value={settings.theme}
              onChange={(e) => onUpdateSettings({ ...settings, theme: e.target.value as ThemeMode })}
              className="mt-1 w-full rounded-lg border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-black/30 px-3 py-2 text-xs text-slate-900 dark:text-zinc-100"
            >
              <option value="dark">{tx("Dark Cinematic Studio (Default)")}</option>
              <option value="light">{tx("Light Editorial Studio")}</option>
              <option value="system">{tx("System Preference")}</option>
            </select>
          </label>

          <label className="block">
            <span className="text-xs font-medium text-slate-700 dark:text-zinc-300">
              {tx("Active Workspace Role Preview")}
            </span>
            <select
              aria-label={tx("Workspace Role")}
              value={settings.activeRolePreview}
              onChange={(e) => onUpdateSettings({ ...settings, activeRolePreview: e.target.value as UserRole })}
              className="mt-1 w-full rounded-lg border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-black/30 px-3 py-2 text-xs text-slate-900 dark:text-zinc-100"
            >
              <option value="admin">{tx("Admin (Can manage API Hub connections & routing)")}</option>
              <option value="user">{tx("Standard User (API Hub modifications locked)")}</option>
            </select>
            <p className="mt-1 text-[11px] text-slate-500 dark:text-zinc-400">
              Firebase Auth is not provisioned in local mode; role switching previews RBAC visibility rules.
            </p>
          </label>
        </section>

        {/* Project Defaults */}
        <section className="rounded-xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#11131B] p-5 space-y-4">
          <h2 className="text-base font-semibold text-slate-900 dark:text-zinc-100 border-b border-slate-200 dark:border-white/10 pb-3">
            {tx("Default Project Preferences")}
          </h2>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <label className="block">
              <span className="text-xs font-medium text-slate-700 dark:text-zinc-300">{tx("Default Duration")}</span>
              <select
                value={String(settings.defaultDurationPreset)}
                onChange={(e) =>
                  onUpdateSettings({
                    ...settings,
                    defaultDurationPreset: Number(e.target.value) as VideoDurationPreset,
                  })
                }
                className="mt-1 w-full rounded-lg border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-black/30 px-3 py-2 text-xs text-slate-900 dark:text-zinc-100"
              >
                {Array.from({ length: 30 }, (_, index) => index + 1).concat(45).map((seconds) => (
                  <option key={seconds} value={seconds}>{seconds}s</option>
                ))}
              </select>
            </label>

            <label className="block">
              <span className="text-xs font-medium text-slate-700 dark:text-zinc-300">{tx("Default Aspect Ratio")}</span>
              <select
                value={settings.defaultAspectRatio}
                onChange={(e) =>
                  onUpdateSettings({ ...settings, defaultAspectRatio: e.target.value as AspectRatioOption })
                }
                className="mt-1 w-full rounded-lg border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-black/30 px-3 py-2 text-xs text-slate-900 dark:text-zinc-100"
              >
                <option value="16:9">16:9</option>
                <option value="9:16">9:16</option>
                <option value="1:1">1:1</option>
                <option value="4:5">4:5</option>
                <option value="3:4">3:4</option>
                <option value="4:3">4:3</option>
              </select>
            </label>

            <label className="block">
              <span className="text-xs font-medium text-slate-700 dark:text-zinc-300">{tx("Default Lip Sync")}</span>
              <select
                value={settings.defaultLipSyncPriority}
                onChange={(e) =>
                  onUpdateSettings({ ...settings, defaultLipSyncPriority: e.target.value as LipSyncPriority })
                }
                className="mt-1 w-full rounded-lg border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-black/30 px-3 py-2 text-xs text-slate-900 dark:text-zinc-100"
              >
                <option value="High">{tx("High")}</option>
                <option value="Medium">{tx("Medium")}</option>
                <option value="Off">{tx("Off")}</option>
              </select>
            </label>

            <div className="block">
<span className="text-xs font-medium text-slate-700 dark:text-zinc-300">{tx('Prompt Output Language')}</span>
<div className="mt-1 rounded-lg border border-slate-200 dark:border-white/10 bg-slate-100 dark:bg-black/40 px-3 py-2 text-xs font-semibold text-slate-700 dark:text-zinc-200">English</div>
<p className="mt-1 text-[11px] text-slate-500 dark:text-zinc-400">{tx('Prompt language is fixed to English. The interface language does not change generated prompts.')}</p>
</div>
          </div>

          <label className="block">
            <span className="text-xs font-medium text-slate-700 dark:text-zinc-300">{tx("Default Detail Level")}</span>
            <select
              value={settings.defaultDetailLevel}
              onChange={(e) =>
                onUpdateSettings({ ...settings, defaultDetailLevel: e.target.value as DetailLevelOption })
              }
              className="mt-1 w-full rounded-lg border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-black/30 px-3 py-2 text-xs text-slate-900 dark:text-zinc-100"
            >
              <option value="Standard">{tx("Standard")}</option>
              <option value="High">{tx("High")}</option>
              <option value="Very High">{tx("Very High")}</option>
            </select>
          </label>
        </section>
      </div>

      {/* Privacy & Local Data */}
      <section className="rounded-xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#11131B] p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="space-y-1">
            <h2 className="text-base font-semibold text-slate-900 dark:text-zinc-100 flex items-center gap-2">
              <ShieldAlert className="h-4 w-4 text-amber-500" />
              {tx("Privacy & Local Browser Storage")}
            </h2>
            <p className="text-xs text-slate-500 dark:text-zinc-400">
              {tx("All uploaded audio, images, and projects stay in your browser&apos;s IndexedDB and are only transmitted to the server runtime when you explicitly run AI Analysis or Prompt Generation.")}
            </p>
          </div>
          <button
            type="button"
            onClick={() => setConfirmClearOpen(true)}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-lg border border-red-500/30 text-red-500 hover:bg-red-500/10 text-xs font-medium whitespace-nowrap shrink-0"
          >
            <Trash2 className="h-4 w-4" />
            {tx("Clear All Local Data")}
          </button>
        </div>
      </section>

      {/* Plan / Subscription UI Preview (No fake payments) */}
      <section className="rounded-xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#11131B] p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 dark:border-white/10 pb-3">
          <div className="flex items-center gap-2">
            <Sparkles className="h-4 w-4 text-violet-500" />
            <h2 className="text-base font-semibold text-slate-900 dark:text-zinc-100">
              {tx("Workspace Plans (UI Preview)")}
            </h2>
          </div>
          <span className="text-xs font-mono-tabular text-amber-600 dark:text-amber-400">
            {tx("Billing & checkout disabled in v1")}
          </span>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          {[
            {
              name: 'Local Studio (Active)',
              audience: 'For individual directors',
              price: 'Local Browser Mode',
              limits: 'IndexedDB storage · Server-side Gemini key from Secrets · Full Shot Planner & Export',
            },
            {
              name: 'Cloud Pro (Coming Soon)',
              audience: 'For multi-device creators',
              price: 'Not active in v1',
              limits: 'Requires Firebase Auth, Cloud Firestore, and Cloud Storage provisioning',
            },
            {
              name: 'Production Team (Coming Soon)',
              audience: 'For agencies & studios',
              price: 'Not active in v1',
              limits: 'Shared team projects, role-based API Hub secrets, external video render routing',
            },
          ].map((plan) => (
            <div
              key={plan.name}
              className="rounded-lg border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-black/30 p-4 space-y-2"
            >
              <div className="text-xs text-slate-500 dark:text-zinc-400">{plan.audience}</div>
              <div className="text-sm font-semibold text-slate-900 dark:text-zinc-100">{plan.name}</div>
              <div className="text-xs font-mono-tabular text-violet-600 dark:text-violet-400">{plan.price}</div>
              <p className="text-[11px] leading-relaxed text-slate-600 dark:text-zinc-400">{plan.limits}</p>
            </div>
          ))}
        </div>
      </section>

      <ConfirmDialog
        open={confirmClearOpen}
        title={tx("Clear All Local Browser Studio Data?")}
        description="This deletes all locally stored projects, audio/video blobs, and custom API connection metadata from IndexedDB in this browser."
        confirmLabel="Clear Everything"
        onConfirm={async () => {
          await onClearLocalData();
          setConfirmClearOpen(false);
          setClearedBanner(true);
        }}
        onCancel={() => setConfirmClearOpen(false)}
      />
    </div>
  );
}
