import { useRef, useState } from 'react';
import {
  AlertTriangle,
  BookmarkPlus,
  Check,
  Copy,
  Download,
  History,
  Loader2,
  RefreshCw,
  Sparkles,
  Wand2,
  XCircle,
} from 'lucide-react';
import type {
  Project,
  PromptDetailMode,
  PromptVariation,
  PromptVersion,
  ProviderModel,
  Shot,
} from '../../types/studio';
import {
  assembleFinalPrompt,
  buildNegativePrompt,
  formatReferenceMappingText,
  formatCinematicLookRequirements,
  getTargetDurationSec,
  normalizeShotsTimeline,
  resolveShotReferenceTags,
  formatShotReferenceAssignments,
} from '../../lib/studio-logic';
import { generatePromptsWithServer } from '../../services/studioApi';
import { ShotPlannerPanel } from '../shot-planner/ShotPlannerPanel';

import { useUiLanguage, translateUiText } from '../../lib/i18n';

interface PromptOutputStepProps {
  project: Project;
  models: ProviderModel[];
  providerKey: 'gemini' | 'openai' | 'anthropic';
  providerName: string;
  modelName: string;
  providerConfigured: boolean;
  onUpdateProject: (patch: Partial<Project>) => void;
}

type OutputTab = 'final' | 'shots' | 'negative' | 'variations';

export function PromptOutputStep({
  project,
  models,
  providerKey,
  providerName,
  modelName,
  providerConfigured,
  onUpdateProject,
}: PromptOutputStepProps) {
  const uiLanguage = useUiLanguage();
  const tx = (value: string) => translateUiText(uiLanguage, value);
  const [activeTab, setActiveTab] = useState<OutputTab>('final');
  const [generating, setGenerating] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [showVersions, setShowVersions] = useState(false);
  const [compareVersion, setCompareVersion] = useState<PromptVersion | null>(null);
  const abortRef = useRef<AbortController | null>(null);

  const targetModel = models.find((m) => m.modelId === project.settings.targetVideoModelId) ?? models[0];
  const targetDurationSec = getTargetDurationSec(project.settings);
  const draft = project.activePromptDraft;

  const charCount = draft.finalPrompt.length;
  const charLimit = project.settings.maxPromptChars || targetModel?.maxPromptChars || 2400;
  const overLimit = charCount > charLimit;

  const handleCopy = async (text: string, key: string) => {
    await navigator.clipboard.writeText(text);
    setCopiedKey(key);
    setTimeout(() => setCopiedKey(null), 1600);
  };

  const handleDeterministicAssemble = (mode: PromptDetailMode = draft.detailMode) => {
    setErrorMsg(null);
    const defaultShots: Shot[] =
      project.shots.length > 0
        ? normalizeShotsTimeline(project.shots, targetDurationSec)
        : normalizeShotsTimeline(
            [
              {
                id: `shot-${Date.now()}-1`,
                shotNumber: 1,
                startSec: 0,
                endSec: Math.round(targetDurationSec * 0.35 * 10) / 10,
                durationSec: Math.round(targetDurationSec * 0.35 * 10) / 10,
                shotType: project.cameraDirection.selectedShotTypes[0] ?? 'wide-shot',
                movement: project.cameraDirection.selectedMovements[0] ?? 'dolly-in',
                subjectAndPerformance: 'Establish performer identity and environment atmosphere.',
                sceneLightingFraming: `${project.settings.lightingMood} lighting, ${project.cameraDirection.framing} framing.`,
                musicalMotivation: 'Opening instrumental & verse introduction',
                transition: 'Hard Cut',
              },
              {
                id: `shot-${Date.now()}-2`,
                shotNumber: 2,
                startSec: Math.round(targetDurationSec * 0.35 * 10) / 10,
                endSec: targetDurationSec,
                durationSec: Math.round(targetDurationSec * 0.65 * 10) / 10,
                shotType: project.cameraDirection.selectedShotTypes[1] ?? 'close-up',
                movement: project.cameraDirection.selectedMovements[1] ?? 'push-in',
                subjectAndPerformance: 'Direct vocal delivery maintaining clear mouth visibility and identity consistency.',
                sceneLightingFraming: `${project.cameraDirection.depthOfField} focus, ${project.cameraDirection.lensFeel} feel.`,
                musicalMotivation: 'Main vocal chorus phrasing',
                transition: 'Beat Cut',
              },
            ],
            targetDurationSec,
          );

    const boundShots = defaultShots.map((shot) => ({
      ...shot,
      referenceTags: resolveShotReferenceTags(shot, project.assets),
    }));
    const updatedProject: Project = { ...project, shots: boundShots };
    const assembled = assembleFinalPrompt(updatedProject, mode, targetModel);
    const neg = buildNegativePrompt(updatedProject);
    const refText = formatReferenceMappingText(project.assets);
    const cinematicLookBlock = formatCinematicLookRequirements(project.cinematicLook);
    const shotReferenceBlock = formatShotReferenceAssignments(boundShots, project.assets);
    const withCinematicLook = (text: string) => {
      const withReferences = text.includes('SHOT-LEVEL REFERENCE BINDINGS:')
        ? text
        : text.trim() + '\n\n' + shotReferenceBlock;
      return cinematicLookBlock && !withReferences.includes(cinematicLookBlock)
        ? withReferences + '\n\n' + cinematicLookBlock
        : withReferences;
    };

    const deterministicVariations: PromptVariation[] = [
      {
        id: 'var-dynamic',
        styleName: 'Dynamic',
        title: 'Dynamic Beat-Synced Cut',
        rationale: 'Pushes rhythmic camera motion and tighter vocal reframing on musical transitions.',
        promptText: withCinematicLook(`${refText}\n\n[DYNAMIC APPROACH] ${assembled.replace(refText, '').trim()} Emphasize kinetic beat-locked transitions and energetic performance phrasing.`),
        negativePrompt: neg,
      },
      {
        id: 'var-minimal',
        styleName: 'Minimal',
        title: 'Minimal Restrained Frame',
        rationale: 'Minimizes camera movement so lighting contrast and vocal intimacy carry the sequence.',
        promptText: withCinematicLook(`${refText}\n\n[MINIMAL APPROACH] Hold deliberate, unhurried framing with subtle push-in only, preserving calm silhouette and lighting continuity.`),
        negativePrompt: neg,
      },
      {
        id: 'var-emotional',
        styleName: 'Emotional',
        title: 'Emotional Close-Up Focus',
        rationale: 'Centers on eye contact, breath cadence, and shallow portrait depth of field.',
        promptText: withCinematicLook(`${refText}\n\n[EMOTIONAL APPROACH] Prioritize shallow portrait depth of field, intimate eye-line, and expressive facial nuance anchored to the original vocal.`),
        negativePrompt: neg,
      },
      {
        id: 'var-performance',
        styleName: 'Performance-Focused',
        title: 'Stage & Lip-Sync Performance',
        rationale: 'Maximizes full vocal clarity, unobstructed mouth framing, and expressive hand choreography.',
        promptText: withCinematicLook(`${refText}\n\n[PERFORMANCE APPROACH] Keep lead performer front-and-center with rhythmic hand gestures and strict mouth visibility for vocal synchronization.`),
        negativePrompt: neg,
      },
    ];

    onUpdateProject({
      shots: boundShots,
      status: 'Ready',
      activePromptDraft: {
        detailMode: mode,
        referenceMappingText: refText,
        finalPrompt: withCinematicLook(assembled),
        negativePrompt: neg,
        variations: deterministicVariations,
      },
    });
  };

  const handleGenerateWithProvider = async () => {
    setErrorMsg(null);
    const controller = new AbortController();
    abortRef.current = controller;
    setGenerating(true);

    try {
      const res = await generatePromptsWithServer(project, draft.detailMode, providerKey, modelName, controller.signal);
      const cinematicLookBlock = formatCinematicLookRequirements(project.cinematicLook);
      const withCinematicLook = (text: string) => cinematicLookBlock && !text.includes(cinematicLookBlock)
        ? text + '\n\n' + cinematicLookBlock
        : text;
      onUpdateProject({
        shots: res.shots,
        status: 'Ready',
        activePromptDraft: {
          detailMode: draft.detailMode,
          referenceMappingText: formatReferenceMappingText(project.assets),
          finalPrompt: withCinematicLook(res.finalPrompt),
          negativePrompt: res.negativePrompt,
          variations: res.variations.map((variation) => ({ ...variation, promptText: withCinematicLook(variation.promptText) })),
        },
      });
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') {
        setErrorMsg('Prompt generation canceled.');
      } else {
        setErrorMsg(err instanceof Error ? err.message : 'Prompt generation failed.');
      }
    } finally {
      setGenerating(false);
      abortRef.current = null;
    }
  };

  const handleSaveVersion = () => {
    const versionNumber = project.promptVersions.length + 1;
    const newVersion: PromptVersion = {
      id: `ver-${Date.now().toString(36)}`,
      versionNumber,
      createdAt: new Date().toISOString(),
      label: `v${versionNumber} (${draft.detailMode})`,
      detailMode: draft.detailMode,
      referenceMappingText: formatReferenceMappingText(project.assets),
      finalPrompt: draft.finalPrompt,
      negativePrompt: draft.negativePrompt,
      shots: project.shots,
      variations: draft.variations,
      isDemo: project.isDemo,
    };
    onUpdateProject({
      promptVersions: [newVersion, ...project.promptVersions],
    });
  };

  const exportBundleJson = () => {
    const payload = {
      projectName: project.name,
      exportedAt: new Date().toISOString(),
      referenceMapping: formatReferenceMappingText(project.assets),
      proCamera: project.proCamera ?? null,
      finalPrompt: draft.finalPrompt,
      negativePrompt: draft.negativePrompt,
      shots: project.shots,
      variations: draft.variations,
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${project.name.toLowerCase().replace(/[^a-z0-9]+/g, '-')}-prompt-studio.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const applyVariation = (v: PromptVariation) => {
    onUpdateProject({
      activePromptDraft: {
        ...draft,
        finalPrompt: v.promptText,
        negativePrompt: v.negativePrompt,
      },
    });
    setActiveTab('final');
  };

  return (
    <div className="space-y-6">
      {/* Studio Action Bar */}
      <div className="rounded-xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#11131B] p-5 flex flex-wrap items-center justify-between gap-4">
        <div className="space-y-1">
          <h2 className="text-base font-semibold text-slate-900 dark:text-zinc-100">
            {tx("Shot Planner & Prompt Output Studio")}
          </h2>
          <p className="text-xs text-slate-500 dark:text-zinc-400">
            {tx("Generate AI-choreographed shots and prompts via Gemini, or assemble deterministically from your current settings.")}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          {generating ? (
            <button
              type="button"
              onClick={() => abortRef.current?.abort()}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-red-500/30 bg-red-500/10 text-red-600 dark:text-red-300 text-xs font-medium whitespace-nowrap shrink-0"
            >
              <XCircle className="h-4 w-4" />
              Cancel
            </button>
          ) : (
            <button
              type="button"
              disabled={!providerConfigured}
              onClick={handleGenerateWithProvider}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-violet-600 hover:bg-violet-700 disabled:opacity-50 disabled:cursor-not-allowed text-white text-xs font-medium transition-colors whitespace-nowrap shrink-0"
            >
              <Sparkles className="h-4 w-4" />
              {tx("Generate with")} {providerName}
            </button>
          )}

          <button
            type="button"
            onClick={() => handleDeterministicAssemble(draft.detailMode)}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-white/5 hover:bg-slate-100 dark:hover:bg-white/10 text-xs font-medium text-slate-800 dark:text-zinc-100 whitespace-nowrap shrink-0"
          >
            <Wand2 className="h-4 w-4 text-violet-500" />
            {tx("Assemble Local Prompt")}
          </button>

          <button
            type="button"
            disabled={!draft.finalPrompt}
            onClick={handleSaveVersion}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-200 dark:border-white/10 text-xs font-medium text-slate-700 dark:text-zinc-200 hover:bg-slate-100 dark:hover:bg-white/5 disabled:opacity-50 whitespace-nowrap shrink-0"
          >
            <BookmarkPlus className="h-4 w-4" />
            Save Version ({project.promptVersions.length})
          </button>

          <button
            type="button"
            onClick={() => setShowVersions((s) => !s)}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-200 dark:border-white/10 text-xs font-medium text-slate-700 dark:text-zinc-200 hover:bg-slate-100 dark:hover:bg-white/5 whitespace-nowrap shrink-0"
          >
            <History className="h-4 w-4" />
            {tx("History")}
          </button>

          <button
            type="button"
            disabled={!draft.finalPrompt}
            onClick={exportBundleJson}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-200 dark:border-white/10 text-xs font-medium text-slate-700 dark:text-zinc-200 hover:bg-slate-100 dark:hover:bg-white/5 disabled:opacity-50 whitespace-nowrap shrink-0"
          >
            <Download className="h-4 w-4" />
            {tx("Export Bundle")}
          </button>
        </div>
      </div>

      {generating && (
        <div className="rounded-xl border border-violet-500/30 bg-violet-500/10 p-4 flex items-center gap-3 text-xs text-violet-700 dark:text-violet-200">
          <Loader2 className="h-4 w-4 animate-spin shrink-0" />
          <span>{tx("Synthesizing contiguous Shot Breakdown, Final Prompt, Negative Prompt, and 4 Creative Variations...")}</span>
        </div>
      )}

      {errorMsg && (
        <div role="alert" className="rounded-xl border border-red-500/30 bg-red-500/10 p-4 flex items-center justify-between gap-3 text-xs text-red-600 dark:text-red-300">
          <span>{errorMsg}</span>
          <button
            type="button"
            onClick={handleGenerateWithProvider}
            className="inline-flex items-center gap-1 px-3 py-1 rounded-md bg-red-600 text-white font-medium whitespace-nowrap shrink-0"
          >
            <RefreshCw className="h-3.5 w-3.5" />
            Retry
          </button>
        </div>
      )}

      {/* Version History & Compare Panel */}
      {showVersions && (
        <section className="rounded-xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#11131B] p-4 space-y-3">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-semibold text-slate-900 dark:text-zinc-100">
              Saved Prompt Versions ({project.promptVersions.length})
            </h3>
            {compareVersion && (
              <button
                type="button"
                onClick={() => setCompareVersion(null)}
                className="text-xs text-violet-500 hover:underline"
              >
                {tx("Close Comparison")}
              </button>
            )}
          </div>
          {project.promptVersions.length === 0 ? (
            <p className="text-xs text-slate-500 dark:text-zinc-400">
              No saved snapshots yet. Click <strong>{tx("Save Version")}</strong> {tx("to snapshot the current prompt and shot plan.")}
            </p>
          ) : (
            <div className="space-y-2">
              {project.promptVersions.map((ver) => (
                <div
                  key={ver.id}
                  className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-black/30 px-3 py-2 text-xs"
                >
                  <div>
                    <span className="font-semibold text-slate-900 dark:text-zinc-100">{ver.label}</span>
                    <span className="mx-2 text-slate-400">·</span>
                    <span className="font-mono-tabular text-slate-500 dark:text-zinc-400">
                      {new Date(ver.createdAt).toLocaleString()} · {ver.shots.length} shots
                    </span>
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setCompareVersion(ver)}
                      className="px-2.5 py-1 rounded border border-slate-200 dark:border-white/10 hover:bg-white dark:hover:bg-white/5"
                    >
                      {tx("Compare")}
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        onUpdateProject({
                          shots: ver.shots,
                          activePromptDraft: {
                            detailMode: ver.detailMode,
                            referenceMappingText: ver.referenceMappingText,
                            finalPrompt: ver.finalPrompt,
                            negativePrompt: ver.negativePrompt,
                            variations: ver.variations,
                          },
                        })
                      }
                      className="px-2.5 py-1 rounded bg-violet-600 text-white"
                    >
                      {tx("Restore")}
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}

          {compareVersion && (
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-3 pt-2 border-t border-slate-200 dark:border-white/10">
              <div>
                <div className="text-[11px] font-semibold text-slate-500 dark:text-zinc-400 mb-1">
                  Saved: {compareVersion.label}
                </div>
                <pre className="max-h-56 overflow-auto rounded-lg border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-black/40 p-3 text-xs whitespace-pre-wrap font-mono-tabular text-slate-700 dark:text-zinc-300">
                  {compareVersion.finalPrompt}
                </pre>
              </div>
              <div>
                <div className="text-[11px] font-semibold text-violet-500 mb-1">{tx("Current Active Draft")}</div>
                <pre className="max-h-56 overflow-auto rounded-lg border border-violet-500/30 bg-slate-50 dark:bg-black/40 p-3 text-xs whitespace-pre-wrap font-mono-tabular text-slate-700 dark:text-zinc-300">
                  {draft.finalPrompt}
                </pre>
              </div>
            </div>
          )}
        </section>
      )}

      {/* 4 Output Tabs */}
      <div className="rounded-xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#11131B] overflow-hidden">
        <div
          role="tablist"
          aria-label={tx("Prompt Output Tabs")}
          className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 dark:border-white/10 px-4 py-2.5 bg-slate-50 dark:bg-black/30"
        >
          <div className="flex flex-wrap items-center gap-1">
            {(
              [
                { id: 'final', label: 'Final Prompt' },
                { id: 'shots', label: `Shot Breakdown (${project.shots.length})` },
                { id: 'negative', label: 'Negative Prompt' },
                { id: 'variations', label: `Variations (${draft.variations.length})` },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={activeTab === tab.id}
                onClick={() => setActiveTab(tab.id)}
                className={`px-3.5 py-1.5 rounded-lg text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                  activeTab === tab.id
                    ? 'bg-violet-600 text-white'
                    : 'text-slate-600 dark:text-zinc-300 hover:bg-slate-200/70 dark:hover:bg-white/5'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          {activeTab === 'final' && (
            <div className="flex items-center gap-2">
              <span className="text-[11px] text-slate-500 dark:text-zinc-400">{tx("Verbosity:")}</span>
              <div className="flex items-center gap-1 p-0.5 rounded-md bg-slate-200/70 dark:bg-black/50">
                {(['short', 'standard', 'detailed'] as PromptDetailMode[]).map((m) => (
                  <button
                    key={m}
                    type="button"
                    onClick={() => handleDeterministicAssemble(m)}
                    className={`px-2 py-1 rounded text-[11px] font-medium capitalize whitespace-nowrap shrink-0 ${
                      draft.detailMode === m
                        ? 'bg-white dark:bg-violet-600 text-slate-900 dark:text-white'
                        : 'text-slate-600 dark:text-zinc-400'
                    }`}
                  >
                    {m}
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>

        <div className="p-5">
          {activeTab === 'final' && (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                <div className="flex items-center gap-2 font-mono-tabular">
                  <span className={overLimit ? 'text-red-500 font-semibold' : 'text-slate-600 dark:text-zinc-300'}>
                    {charCount} / {charLimit} chars
                  </span>
                  <span aria-hidden="true" className="text-slate-400">·</span>
                  <span className="text-slate-500 dark:text-zinc-400">
                    Target: {targetModel?.displayName ?? project.settings.targetVideoModelId}
                  </span>
                </div>
                <button
                  type="button"
                  disabled={!draft.finalPrompt}
                  onClick={() => handleCopy(draft.finalPrompt, 'final')}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-violet-600 hover:bg-violet-700 disabled:opacity-50 text-white text-xs font-medium whitespace-nowrap shrink-0"
                >
                  {copiedKey === 'final' ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
                  {copiedKey === 'final' ? 'Copied Prompt' : 'Copy Final Prompt'}
                </button>
              </div>

              {overLimit && (
                <div role="alert" className="rounded-lg border border-amber-500/30 bg-amber-500/10 p-3 flex items-center gap-2 text-xs text-amber-800 dark:text-amber-200">
                  <AlertTriangle className="h-4 w-4 text-amber-500 shrink-0" />
                  <span>
                    Prompt exceeds {charLimit} character budget for the selected target model. Switch Verbosity to <strong>{tx("Short")}</strong> {tx("or trim text below.")}
                  </span>
                </div>
              )}

              <textarea
                rows={14}
                aria-label={tx("Final Prompt Editor")}
                value={draft.finalPrompt}
                onChange={(e) =>
                  onUpdateProject({
                    activePromptDraft: { ...draft, finalPrompt: e.target.value },
                  })
                }
                placeholder={tx("Click 'Assemble Local Prompt' or 'Generate with AI Provider' to build your Reference-Mapped prompt.")}
                className="w-full rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-black/40 p-4 text-xs leading-relaxed font-mono-tabular text-slate-900 dark:text-zinc-100 focus:outline-none focus:border-violet-500"
              />
            </div>
          )}

          {activeTab === 'shots' && (
            <ShotPlannerPanel
              shots={project.shots}
              assets={project.assets}
              targetDurationSec={targetDurationSec}
              onChangeShots={(nextShots) => onUpdateProject({ shots: nextShots })}
            />
          )}

          {activeTab === 'negative' && (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                <p className="text-slate-600 dark:text-zinc-300">
                  {targetModel && !targetModel.supportsNegativePromptField
                    ? `Target "${targetModel.displayName}" uses inline Negative Constraints merged inside Final Prompt.`
                    : 'Dedicated Negative Prompt field ready for targets supporting separate exclusions.'}
                </p>
                <button
                  type="button"
                  disabled={!draft.negativePrompt}
                  onClick={() => handleCopy(draft.negativePrompt, 'neg')}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-violet-600 hover:bg-violet-700 disabled:opacity-50 text-white text-xs font-medium whitespace-nowrap shrink-0"
                >
                  {copiedKey === 'neg' ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
                  {copiedKey === 'neg' ? 'Copied' : 'Copy Negative Prompt'}
                </button>
              </div>
              <textarea
                rows={6}
                aria-label={tx("Negative Prompt Editor")}
                value={draft.negativePrompt}
                onChange={(e) =>
                  onUpdateProject({
                    activePromptDraft: { ...draft, negativePrompt: e.target.value },
                  })
                }
                className="w-full rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-black/40 p-4 text-xs leading-relaxed font-mono-tabular text-slate-900 dark:text-zinc-100 focus:outline-none focus:border-violet-500"
              />
            </div>
          )}

          {activeTab === 'variations' && (
            <div className="space-y-4">
              {draft.variations.length === 0 ? (
                <div className="rounded-xl border border-dashed border-slate-300 dark:border-white/15 p-8 text-center text-xs text-slate-500 dark:text-zinc-400">
                  No variations generated yet. Click <strong>{tx("Assemble Local Prompt")}</strong> or <strong>{tx("Generate with AI Provider")}</strong> {tx("to create Dynamic, Minimal, Emotional, and Performance-Focused approaches.")}
                </div>
              ) : (
                <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                  {draft.variations.map((v) => (
                    <div
                      key={v.id}
                      className="rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50/70 dark:bg-[#161923] p-4 space-y-3 flex flex-col justify-between"
                    >
                      <div className="space-y-2">
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-sm font-semibold text-slate-900 dark:text-zinc-100">
                            {v.title}
                          </span>
                          <span className="text-[11px] font-mono-tabular text-violet-600 dark:text-violet-300">
                            {v.styleName}
                          </span>
                        </div>
                        <p className="text-xs text-slate-600 dark:text-zinc-400">{v.rationale}</p>
                        <pre className="max-h-44 overflow-auto rounded-lg border border-slate-200 dark:border-white/10 bg-white dark:bg-black/40 p-3 text-[11px] whitespace-pre-wrap font-mono-tabular text-slate-800 dark:text-zinc-200">
                          {v.promptText}
                        </pre>
                      </div>
                      <div className="flex items-center justify-end gap-2 pt-2">
                        <button
                          type="button"
                          onClick={() => handleCopy(v.promptText, v.id)}
                          className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-slate-200 dark:border-white/10 text-xs font-medium text-slate-700 dark:text-zinc-200 hover:bg-slate-100 dark:hover:bg-white/5 whitespace-nowrap shrink-0"
                        >
                          {copiedKey === v.id ? <Check className="h-3.5 w-3.5 text-emerald-500" /> : <Copy className="h-3.5 w-3.5" />}
                          {copiedKey === v.id ? 'Copied' : 'Copy'}
                        </button>
                        <button
                          type="button"
                          onClick={() => applyVariation(v)}
                          className="px-3 py-1.5 rounded-lg bg-violet-600 hover:bg-violet-700 text-white text-xs font-medium whitespace-nowrap shrink-0"
                        >
                          {tx("Use as Active Prompt")}
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
