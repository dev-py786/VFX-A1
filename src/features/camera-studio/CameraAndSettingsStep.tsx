import { useState } from 'react';
import { AlertTriangle, Camera, Info, Mic, Sliders } from 'lucide-react';
import type {
  CinematicLookConfig,
  AspectRatioOption,
  CameraDirectionConfig,
  CameraSceneConfig,
  CameraMovementId,
  DepthOfFieldStyle,
  DetailLevelOption,
  FramingComposition,
  HeadroomStyle,
  LensFeel,
  LightingMoodOption,
  LipSyncPriority,
  OutputLanguageOption,
  PerformanceDirectionConfig,
  Project,
  ProCameraConfig,
  ProjectSettings,
  ProviderModel,
  ShotTypeId,
  VideoDurationPreset,
  VisualStyleOption,
} from '../../types/studio';
import { CAMERA_MOVEMENT_CATALOG, SHOT_TYPE_CATALOG } from '../../lib/presets';
import { detectCameraMovementConflicts } from '../../lib/studio-logic';
import { ShotIllustration } from '../../components/ShotIllustration';
import { CameraSceneStudio } from './CameraSceneStudio';
import { ProCameraTimeline } from './ProCameraTimeline';
import { CinematicLookLibrary } from './CinematicLookLibrary';

import { useUiLanguage, translateUiText } from '../../lib/i18n';

interface CameraAndSettingsStepProps {
  project: Project;
  models: ProviderModel[];
  onUpdateCamera: (camera: CameraDirectionConfig) => void;
  onUpdateCameraScene: (scene: CameraSceneConfig) => void;
  onUpdateProCamera: (config: ProCameraConfig) => void;
  onUpdateCinematicLook: (config: CinematicLookConfig) => void;
  onUpdatePerformance: (perf: PerformanceDirectionConfig) => void;
  onUpdateSettings: (settings: ProjectSettings) => void;
}

export function CameraAndSettingsStep({
  project,
  models,
  onUpdateCamera,
  onUpdateCameraScene,
  onUpdateProCamera,
  onUpdateCinematicLook,
  onUpdatePerformance,
  onUpdateSettings,
}: CameraAndSettingsStepProps) {
  const uiLanguage = useUiLanguage();
  const tx = (value: string) => translateUiText(uiLanguage, value);
  const [angleFilter, setAngleFilter] = useState<'All' | 'Framing' | 'Angle' | 'Perspective'>('All');

  const cam = project.cameraDirection;
  const perf = project.performanceDirection;
  const settings = project.settings;

  const selectedModel = models.find((m) => m.modelId === settings.targetVideoModelId) ?? models[0];
  const movementConflicts = detectCameraMovementConflicts(cam.selectedMovements);

  const toggleShotType = (id: ShotTypeId) => {
    const exists = cam.selectedShotTypes.includes(id);
    const next = exists ? cam.selectedShotTypes.filter((x) => x !== id) : [...cam.selectedShotTypes, id];
    onUpdateCamera({ ...cam, autoDirection: false, selectedShotTypes: next });
  };

  const toggleMovement = (id: CameraMovementId) => {
    const exists = cam.selectedMovements.includes(id);
    const next = exists ? cam.selectedMovements.filter((x) => x !== id) : [...cam.selectedMovements, id];
    onUpdateCamera({ ...cam, autoDirection: false, selectedMovements: next });
  };

  const filteredShots =
    angleFilter === 'All' ? SHOT_TYPE_CATALOG : SHOT_TYPE_CATALOG.filter((s) => s.category === angleFilter);

  const physicalMovements = CAMERA_MOVEMENT_CATALOG.filter((m) => m.kind === 'Physical Camera Movement');
  const opticalMovements = CAMERA_MOVEMENT_CATALOG.filter((m) => m.kind === 'Optical / Digital Lens Change');
  const stabilizationMovements = CAMERA_MOVEMENT_CATALOG.filter((m) => m.kind === 'Stabilization Style');

  return (
    <div className="space-y-8">
      <CameraSceneStudio key={project.id} config={project.cameraScene} onChange={onUpdateCameraScene} />
      <ProCameraTimeline value={project.proCamera} onChange={onUpdateProCamera} />
      <CinematicLookLibrary value={project.cinematicLook} onChange={onUpdateCinematicLook} />

      {/* Section 1: Camera Direction Studio */}
      <section className="rounded-xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#11131B] p-5 space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 dark:border-white/10 pb-3">
          <div className="flex items-center gap-2.5">
            <Camera className="h-4 w-4 text-violet-500" />
            <div>
              <h2 className="text-base font-semibold text-slate-900 dark:text-zinc-100">
                {tx("Camera Direction Studio")}
              </h2>
              <p className="text-xs text-slate-500 dark:text-zinc-400">
                {tx("Choose one primary framing, combine multiple angles, or enable Auto Direction.")}
              </p>
            </div>
          </div>

          <label className="inline-flex items-center gap-2 text-xs font-medium text-slate-700 dark:text-zinc-200 cursor-pointer">
            <input
              type="checkbox"
              checked={cam.autoDirection}
              onChange={(e) => onUpdateCamera({ ...cam, autoDirection: e.target.checked })}
              className="rounded border-slate-300 dark:border-white/20 text-violet-600 focus:ring-violet-500"
            />
            {tx("Auto Direction (AI selects optimal progression)")}
          </label>
        </div>

        {/* Angle Filter */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <span className="text-xs font-semibold text-slate-700 dark:text-zinc-200">
            Shot Types & Camera Angles ({cam.selectedShotTypes.length} selected)
          </span>
          <div className="flex items-center gap-1 p-1 rounded-lg bg-slate-100 dark:bg-black/40 border border-slate-200 dark:border-white/10">
            {(['All', 'Framing', 'Angle', 'Perspective'] as const).map((tab) => (
              <button
                key={tab}
                type="button"
                onClick={() => setAngleFilter(tab)}
                className={`px-3 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                  angleFilter === tab
                    ? 'bg-white dark:bg-violet-600 text-slate-900 dark:text-white shadow-xs'
                    : 'text-slate-600 dark:text-zinc-400 hover:text-slate-900 dark:hover:text-zinc-100'
                }`}
              >
                {tab}
              </button>
            ))}
          </div>
        </div>

        {/* Visual Shot Type Grid */}
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3">
          {filteredShots.map((shot) => {
            const active = cam.selectedShotTypes.includes(shot.id);
            return (
              <button
                key={shot.id}
                type="button"
                aria-pressed={active}
                onClick={() => toggleShotType(shot.id)}
                className={`text-left rounded-lg border p-2.5 transition-all space-y-2 ${
                  active
                    ? 'border-violet-500 bg-violet-500/10 ring-1 ring-violet-500/40'
                    : 'border-slate-200 dark:border-white/10 bg-slate-50/70 dark:bg-[#161923] hover:border-violet-400/50'
                }`}
              >
                <ShotIllustration shotType={shot.id} active={active} />
                <div>
                  <div className="text-xs font-semibold text-slate-900 dark:text-zinc-100 truncate">
                    {uiLanguage === 'fa' ? shot.labelFa : shot.label}
                  </div>
                  <p className="mt-0.5 text-[11px] leading-snug text-slate-500 dark:text-zinc-400 line-clamp-2">
                    {uiLanguage === 'fa' ? shot.descriptionFa : shot.description}
                  </p>
                </div>
              </button>
            );
          })}
        </div>

        {/* Camera Movements (Physical vs Optical vs Stabilization) */}
        <div className="pt-4 border-t border-slate-200 dark:border-white/10 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-xs font-semibold text-slate-700 dark:text-zinc-200">
              {tx('Camera Movement & Stabilization')} ({cam.selectedMovements.length} {tx('selected')})
            </span>
            <span className="text-[11px] text-slate-500 dark:text-zinc-400">
              {tx("Physical camera travel is separated from optical/digital lens zoom.")}
            </span>
          </div>

          {movementConflicts.length > 0 && (
            <div
              role="alert"
              className="rounded-lg border border-amber-500/40 bg-amber-500/10 p-3 space-y-1 text-xs text-amber-800 dark:text-amber-200"
            >
              <div className="font-semibold flex items-center gap-1.5">
                <AlertTriangle className="h-4 w-4 text-amber-500" />
                {tx("Contradictory Movement Selection")}
              </div>
              {movementConflicts.map((c, idx) => (
                <p key={idx}>• {tx(c.reason)}</p>
              ))}
            </div>
          )}

          <div className="space-y-3">
            <div>
              <div className="text-[11px] font-medium text-slate-500 dark:text-zinc-400 mb-2">
                {tx('Physical Camera Movement')}
              </div>
              <div className="flex flex-wrap gap-2">
                {physicalMovements.map((m) => {
                  const active = cam.selectedMovements.includes(m.id);
                  return (
                    <button
                      key={m.id}
                      type="button"
                      aria-pressed={active}
                      title={tx(m.description)}
                      onClick={() => toggleMovement(m.id)}
                      className={`px-3 py-1.5 rounded-lg text-xs font-medium border transition-colors whitespace-nowrap shrink-0 ${
                        active
                          ? 'bg-violet-600 border-violet-500 text-white'
                          : 'bg-slate-50 dark:bg-[#161923] border-slate-200 dark:border-white/10 text-slate-700 dark:text-zinc-300 hover:border-violet-400/50'
                      }`}
                    >
                      {uiLanguage === 'fa' ? m.labelFa : m.label}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div>
                <div className="text-[11px] font-medium text-slate-500 dark:text-zinc-400 mb-2">
                  {tx('Optical / Digital Lens Change')}
                </div>
                <div className="flex flex-wrap gap-2">
                  {opticalMovements.map((m) => {
                    const active = cam.selectedMovements.includes(m.id);
                    return (
                      <button
                        key={m.id}
                        type="button"
                        aria-pressed={active}
                        title={tx(m.description)}
                        onClick={() => toggleMovement(m.id)}
                        className={`px-3 py-1.5 rounded-lg text-xs font-medium border transition-colors whitespace-nowrap shrink-0 ${
                          active
                            ? 'bg-violet-600 border-violet-500 text-white'
                            : 'bg-slate-50 dark:bg-[#161923] border-slate-200 dark:border-white/10 text-slate-700 dark:text-zinc-300 hover:border-violet-400/50'
                        }`}
                      >
                        {uiLanguage === 'fa' ? m.labelFa : m.label}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div>
                <div className="text-[11px] font-medium text-slate-500 dark:text-zinc-400 mb-2">
                  {tx('Stabilization Style')}
                </div>
                <div className="flex flex-wrap gap-2">
                  {stabilizationMovements.map((m) => {
                    const active = cam.selectedMovements.includes(m.id);
                    return (
                      <button
                        key={m.id}
                        type="button"
                        aria-pressed={active}
                        title={tx(m.description)}
                        onClick={() => toggleMovement(m.id)}
                        className={`px-3 py-1.5 rounded-lg text-xs font-medium border transition-colors whitespace-nowrap shrink-0 ${
                          active
                            ? 'bg-violet-600 border-violet-500 text-white'
                            : 'bg-slate-50 dark:bg-[#161923] border-slate-200 dark:border-white/10 text-slate-700 dark:text-zinc-300 hover:border-violet-400/50'
                        }`}
                      >
                        {uiLanguage === 'fa' ? m.labelFa : m.label}
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* Composition & Descriptive Lens Feel */}
        <div className="pt-4 border-t border-slate-200 dark:border-white/10 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          <label className="block">
            <span className="text-xs font-medium text-slate-700 dark:text-zinc-300">{tx("Composition Framing")}</span>
            <select
              value={cam.framing}
              onChange={(e) => onUpdateCamera({ ...cam, framing: e.target.value as FramingComposition })}
              className="mt-1 w-full rounded-lg border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-black/30 px-3 py-2 text-xs text-slate-900 dark:text-zinc-100"
            >
              <option value="Rule of Thirds">{tx("Rule of Thirds")}</option>
              <option value="Centered">{tx("Centered")}</option>
              <option value="Symmetry">{tx("Symmetry")}</option>
              <option value="Dynamic Off-Center">{tx("Dynamic Off-Center")}</option>
            </select>
          </label>
          <label className="block">
            <span className="text-xs font-medium text-slate-700 dark:text-zinc-300">{tx("Headroom")}</span>
            <select
              value={cam.headroom}
              onChange={(e) => onUpdateCamera({ ...cam, headroom: e.target.value as HeadroomStyle })}
              className="mt-1 w-full rounded-lg border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-black/30 px-3 py-2 text-xs text-slate-900 dark:text-zinc-100"
            >
              <option value="Tight">{tx("Tight")}</option>
              <option value="Standard">{tx("Standard")}</option>
              <option value="Generous">{tx("Generous")}</option>
            </select>
          </label>
          <label className="block">
            <span className="text-xs font-medium text-slate-700 dark:text-zinc-300">{tx("Depth of Field")}</span>
            <select
              value={cam.depthOfField}
              onChange={(e) => onUpdateCamera({ ...cam, depthOfField: e.target.value as DepthOfFieldStyle })}
              className="mt-1 w-full rounded-lg border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-black/30 px-3 py-2 text-xs text-slate-900 dark:text-zinc-100"
            >
              <option value="Shallow">{tx("Shallow Focus")}</option>
              <option value="Balanced">{tx("Balanced")}</option>
              <option value="Deep Focus">{tx("Deep Focus")}</option>
            </select>
          </label>
          <label className="block">
            <span className="text-xs font-medium text-slate-700 dark:text-zinc-300">{tx("Descriptive Lens Feel")}</span>
            <select
              value={cam.lensFeel}
              onChange={(e) => onUpdateCamera({ ...cam, lensFeel: e.target.value as LensFeel })}
              className="mt-1 w-full rounded-lg border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-black/30 px-3 py-2 text-xs text-slate-900 dark:text-zinc-100"
            >
              <option value="Wide">{tx("Wide Feel")}</option>
              <option value="Normal">{tx("Normal Natural Feel")}</option>
              <option value="Portrait / Telephoto">{tx("Portrait / Telephoto Feel")}</option>
            </select>
          </label>
        </div>
      </section>

      {/* Section 2: Performance Direction & Lip Sync Studio */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <section className="rounded-xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#11131B] p-5 space-y-4">
          <div className="flex items-center justify-between gap-2 border-b border-slate-200 dark:border-white/10 pb-3">
            <h2 className="text-base font-semibold text-slate-900 dark:text-zinc-100">
              {tx("Performance Direction")}
            </h2>
            <div className="flex items-center gap-1 p-1 rounded-lg bg-slate-100 dark:bg-black/40 border border-slate-200 dark:border-white/10">
              {(['Auto', 'Custom', 'Off'] as const).map((m) => (
                <button
                  key={m}
                  type="button"
                  onClick={() => onUpdatePerformance({ ...perf, mode: m })}
                  className={`px-2.5 py-1 rounded-md text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                    perf.mode === m
                      ? 'bg-white dark:bg-violet-600 text-slate-900 dark:text-white'
                      : 'text-slate-600 dark:text-zinc-400'
                  }`}
                >
                  {m}
                </button>
              ))}
            </div>
          </div>

          {perf.mode === 'Off' ? (
            <p className="text-xs text-slate-500 dark:text-zinc-400 py-4">
              {tx("Performance choreography overrides are disabled. Prompts will keep artist movement neutral.")}
            </p>
          ) : (
            <div className="space-y-3">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <label className="block">
                  <span className="text-xs text-slate-600 dark:text-zinc-300">{tx("Hands, Fingers & Wrists")}</span>
                  <select
                    value={perf.handMotion}
                    onChange={(e) =>
                      onUpdatePerformance({ ...perf, mode: 'Custom', handMotion: e.target.value as PerformanceDirectionConfig['handMotion'] })
                    }
                    className="mt-1 w-full rounded-lg border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-black/30 px-2.5 py-1.5 text-xs text-slate-900 dark:text-zinc-100"
                  >
                    <option value="Auto">{tx("Auto")}</option>
                    <option value="Subtle">{tx("Subtle Natural Phrasing")}</option>
                    <option value="Expressive">{tx("Expressive Gesture")}</option>
                    <option value="Minimal">{tx("Minimal")}</option>
                  </select>
                </label>

                <label className="block">
                  <span className="text-xs text-slate-600 dark:text-zinc-300">{tx("Head & Gaze")}</span>
                  <select
                    value={perf.headAndGaze}
                    onChange={(e) =>
                      onUpdatePerformance({ ...perf, mode: 'Custom', headAndGaze: e.target.value as PerformanceDirectionConfig['headAndGaze'] })
                    }
                    className="mt-1 w-full rounded-lg border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-black/30 px-2.5 py-1.5 text-xs text-slate-900 dark:text-zinc-100"
                  >
                    <option value="Auto">{tx("Auto")}</option>
                    <option value="Direct Lens Contact">{tx("Direct Lens Contact")}</option>
                    <option value="Profile / Reflective">{tx("Profile / Reflective")}</option>
                    <option value="Dynamic Scanning">{tx("Dynamic Scanning")}</option>
                  </select>
                </label>

                <label className="block">
                  <span className="text-xs text-slate-600 dark:text-zinc-300">{tx("Facial Emotion Intensity")}</span>
                  <select
                    value={perf.facialIntensity}
                    onChange={(e) =>
                      onUpdatePerformance({ ...perf, mode: 'Custom', facialIntensity: e.target.value as PerformanceDirectionConfig['facialIntensity'] })
                    }
                    className="mt-1 w-full rounded-lg border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-black/30 px-2.5 py-1.5 text-xs text-slate-900 dark:text-zinc-100"
                  >
                    <option value="Auto">{tx("Auto")}</option>
                    <option value="Restrained">{tx("Restrained")}</option>
                    <option value="Emotional">{tx("Emotional")}</option>
                    <option value="Intense">{tx("Intense")}</option>
                  </select>
                </label>

                <label className="block">
                  <span className="text-xs text-slate-600 dark:text-zinc-300">{tx("Body Movement")}</span>
                  <select
                    value={perf.bodyMovement}
                    onChange={(e) =>
                      onUpdatePerformance({ ...perf, mode: 'Custom', bodyMovement: e.target.value as PerformanceDirectionConfig['bodyMovement'] })
                    }
                    className="mt-1 w-full rounded-lg border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-black/30 px-2.5 py-1.5 text-xs text-slate-900 dark:text-zinc-100"
                  >
                    <option value="Auto">{tx("Auto")}</option>
                    <option value="Rhythmic Groove">{tx("Rhythmic Groove")}</option>
                    <option value="High-Energy Stage">{tx("High-Energy Stage")}</option>
                    <option value="Still / Stoic">{tx("Still / Stoic")}</option>
                  </select>
                </label>
              </div>

              <div>
                <div className="flex items-center justify-between text-xs text-slate-600 dark:text-zinc-300">
                  <span>{tx("Performance Energy Level")}</span>
                  <span className="font-mono-tabular font-semibold text-violet-500">{perf.energyLevel} / 10</span>
                </div>
                <input
                  type="range"
                  min={1}
                  max={10}
                  value={perf.energyLevel}
                  onChange={(e) =>
                    onUpdatePerformance({ ...perf, mode: 'Custom', energyLevel: Number(e.target.value) })
                  }
                  className="mt-1.5 w-full accent-violet-600"
                />
              </div>

              <label className="flex items-center gap-2 text-xs text-slate-700 dark:text-zinc-300 cursor-pointer">
                <input
                  type="checkbox"
                  checked={perf.preventRoboticMotion}
                  onChange={(e) => onUpdatePerformance({ ...perf, preventRoboticMotion: e.target.checked })}
                  className="rounded border-slate-300 text-violet-600 focus:ring-violet-500"
                />
                {tx("Enforce anti-robotic, non-repetitive human micro-motion constraints")}
              </label>
            </div>
          )}
        </section>

        {/* Lip Sync Studio */}
        <section className="rounded-xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#11131B] p-5 space-y-4">
          <div className="flex items-center justify-between gap-2 border-b border-slate-200 dark:border-white/10 pb-3">
            <div className="flex items-center gap-2">
              <Mic className="h-4 w-4 text-violet-500" />
              <h2 className="text-base font-semibold text-slate-900 dark:text-zinc-100">{tx("Lip Sync Studio")}</h2>
            </div>
            <div className="flex items-center gap-1 p-1 rounded-lg bg-slate-100 dark:bg-black/40 border border-slate-200 dark:border-white/10">
              {(['High', 'Medium', 'Off'] as LipSyncPriority[]).map((lvl) => (
                <button
                  key={lvl}
                  type="button"
                  onClick={() => onUpdateSettings({ ...settings, lipSyncPriority: lvl })}
                  className={`px-3 py-1 rounded-md text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                    settings.lipSyncPriority === lvl
                      ? 'bg-white dark:bg-violet-600 text-slate-900 dark:text-white'
                      : 'text-slate-600 dark:text-zinc-400'
                  }`}
                >
                  {lvl}
                </button>
              ))}
            </div>
          </div>

          {settings.lipSyncPriority === 'High' && (
            <ul className="text-xs text-slate-600 dark:text-zinc-300 space-y-1.5 list-disc pl-4">
              <li>{tx("Directs tight lip, jaw, and breath alignment with original vocal syllables.")}</li>
              <li>{tx("Requires unobstructed mouth visibility in vocal performance shots.")}</li>
              <li>{tx("Enforces strict facial identity preservation across every lip-sync cut.")}</li>
              <li>{tx("Anchors to the Original Audio Reference without requesting synthetic vocal replacement.")}</li>
            </ul>
          )}

          {settings.lipSyncPriority === 'Medium' && (
            <p className="text-xs text-slate-600 dark:text-zinc-300">
              {tx("Balances natural singing cadence during vocal frames with environmental storytelling cutaways.")}
            </p>
          )}

          {settings.lipSyncPriority === 'Off' && (
            <p className="text-xs text-slate-600 dark:text-zinc-300">
              {tx("Lip-sync constraints omitted; suitable for instrumental bridges, silhouette shots, or narrative scenes.")}
            </p>
          )}

          <div className="rounded-lg border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-black/30 p-3 flex items-start gap-2.5 text-[11px] leading-relaxed text-slate-600 dark:text-zinc-400">
            <Info className="h-4 w-4 text-violet-500 shrink-0 mt-0.5" />
            <span>
              <strong>{tx("Model Capability Notice:")}</strong> {tx("Prompt instructions guide lip and jaw phrasing, but phoneme-perfect synchronization depends on the target video generator. For guaranteed alignment, attach a specialized Alignment Provider in the API Hub.")}
            </span>
          </div>
        </section>
      </div>

      {/* Section 3: Project Settings */}
      <section className="rounded-xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#11131B] p-5 space-y-5">
        <div className="flex items-center gap-2 border-b border-slate-200 dark:border-white/10 pb-3">
          <Sliders className="h-4 w-4 text-violet-500" />
          <h2 className="text-base font-semibold text-slate-900 dark:text-zinc-100">
            {tx("Project & Output Settings")}
          </h2>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          <label className="block">
            <span className="text-xs font-medium text-slate-700 dark:text-zinc-300">{tx("Video Duration")}</span>
            <select
              value={String(settings.durationPreset)}
              onChange={(e) => {
                const v = e.target.value;
                onUpdateSettings({
                  ...settings,
                  durationPreset: v === 'Custom' ? 'Custom' : (Number(v) as VideoDurationPreset),
                });
              }}
              className="mt-1 w-full rounded-lg border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-black/30 px-3 py-2 text-xs text-slate-900 dark:text-zinc-100"
            >
              {Array.from({ length: 30 }, (_, index) => index + 1).concat(45).map((seconds) => (
                <option key={seconds} value={seconds}>{seconds}s</option>
              ))}
              <option value="Custom">{tx("Custom (seconds)")}</option>
            </select>
          </label>

          {settings.durationPreset === 'Custom' && (
            <label className="block">
              <span className="text-xs font-medium text-slate-700 dark:text-zinc-300">{tx("Custom Duration (sec)")}</span>
              <input
                type="number"
                min={1}
                max={180}
                value={settings.customDurationSec}
                onChange={(e) => onUpdateSettings({ ...settings, customDurationSec: Number(e.target.value) || 15 })}
                className="mt-1 w-full rounded-lg border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-black/30 px-3 py-2 text-xs font-mono-tabular text-slate-900 dark:text-zinc-100"
              />
            </label>
          )}

          <label className="block">
            <span className="text-xs font-medium text-slate-700 dark:text-zinc-300">{tx("Aspect Ratio")}</span>
            <select
              value={settings.aspectRatio}
              onChange={(e) => onUpdateSettings({ ...settings, aspectRatio: e.target.value as AspectRatioOption })}
              className="mt-1 w-full rounded-lg border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-black/30 px-3 py-2 text-xs text-slate-900 dark:text-zinc-100"
            >
              <option value="16:9">16:9 (Widescreen)</option>
              <option value="9:16">9:16 (Vertical Reels/Shorts)</option>
              <option value="1:1">1:1 (Square)</option>
              <option value="4:5">4:5 (Social Portrait)</option>
              <option value="3:4">3:4</option>
              <option value="4:3">4:3</option>
              <option value="Custom">{tx("Custom")}</option>
            </select>
          </label>

          <label className="block">
            <span className="text-xs font-medium text-slate-700 dark:text-zinc-300">{tx("Visual Style")}</span>
            <select
              value={settings.visualStyle}
              onChange={(e) => onUpdateSettings({ ...settings, visualStyle: e.target.value as VisualStyleOption })}
              className="mt-1 w-full rounded-lg border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-black/30 px-3 py-2 text-xs text-slate-900 dark:text-zinc-100"
            >
              <option value="Cinematic">{tx("Cinematic")}</option>
              <option value="Music Video">{tx("Music Video")}</option>
              <option value="Performance">{tx("Performance")}</option>
              <option value="Documentary">{tx("Documentary")}</option>
              <option value="Cyberpunk">{tx("Cyberpunk")}</option>
              <option value="Vintage">{tx("Vintage")}</option>
              <option value="Dreamlike">{tx("Dreamlike")}</option>
              <option value="Minimal">{tx("Minimal")}</option>
              <option value="Custom">{tx("Custom")}</option>
            </select>
          </label>

          <label className="block">
            <span className="text-xs font-medium text-slate-700 dark:text-zinc-300">{tx("Lighting Mood")}</span>
            <select
              value={settings.lightingMood}
              onChange={(e) => onUpdateSettings({ ...settings, lightingMood: e.target.value as LightingMoodOption })}
              className="mt-1 w-full rounded-lg border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-black/30 px-3 py-2 text-xs text-slate-900 dark:text-zinc-100"
            >
              <option value="Natural">{tx("Natural")}</option>
              <option value="Low-Key">{tx("Low-Key")}</option>
              <option value="High-Key">{tx("High-Key")}</option>
              <option value="Neon">{tx("Neon")}</option>
              <option value="Backlit">{tx("Backlit")}</option>
              <option value="Practical Lights">{tx("Practical Lights")}</option>
              <option value="Custom">{tx("Custom")}</option>
            </select>
          </label>

          <label className="block">
            <span className="text-xs font-medium text-slate-700 dark:text-zinc-300">{tx("Detail Level")}</span>
            <select
              value={settings.detailLevel}
              onChange={(e) => onUpdateSettings({ ...settings, detailLevel: e.target.value as DetailLevelOption })}
              className="mt-1 w-full rounded-lg border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-black/30 px-3 py-2 text-xs text-slate-900 dark:text-zinc-100"
            >
              <option value="Standard">{tx("Standard")}</option>
              <option value="High">{tx("High")}</option>
              <option value="Very High">{tx("Very High")}</option>
            </select>
          </label>

          <div className="block">
<span className="text-xs font-medium text-slate-700 dark:text-zinc-300">{tx('Prompt Output Language')}</span>
<div className="mt-1 rounded-lg border border-slate-200 dark:border-white/10 bg-slate-100 dark:bg-black/40 px-3 py-2 text-xs font-semibold text-slate-700 dark:text-zinc-200">English</div>
<p className="mt-1 text-[11px] text-slate-500 dark:text-zinc-400">{tx('Prompt language is fixed to English. The interface language does not change generated prompts.')}</p>
</div>

          <label className="block">
            <span className="text-xs font-medium text-slate-700 dark:text-zinc-300">{tx("Target Video Model")}</span>
            <select
              value={settings.targetVideoModelId}
              onChange={(e) => {
                const nextModel = models.find((m) => m.modelId === e.target.value);
                onUpdateSettings({
                  ...settings,
                  targetVideoModelId: e.target.value,
                  maxPromptChars: nextModel ? nextModel.maxPromptChars : settings.maxPromptChars,
                });
              }}
              className="mt-1 w-full rounded-lg border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-black/30 px-3 py-2 text-xs text-slate-900 dark:text-zinc-100"
            >
              {models
                .filter((m) => m.enabled)
                .map((m) => (
                  <option key={m.id} value={m.modelId}>
                    {m.displayName}
                  </option>
                ))}
            </select>
          </label>

          <label className="block">
            <span className="text-xs font-medium text-slate-700 dark:text-zinc-300">{tx("Max Prompt Chars")}</span>
            <input
              type="number"
              min={300}
              max={12000}
              value={settings.maxPromptChars}
              onChange={(e) => onUpdateSettings({ ...settings, maxPromptChars: Number(e.target.value) || 2400 })}
              className="mt-1 w-full rounded-lg border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-black/30 px-3 py-2 text-xs font-mono-tabular text-slate-900 dark:text-zinc-100"
            />
          </label>
        </div>

        {/* Advanced Row */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4 pt-2">
          <label className="block">
            <span className="text-xs font-medium text-slate-700 dark:text-zinc-300">
              Seed {selectedModel?.supportsSeed ? '(Supported by target)' : '(Not used by Universal target)'}
            </span>
            <input
              type="number"
              disabled={!selectedModel?.supportsSeed}
              value={settings.seed ?? ''}
              placeholder={selectedModel?.supportsSeed ? 'Optional integer seed' : 'Disabled for target'}
              onChange={(e) =>
                onUpdateSettings({
                  ...settings,
                  seed: e.target.value === '' ? undefined : Number(e.target.value),
                })
              }
              className="mt-1 w-full rounded-lg border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-black/30 px-3 py-2 text-xs font-mono-tabular text-slate-900 dark:text-zinc-100 disabled:opacity-50"
            />
          </label>

          <label className="block">
            <span className="text-xs font-medium text-slate-700 dark:text-zinc-300">{tx("Extra Negative Constraints")}</span>
            <input
              type="text"
              value={settings.negativeConstraints}
              onChange={(e) => onUpdateSettings({ ...settings, negativeConstraints: e.target.value })}
              placeholder={tx("Comma-separated exclusions (e.g., lens flare, crowds)")}
              className="mt-1 w-full rounded-lg border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-black/30 px-3 py-2 text-xs text-slate-900 dark:text-zinc-100"
            />
          </label>

          <label className="block">
            <span className="text-xs font-medium text-slate-700 dark:text-zinc-300">{tx("Color Palette Mode")}</span>
            <div className="mt-1 flex items-center gap-2">
              <select
                value={settings.colorPaletteMode}
                onChange={(e) => onUpdateSettings({ ...settings, colorPaletteMode: e.target.value as 'Auto' | 'Custom' })}
                className="rounded-lg border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-black/30 px-2.5 py-2 text-xs text-slate-900 dark:text-zinc-100"
              >
                <option value="Auto">{tx("Auto")}</option>
                <option value="Custom">{tx("Custom Swatches")}</option>
              </select>
              {settings.colorPaletteMode === 'Custom' && (
                <div className="flex items-center gap-1.5">
                  {settings.colorPaletteHexes.map((hex, i) => (
                    <input
                      key={i}
                      type="color"
                      aria-label={`Palette color ${i + 1}`}
                      value={hex}
                      onChange={(e) => {
                        const next = [...settings.colorPaletteHexes];
                        next[i] = e.target.value;
                        onUpdateSettings({ ...settings, colorPaletteHexes: next });
                      }}
                      className="h-8 w-8 rounded border border-white/10 bg-transparent cursor-pointer"
                    />
                  ))}
                </div>
              )}
            </div>
          </label>
        </div>
      </section>
    </div>
  );
}
