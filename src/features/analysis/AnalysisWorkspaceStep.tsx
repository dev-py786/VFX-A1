import { useRef, useState } from 'react';
import { AlertTriangle, CheckCircle2, Loader2, RefreshCw, Sparkles, XCircle } from 'lucide-react';
import type { AnalysisField, AnalysisResult, Project } from '../../types/studio';
import { analyzeProjectWithServer } from '../../services/studioApi';

import { useUiLanguage, translateUiText } from '../../lib/i18n';

interface AnalysisWorkspaceStepProps {
  project: Project;
  providerKey: 'gemini' | 'openai' | 'anthropic';
  providerName: string;
  modelName: string;
  providerConfigured: boolean;
  onUpdateAnalysis: (analysis: AnalysisResult) => void;
}

function FindingGroup({
  title,
  emptyHint,
  fields,
  onEditField,
}: {
  title: string;
  emptyHint: string;
  fields: AnalysisField[];
  onEditField: (id: string, value: string) => void;
}) {
  const uiLanguage = useUiLanguage();
  const tx = (value: string) => translateUiText(uiLanguage, value);

  return (
    <div className="rounded-xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#11131B] p-4 space-y-3">
      <div className="flex items-center justify-between border-b border-slate-200 dark:border-white/10 pb-2.5">
        <h3 className="text-sm font-semibold text-slate-900 dark:text-zinc-100">{title}</h3>
        <span className="text-xs text-slate-500 dark:text-zinc-400 font-mono-tabular">
          {fields.length} item(s)
        </span>
      </div>

      {fields.length === 0 ? (
        <p className="text-xs text-slate-500 dark:text-zinc-400 py-2">{emptyHint}</p>
      ) : (
        <div className="space-y-3">
          {fields.map((field) => (
            <div key={field.id} className="space-y-1.5">
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                <span className="font-medium text-slate-800 dark:text-zinc-200">{field.label}</span>
                <div className="flex items-center gap-2 text-[11px] font-mono-tabular text-slate-500 dark:text-zinc-400">
                  <span>
                    Source:{' '}
                    <strong className="font-medium text-slate-700 dark:text-zinc-200">
                      {field.source === 'extracted'
                        ? 'Extracted'
                        : field.source === 'user_override'
                          ? 'User Override'
                          : 'Model Inference'}
                    </strong>
                  </span>
                  <span aria-hidden="true">·</span>
                  <span
                    className={
                      field.confidence === 'high'
                        ? 'text-emerald-600 dark:text-emerald-400'
                        : field.confidence === 'estimated'
                          ? 'text-amber-600 dark:text-amber-400'
                          : 'text-slate-500 dark:text-zinc-400'
                    }
                  >
                    Confidence: {field.confidence}
                  </span>
                </div>
              </div>
              <textarea
                rows={2}
                aria-label={field.label}
                value={field.value}
                onChange={(e) => onEditField(field.id, e.target.value)}
                className="w-full rounded-lg border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-black/30 px-3 py-2 text-xs text-slate-900 dark:text-zinc-100 focus:outline-none focus:border-violet-500"
              />
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

export function AnalysisWorkspaceStep({
  project,
  providerKey,
  providerName,
  modelName,
  providerConfigured,
  onUpdateAnalysis,
}: AnalysisWorkspaceStepProps) {
  const uiLanguage = useUiLanguage();
  const tx = (value: string) => translateUiText(uiLanguage, value);
  const [running, setRunning] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const abortRef = useRef<AbortController | null>(null);

  const hasAudio = project.assets.some((a) => a.category === 'audio');
  const hasChars = project.assets.some((a) => a.category === 'character');
  const hasEnvs = project.assets.some((a) => a.category === 'environment');

  const preflightWarnings: string[] = [];
  if (!hasAudio) preflightWarnings.push('No music track uploaded (@a1 missing). Audio tempo and vocal timing cannot be grounded.');
  if (!hasChars) preflightWarnings.push('No character reference uploaded (@imageN missing). Identity preservation will be generic.');
  if (!hasEnvs) preflightWarnings.push('No environment image uploaded. Visual style settings will guide location continuity.');
  if (hasAudio && providerKey !== 'gemini') {
    preflightWarnings.push('The selected OpenAI / Anthropic analysis adapter receives audio metadata only, not the raw audio file. Use Gemini for raw audio analysis.');
  }
  if (project.assets.some((asset) => asset.category === 'video' && !(asset.extractedFrames?.length))) {
    preflightWarnings.push('At least one video reference has no extracted keyframes. Its visual content cannot be analyzed until keyframe extraction succeeds.');
  }

  const runAnalysis = async () => {
    setErrorMsg(null);
    const controller = new AbortController();
    abortRef.current = controller;
    setRunning(true);
    onUpdateAnalysis({ ...project.analysis, status: 'running', errorMessage: undefined });

    try {
      const res = await analyzeProjectWithServer(project, providerKey, modelName, controller.signal);
      onUpdateAnalysis(res.analysis);
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') {
        onUpdateAnalysis({ ...project.analysis, status: 'idle', errorMessage: 'Analysis canceled by user.' });
        setErrorMsg('Analysis canceled.');
      } else {
        const msg = err instanceof Error ? err.message : 'Analysis failed.';
        onUpdateAnalysis({ ...project.analysis, status: 'failed', errorMessage: msg });
        setErrorMsg(msg);
      }
    } finally {
      setRunning(false);
      abortRef.current = null;
    }
  };

  const cancelAnalysis = () => {
    abortRef.current?.abort();
  };

  const updateGroupField = (
    group: 'characterFindings' | 'environmentFindings' | 'audioFindings' | 'videoFindings',
    id: string,
    newVal: string,
  ) => {
    const nextList = project.analysis[group].map((f) =>
      f.id === id ? { ...f, value: newVal, source: 'user_override' as const, confidence: 'high' as const } : f,
    );
    onUpdateAnalysis({ ...project.analysis, [group]: nextList });
  };

  return (
    <div className="space-y-6">
      {/* Control Header */}
      <div className="rounded-xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#11131B] p-5 flex flex-wrap items-center justify-between gap-4">
        <div className="space-y-1">
          <h2 className="text-base font-semibold text-slate-900 dark:text-zinc-100">
            {tx("Reference Analysis Workspace")}
          </h2>
          <p className="text-xs text-slate-500 dark:text-zinc-400">
            {tx("Inspects uploaded audio, character photos, locations, and video keyframes via the selected server-side provider. Every finding separates direct extraction, model inference, and your edits.")}
          </p>
        </div>
        <div className="flex items-center gap-2.5">
          {running ? (
            <button
              type="button"
              onClick={cancelAnalysis}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-lg border border-red-500/30 bg-red-500/10 text-red-600 dark:text-red-300 text-xs font-medium hover:bg-red-500/20 whitespace-nowrap shrink-0"
            >
              <XCircle className="h-4 w-4" />
              {tx("Cancel Analysis")}
            </button>
          ) : (
            <button
              type="button"
              onClick={runAnalysis}
              disabled={project.assets.length === 0 || !providerConfigured}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-violet-600 hover:bg-violet-700 disabled:opacity-50 disabled:cursor-not-allowed text-white text-xs font-medium transition-colors whitespace-nowrap shrink-0"
            >
              {project.analysis.status === 'succeeded' ? (
                <RefreshCw className="h-4 w-4" />
              ) : (
                <Sparkles className="h-4 w-4" />
              )}
              {project.analysis.status === 'succeeded' ? 'Re-run AI Analysis' : 'Run AI Analysis'}
            </button>
          )}
        </div>
      </div>

      {!providerConfigured && (
        <div
          role="status"
          className="rounded-xl border border-amber-500/30 bg-amber-500/10 p-4 flex items-start gap-3 text-xs text-amber-800 dark:text-amber-200"
        >
          <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5 text-amber-500" />
          <div>
            <p className="font-semibold">{tx("Selected provider secret not configured")}: {providerName}</p>
            <p className="mt-1 opacity-90">
              Live AI analysis is disabled because <code className="font-mono">{tx("provider API key")}</code> {tx("is not set in server Secrets. You can still configure Camera Studio, edit Shot Planner manually, and assemble deterministic prompts offline.")}
            </p>
          </div>
        </div>
      )}

      {preflightWarnings.length > 0 && (
        <div className="rounded-xl border border-amber-500/25 bg-amber-500/5 p-4 space-y-1.5">
          <p className="text-xs font-semibold text-amber-700 dark:text-amber-300 flex items-center gap-2">
            <AlertTriangle className="h-4 w-4" />
            {tx("Input Readiness Warnings")}
          </p>
          <ul className="list-disc pl-5 text-xs text-slate-600 dark:text-zinc-300 space-y-1">
            {preflightWarnings.map((w, idx) => (
              <li key={idx}>{tx(w)}</li>
            ))}
          </ul>
        </div>
      )}

      {running && (
        <div className="rounded-xl border border-violet-500/30 bg-violet-500/10 p-4 flex items-center gap-3 text-xs text-violet-700 dark:text-violet-200">
          <Loader2 className="h-4 w-4 animate-spin shrink-0" />
          <span>{tx("Running multimodal reference analysis on selected server-side provider adapter...")}</span>
        </div>
      )}

      {errorMsg && (
        <div
          role="alert"
          className="rounded-xl border border-red-500/30 bg-red-500/10 p-4 flex items-center justify-between gap-3 text-xs text-red-600 dark:text-red-300"
        >
          <span>{errorMsg}</span>
          <button
            type="button"
            onClick={runAnalysis}
            className="px-3 py-1 rounded-md bg-red-600 text-white font-medium whitespace-nowrap shrink-0"
          >
            Retry
          </button>
        </div>
      )}

      {project.analysis.status === 'succeeded' && (
        <div className="flex flex-wrap items-center gap-2 text-xs text-emerald-700 dark:text-emerald-300">
          <CheckCircle2 className="h-4 w-4" />
          <span>
            Analysis ready · Provider: {project.analysis.providerUsed ?? 'Gemini'} · Model: {project.analysis.modelUsed ?? 'gemini-4-hydrogen'}
          </span>
        </div>
      )}

      {project.analysis.warnings.length > 0 && (
        <div className="rounded-lg border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-black/25 p-3 text-xs text-slate-600 dark:text-zinc-300 space-y-1">
          {project.analysis.warnings.map((w, idx) => (
            <p key={idx}>• {w}</p>
          ))}
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <FindingGroup
          title={tx("Character Identity Continuity")}
          emptyHint={tx("Run AI Analysis or upload character images to inspect visible facial, hair, and wardrobe cues.")}
          fields={project.analysis.characterFindings}
          onEditField={(id, val) => updateGroupField('characterFindings', id, val)}
        />
        <FindingGroup
          title={tx("Location & Lighting Continuity")}
          emptyHint={tx("Run AI Analysis or upload environment photos to extract atmosphere, time of day, and key lighting.")}
          fields={project.analysis.environmentFindings}
          onEditField={(id, val) => updateGroupField('environmentFindings', id, val)}
        />
        <FindingGroup
          title={tx("Music Structure & Energy")}
          emptyHint={tx("Upload an audio track and run analysis. Unverified BPM values are always labeled estimated.")}
          fields={project.analysis.audioFindings}
          onEditField={(id, val) => updateGroupField('audioFindings', id, val)}
        />
        <FindingGroup
          title={tx("Video Style Reference Notes")}
          emptyHint={tx("Optional: upload a reference clip to extract framing and pacing directives separately from audio.")}
          fields={project.analysis.videoFindings}
          onEditField={(id, val) => updateGroupField('videoFindings', id, val)}
        />
      </div>
    </div>
  );
}
