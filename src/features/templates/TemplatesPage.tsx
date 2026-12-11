import { ArrowRight, Clapperboard } from 'lucide-react';
import type { Template, UiLanguage } from '../../types/studio';
import { TEMPLATES_CATALOG } from '../../lib/presets';
import { getMovementLabel, getShotTypeLabel } from '../../lib/studio-logic';

import { translateUiText } from '../../lib/i18n';

interface TemplatesPageProps {
  uiLanguage: UiLanguage;
  onApplyTemplate: (template: Template) => void;
}

export function TemplatesPage({ uiLanguage, onApplyTemplate }: TemplatesPageProps) {
  const tx = (value: string) => translateUiText(uiLanguage, value);
  return (
    <div className="vfx-page vfx-page-templates space-y-6">
      <div>
        <h1 className="text-2xl font-semibold text-slate-900 dark:text-zinc-100">
          {tx("Music Video Direction Templates")}
        </h1>
        <p className="mt-1 text-xs text-slate-500 dark:text-zinc-400">
          {tx("Templates configure camera angles, movement rules, lighting mood, and performance pacing without injecting fake assets or fabricated references.")}
        </p>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-4">
        {TEMPLATES_CATALOG.map((tpl) => {
          const title = uiLanguage === 'fa' ? tpl.nameFa : tpl.name;
          const desc = uiLanguage === 'fa' ? tpl.descriptionFa : tpl.description;
          return (
            <div
              key={tpl.id}
              className="rounded-xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#11131B] p-5 flex flex-col justify-between gap-4"
            >
              <div className="space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <Clapperboard className="h-4 w-4 text-violet-500 shrink-0" />
                  <span className="text-[11px] font-mono-tabular text-slate-500 dark:text-zinc-400">
                    {tx(tpl.category)} · {tpl.settingsPatch.aspectRatio ?? '16:9'}
                  </span>
                </div>

                <div>
                  <h2 className="text-base font-semibold text-slate-900 dark:text-zinc-100">{title}</h2>
                  <p className="mt-1 text-xs leading-relaxed text-slate-600 dark:text-zinc-400">{desc}</p>
                </div>

                <div className="pt-2 border-t border-slate-200 dark:border-white/10 space-y-1.5 text-[11px] text-slate-500 dark:text-zinc-400">
                  <div>
                    <strong className="text-slate-700 dark:text-zinc-200">{tx("Style & Light:")}</strong>{' '}
                    {tpl.settingsPatch.visualStyle} · {tpl.settingsPatch.lightingMood} · Lip Sync{' '}
                    {tpl.settingsPatch.lipSyncPriority}
                  </div>
                  <div>
                    <strong className="text-slate-700 dark:text-zinc-200">{tx("Framing:")}</strong>{' '}
                    {(tpl.cameraPatch.selectedShotTypes ?? []).slice(0, 3).map(getShotTypeLabel).join(', ')}
                  </div>
                  <div>
                    <strong className="text-slate-700 dark:text-zinc-200">{tx("Motion:")}</strong>{' '}
                    {(tpl.cameraPatch.selectedMovements ?? []).map(getMovementLabel).join(', ')}
                  </div>
                </div>
              </div>

              <button
                type="button"
                onClick={() => onApplyTemplate(tpl)}
                className="w-full inline-flex items-center justify-center gap-2 px-3.5 py-2 rounded-lg bg-violet-600 hover:bg-violet-700 text-white text-xs font-medium transition-colors whitespace-nowrap shrink-0"
              >
                Use Template
                <ArrowRight className="h-3.5 w-3.5" />
              </button>
            </div>
          );
        })}
      </div>
    </div>
  );
}
