import { useUiLanguage, translateUiText } from '../../lib/i18n';
import { AlertTriangle, CheckCircle2, Film, ShieldCheck } from 'lucide-react';

export function AboutPage() {
  const uiLanguage = useUiLanguage();
  const tx = (value: string) => translateUiText(uiLanguage, value);
  return (
    <div className="space-y-6 max-w-4xl">
      <div>
        <h1 className="text-2xl font-semibold text-slate-900 dark:text-zinc-100">
          {tx("About FARAZ_VFX AI – Cinematic Music Video Prompt Studio")}
        </h1>
        <p className="mt-1 text-xs text-slate-500 dark:text-zinc-400">
          Version 1.0 · Intelligent Music Video Directing, Contiguous Shot Planning & Reference-Mapped Prompt Studio
        </p>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <section className="rounded-xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#11131B] p-5 space-y-3">
          <div className="flex items-center gap-2 text-emerald-600 dark:text-emerald-400">
            <CheckCircle2 className="h-4 w-4" />
            <h2 className="text-sm font-semibold text-slate-900 dark:text-zinc-100">{tx("What v1 Delivers")}</h2>
          </div>
          <ul className="text-xs text-slate-600 dark:text-zinc-300 space-y-1.5 list-disc pl-4">
            <li>Dynamic Reference Mapping (<code className="font-mono">@imageN</code>, <code className="font-mono">@audioN</code>, <code className="font-mono">@videoN</code>) bound strictly to real uploaded assets.</li>
            <li>Server-side Gemini multimodal analysis of images, audio, and extracted video keyframes.</li>
            <li>17 camera shot angles, 21 physical/optical camera movements with contradiction detection, and performance direction controls.</li>
            <li>Contiguous Shot Breakdown planner (exact target duration alignment, JSON & CSV export).</li>
            <li>Final Prompt, Negative Prompt, and 4 creative Variations with version history & comparison.</li>
          </ul>
        </section>

        <section className="rounded-xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#11131B] p-5 space-y-3">
          <div className="flex items-center gap-2 text-amber-500">
            <AlertTriangle className="h-4 w-4" />
            <h2 className="text-sm font-semibold text-slate-900 dark:text-zinc-100">{tx("Explicit v1 Scope & Boundaries")}</h2>
          </div>
          <ul className="text-xs text-slate-600 dark:text-zinc-300 space-y-1.5 list-disc pl-4">
            <li>Does not render final MP4 video directly in v1; external video renderers plug into API Hub adapter slots.</li>
            <li>Lip-Sync Priority directives guide target video models, while phoneme-perfect sync depends on the chosen generator or alignment service.</li>
            <li>Projects and media blobs persist locally in your browser (IndexedDB); multi-device cloud sync requires Firebase Auth/Firestore provisioning.</li>
            <li>Audio BPM and timestamps are marked as estimated unless derived from verified audio analysis.</li>
          </ul>
        </section>
      </div>

      <section className="rounded-xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#11131B] p-5 space-y-2">
        <div className="flex items-center gap-2">
          <ShieldCheck className="h-4 w-4 text-violet-500" />
          <h2 className="text-sm font-semibold text-slate-900 dark:text-zinc-100">
            {tx("Security & Reference Integrity")}
          </h2>
        </div>
        <p className="text-xs leading-relaxed text-slate-600 dark:text-zinc-300">
          API keys and secrets remain exclusively on the Node.js/TypeScript server runtime via environment Secrets and are never sent to browser storage or client bundles. Custom API Hub URLs are validated server-side against private, loopback, and metadata IP ranges before outbound checks.
        </p>
      </section>

      <section className="rounded-xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#11131B] p-5 space-y-2">
        <div className="flex items-center gap-2">
          <Film className="h-4 w-4 text-violet-500" />
          <h2 className="text-sm font-semibold text-slate-900 dark:text-zinc-100">
            {tx("Recommended Studio Workflow")}
          </h2>
        </div>
        <p className="text-xs leading-relaxed text-slate-600 dark:text-zinc-300">
          1. Create a project or load the Demo Project · 2. Upload your master audio and character/environment photos · 3. Run Analysis Workspace and review extracted traits · 4. Direct camera angles, movement, and Lip Sync priority · 5. Generate Shot Plan & Prompts, refine variations, and export.
        </p>
      </section>
    </div>
  );
}
