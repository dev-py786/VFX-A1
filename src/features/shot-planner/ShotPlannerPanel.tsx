import { useState } from 'react';
import {
  AlertTriangle,
  ArrowDown,
  ArrowUp,
  Check,
  Copy,
  Download,
  Plus,
  Sparkles,
  Trash2,
} from 'lucide-react';
import type {
  Asset,
  CameraMovementId,
  CutTransitionType,
  Shot,
  ShotTypeId,
} from '../../types/studio';
import { CAMERA_MOVEMENT_CATALOG, SHOT_TYPE_CATALOG } from '../../lib/presets';
import {
  exportShotsToCsv,
  getDefaultShotReferenceTags,
  resolveShotReferenceTags,
  getMovementLabel,
  getShotTypeLabel,
  normalizeShotsTimeline,
  validateShotsTimeline,
} from '../../lib/studio-logic';

import { useUiLanguage, translateUiText } from '../../lib/i18n';

interface ShotPlannerPanelProps {
  shots: Shot[];
  assets: Asset[];
  targetDurationSec: number;
  onChangeShots: (shots: Shot[]) => void;
}

export function ShotPlannerPanel({ shots, assets, targetDurationSec, onChangeShots }: ShotPlannerPanelProps) {
  const visualReferenceAssets = assets.filter((asset) => asset.category !== 'audio');
  const uiLanguage = useUiLanguage();
  const tx = (value: string) => translateUiText(uiLanguage, value);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const validation = validateShotsTimeline(shots, targetDurationSec);

  const copyShotText = async (shot: Shot) => {
    const referenceTags = resolveShotReferenceTags(shot, assets);
    const text = `Shot #${shot.shotNumber} [${shot.startSec}s - ${shot.endSec}s | ${shot.durationSec}s]\nReferences: ${referenceTags.join(' + ') || 'None'}\nFraming: ${tx(getShotTypeLabel(shot.shotType))} · Movement: ${tx(getMovementLabel(shot.movement))}\nPerformance: ${shot.subjectAndPerformance}\nLighting & Scene: ${shot.sceneLightingFraming}\nMusical Cue: ${shot.musicalMotivation}\nTransition: ${shot.transition}`;
    await navigator.clipboard.writeText(text);
    setCopiedId(shot.id);
    setTimeout(() => setCopiedId(null), 1500);
  };

  const handleAddShot = () => {
    const lastEnd = shots.length > 0 ? shots[shots.length - 1].endSec : 0;
    const newShot: Shot = {
      id: `shot-${Date.now().toString(36)}`,
      shotNumber: shots.length + 1,
      startSec: lastEnd,
      endSec: lastEnd + 3,
      durationSec: 3,
      shotType: 'medium-close-up',
      movement: 'dolly-in',
      subjectAndPerformance: 'Performer delivers vocal phrase with natural expression.',
      sceneLightingFraming: 'Cohesive key light matching project mood.',
      musicalMotivation: 'Phrase transition',
      transition: 'Beat Cut',
      referenceTags: getDefaultShotReferenceTags(assets),
    };
    onChangeShots(normalizeShotsTimeline([...shots, newShot], targetDurationSec));
  };

  const handleDeleteShot = (id: string) => {
    const remaining = shots.filter((s) => s.id !== id);
    onChangeShots(remaining.length > 0 ? normalizeShotsTimeline(remaining, targetDurationSec) : []);
  };

  const handleMoveShot = (idx: number, dir: -1 | 1) => {
    const target = idx + dir;
    if (target < 0 || target >= shots.length) return;
    const copy = [...shots];
    const [moved] = copy.splice(idx, 1);
    copy.splice(target, 0, moved);
    onChangeShots(normalizeShotsTimeline(copy, targetDurationSec));
  };

  const updateShot = (id: string, patch: Partial<Shot>, reNormalize = false) => {
    const next = shots.map((s) => (s.id === id ? { ...s, ...patch } : s));
    onChangeShots(reNormalize ? normalizeShotsTimeline(next, targetDurationSec) : next);
  };

  const downloadFile = (content: string, filename: string, mime: string) => {
    const blob = new Blob([content], { type: mime });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-4">
      {/* Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-3 text-xs">
          <span className="font-semibold text-slate-900 dark:text-zinc-100">
            Timeline Coverage:{' '}
            <span className="font-mono-tabular text-violet-600 dark:text-violet-400">
              {validation.totalDurationSec}s / {targetDurationSec}s
            </span>
          </span>
          <span aria-hidden="true" className="text-slate-400">·</span>
          <span className="font-mono-tabular text-slate-500 dark:text-zinc-400">{shots.length} shot(s)</span>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {!validation.valid && shots.length > 0 && (
            <button
              type="button"
              onClick={() => onChangeShots(normalizeShotsTimeline(shots, targetDurationSec))}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-amber-600 hover:bg-amber-700 text-white text-xs font-medium whitespace-nowrap shrink-0"
            >
              <Sparkles className="h-3.5 w-3.5" />
              Align to {targetDurationSec}s
            </button>
          )}
          <button
            type="button"
            onClick={handleAddShot}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-violet-600 hover:bg-violet-700 text-white text-xs font-medium whitespace-nowrap shrink-0"
          >
            <Plus className="h-3.5 w-3.5" />
            {tx("Add Shot")}
          </button>
          <button
            type="button"
            disabled={shots.length === 0}
            onClick={() => downloadFile(JSON.stringify(shots, null, 2), 'shot-breakdown.json', 'application/json')}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 dark:border-white/10 text-xs font-medium text-slate-700 dark:text-zinc-200 hover:bg-slate-100 dark:hover:bg-white/5 disabled:opacity-50 whitespace-nowrap shrink-0"
          >
            <Download className="h-3.5 w-3.5" />
            {tx("Export JSON")}
          </button>
          <button
            type="button"
            disabled={shots.length === 0}
            onClick={() => downloadFile(exportShotsToCsv(shots), 'shot-breakdown.csv', 'text/csv')}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 dark:border-white/10 text-xs font-medium text-slate-700 dark:text-zinc-200 hover:bg-slate-100 dark:hover:bg-white/5 disabled:opacity-50 whitespace-nowrap shrink-0"
          >
            <Download className="h-3.5 w-3.5" />
            {tx("Export CSV")}
          </button>
        </div>
      </div>

      {/* Visual Timeline Scrubber Bar */}
      {shots.length > 0 && (
        <div className="rounded-lg border border-slate-200 dark:border-white/10 bg-slate-100 dark:bg-black/40 p-2">
          <div className="flex w-full gap-1 h-10">
            {shots.map((s) => {
              const pct = Math.max(8, (s.durationSec / Math.max(1, targetDurationSec)) * 100);
              return (
                <div
                  key={s.id}
                  style={{ width: `${pct}%` }}
                  title={`Shot #${s.shotNumber}: ${s.startSec}s-${s.endSec}s (${tx(getShotTypeLabel(s.shotType))})`}
                  className="rounded-md bg-violet-600/20 border border-violet-500/40 px-2 py-1 flex flex-col justify-center overflow-hidden"
                >
                  <div className="text-[11px] font-semibold text-violet-700 dark:text-violet-200 truncate font-mono-tabular">
                    #{s.shotNumber} · {s.durationSec}s
                  </div>
                  <div className="text-[10px] text-slate-600 dark:text-zinc-400 truncate">
                    {getShotTypeLabel(s.shotType)}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {!validation.valid && shots.length > 0 && (
        <div role="alert" className="rounded-lg border border-amber-500/30 bg-amber-500/10 p-3 text-xs text-amber-800 dark:text-amber-200 space-y-1">
          <div className="font-semibold flex items-center gap-1.5">
            <AlertTriangle className="h-4 w-4 text-amber-500" />
            {tx("Timeline Alignment Warning")}
          </div>
          {validation.errors.map((err, i) => (
            <p key={i}>• {err}</p>
          ))}
        </div>
      )}

      {/* Shot List */}
      {shots.length === 0 ? (
        <div className="rounded-xl border border-dashed border-slate-300 dark:border-white/15 p-8 text-center text-xs text-slate-500 dark:text-zinc-400">
          No shots planned yet. Click <strong>{tx("Add Shot")}</strong> or run <strong>{tx("Generate Shot Plan & Prompts")}</strong> {tx("above.")}
        </div>
      ) : (
        <div className="space-y-3">
          {shots.map((shot, idx) => (
            <div
              key={shot.id}
              className="rounded-xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#161923] p-4 space-y-3"
            >
              <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-slate-200 dark:border-white/10">
                <div className="flex flex-wrap items-center gap-2 text-xs">
                  <span className="font-mono-tabular font-semibold text-violet-600 dark:text-violet-400">
                    Shot #{shot.shotNumber}
                  </span>
                  <span aria-hidden="true" className="text-slate-400">·</span>
                  <span className="font-mono-tabular text-slate-600 dark:text-zinc-300">
                    {shot.startSec}s – {shot.endSec}s ({shot.durationSec}s)
                  </span>
                </div>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    disabled={idx === 0}
                    onClick={() => handleMoveShot(idx, -1)}
                    aria-label={`Move Shot ${shot.shotNumber} up`}
                    className="p-1.5 rounded-md border border-slate-200 dark:border-white/10 text-slate-600 dark:text-zinc-300 hover:bg-slate-100 dark:hover:bg-white/5 disabled:opacity-40"
                  >
                    <ArrowUp className="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    disabled={idx === shots.length - 1}
                    onClick={() => handleMoveShot(idx, 1)}
                    aria-label={`Move Shot ${shot.shotNumber} down`}
                    className="p-1.5 rounded-md border border-slate-200 dark:border-white/10 text-slate-600 dark:text-zinc-300 hover:bg-slate-100 dark:hover:bg-white/5 disabled:opacity-40"
                  >
                    <ArrowDown className="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => copyShotText(shot)}
                    aria-label={`Copy Shot ${shot.shotNumber}`}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md border border-slate-200 dark:border-white/10 text-xs text-slate-700 dark:text-zinc-200 hover:bg-slate-100 dark:hover:bg-white/5 whitespace-nowrap shrink-0"
                  >
                    {copiedId === shot.id ? <Check className="h-3.5 w-3.5 text-emerald-500" /> : <Copy className="h-3.5 w-3.5" />}
                    {copiedId === shot.id ? 'Copied' : 'Copy'}
                  </button>
                  <button
                    type="button"
                    onClick={() => handleDeleteShot(shot.id)}
                    aria-label={`Delete Shot ${shot.shotNumber}`}
                    className="p-1.5 rounded-md text-red-500 hover:bg-red-500/10"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>

              {visualReferenceAssets.length > 0 && (
                <div className="rounded-lg border border-violet-500/20 bg-violet-500/5 p-3 space-y-2">
                  <div className="text-[11px] font-semibold text-slate-700 dark:text-zinc-200">{tx("Visual references used by this shot")}</div>
                  <div className="flex flex-wrap gap-2">
                    {visualReferenceAssets.map((asset) => {
                      const selectedRefs = resolveShotReferenceTags(shot, assets);
                      const checked = selectedRefs.includes(asset.refTag);
                      return (
                        <label key={asset.id} className="inline-flex items-center gap-1.5 rounded-md border border-slate-200 dark:border-white/10 bg-white/70 dark:bg-black/20 px-2 py-1 text-[11px] cursor-pointer">
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={(event) => {
                              const nextRefs = event.target.checked
                                ? [...selectedRefs, asset.refTag]
                                : selectedRefs.filter((tag) => tag !== asset.refTag);
                              updateShot(shot.id, { referenceTags: [...new Set(nextRefs)] });
                            }}
                            className="accent-violet-600"
                          />
                          <span className="font-mono-tabular font-semibold text-violet-600 dark:text-violet-300">{asset.refTag}</span>
                          <span className="max-w-36 truncate text-slate-600 dark:text-zinc-300">{asset.roleLabel || asset.name}</span>
                        </label>
                      );
                    })}
                  </div>
                  <p className="text-[10px] text-slate-500 dark:text-zinc-400">{tx("Select both a character and a location when the performer should appear inside that environment.")}</p>
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                <label className="block">
                  <span className="text-[11px] text-slate-500 dark:text-zinc-400">{tx("Duration (sec)")}</span>
                  <input
                    type="number"
                    step={0.5}
                    min={0.5}
                    max={60}
                    value={shot.durationSec}
                    onChange={(e) => updateShot(shot.id, { durationSec: Number(e.target.value) || 1 }, true)}
                    className="mt-0.5 w-full rounded-md border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-black/30 px-2.5 py-1.5 text-xs font-mono-tabular text-slate-900 dark:text-zinc-100"
                  />
                </label>

                <label className="block">
                  <span className="text-[11px] text-slate-500 dark:text-zinc-400">{tx("Shot Type / Angle")}</span>
                  <select
                    value={shot.shotType}
                    onChange={(e) => updateShot(shot.id, { shotType: e.target.value as ShotTypeId })}
                    className="mt-0.5 w-full rounded-md border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-black/30 px-2.5 py-1.5 text-xs text-slate-900 dark:text-zinc-100"
                  >
                    {SHOT_TYPE_CATALOG.map((st) => (
                      <option key={st.id} value={st.id}>
                        {uiLanguage === 'fa' ? st.labelFa : st.label}
                      </option>
                    ))}
                  </select>
                </label>

                <label className="block">
                  <span className="text-[11px] text-slate-500 dark:text-zinc-400">{tx("Camera Movement")}</span>
                  <select
                    value={shot.movement}
                    onChange={(e) => updateShot(shot.id, { movement: e.target.value as CameraMovementId })}
                    className="mt-0.5 w-full rounded-md border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-black/30 px-2.5 py-1.5 text-xs text-slate-900 dark:text-zinc-100"
                  >
                    {CAMERA_MOVEMENT_CATALOG.map((m) => (
                      <option key={m.id} value={m.id}>
                        {uiLanguage === 'fa' ? m.labelFa : m.label}
                      </option>
                    ))}
                  </select>
                </label>

                <label className="block">
                  <span className="text-[11px] text-slate-500 dark:text-zinc-400">{tx("Transition / Cut")}</span>
                  <select
                    value={shot.transition}
                    onChange={(e) => updateShot(shot.id, { transition: e.target.value as CutTransitionType })}
                    className="mt-0.5 w-full rounded-md border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-black/30 px-2.5 py-1.5 text-xs text-slate-900 dark:text-zinc-100"
                  >
                    <option value="Hard Cut">{tx("Hard Cut")}</option>
                    <option value="Beat Cut">{tx("Beat Cut")}</option>
                    <option value="Match Cut">{tx("Match Cut")}</option>
                    <option value="Cross Dissolve">{tx("Cross Dissolve")}</option>
                    <option value="Whip Pan">{tx("Whip Pan")}</option>
                    <option value="Flash Cut">{tx("Flash Cut")}</option>
                  </select>
                </label>
              </div>

              <div className="grid grid-cols-1 lg:grid-cols-3 gap-3">
                <label className="block">
                  <span className="text-[11px] text-slate-500 dark:text-zinc-400">{tx("Subject & Performance")}</span>
                  <textarea
                    rows={2}
                    value={shot.subjectAndPerformance}
                    onChange={(e) => updateShot(shot.id, { subjectAndPerformance: e.target.value })}
                    className="mt-0.5 w-full rounded-md border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-black/30 px-2.5 py-1.5 text-xs text-slate-900 dark:text-zinc-100"
                  />
                </label>
                <label className="block">
                  <span className="text-[11px] text-slate-500 dark:text-zinc-400">{tx("Scene, Lighting & Framing")}</span>
                  <textarea
                    rows={2}
                    value={shot.sceneLightingFraming}
                    onChange={(e) => updateShot(shot.id, { sceneLightingFraming: e.target.value })}
                    className="mt-0.5 w-full rounded-md border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-black/30 px-2.5 py-1.5 text-xs text-slate-900 dark:text-zinc-100"
                  />
                </label>
                <label className="block">
                  <span className="text-[11px] text-slate-500 dark:text-zinc-400">{tx("Musical Motivation / Beat Cue")}</span>
                  <textarea
                    rows={2}
                    value={shot.musicalMotivation}
                    onChange={(e) => updateShot(shot.id, { musicalMotivation: e.target.value })}
                    className="mt-0.5 w-full rounded-md border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-black/30 px-2.5 py-1.5 text-xs text-slate-900 dark:text-zinc-100"
                  />
                </label>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
