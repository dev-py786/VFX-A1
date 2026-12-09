import { useMemo, useState } from 'react';
import { Camera, Plus, Trash2 } from 'lucide-react';
import type { ProCameraConfig, ProCameraKeyframe } from '../../types/studio';
import { createDefaultProCameraConfig, normalizeProCameraConfig } from '../../lib/studio-logic';
import { useUiLanguage, translateUiText } from '../../lib/i18n';

interface ProCameraTimelineProps {
  value?: ProCameraConfig;
  onChange: (config: ProCameraConfig) => void;
}

function interpolateCameraAtFrame(config: ProCameraConfig, frame: number): Omit<ProCameraKeyframe, 'id' | 'frame' | 'interpolationToNext'> {
  const frames = [...config.keyframes].sort((a, b) => a.frame - b.frame);
  const before = [...frames].reverse().find((item) => item.frame <= frame) || frames[0];
  const after = frames.find((item) => item.frame >= frame) || frames[frames.length - 1];
  if (before.frame === after.frame) {
    return {
      azimuthDeg: before.azimuthDeg,
      elevationDeg: before.elevationDeg,
      distanceM: before.distanceM,
      focalLengthMm: before.focalLengthMm,
    };
  }

  let t = (frame - before.frame) / (after.frame - before.frame);
  if (before.interpolationToNext === 'hold') t = 0;
  if (before.interpolationToNext === 'ease-in-out') t = t * t * (3 - 2 * t);
  const lerp = (a: number, b: number) => a + (b - a) * t;
  const angleDelta = ((after.azimuthDeg - before.azimuthDeg + 540) % 360) - 180;
  return {
    azimuthDeg: before.azimuthDeg + angleDelta * t,
    elevationDeg: lerp(before.elevationDeg, after.elevationDeg),
    distanceM: lerp(before.distanceM, after.distanceM),
    focalLengthMm: lerp(before.focalLengthMm, after.focalLengthMm),
  };
}

function NumericControl(props: {
  label: string;
  value: number;
  min: number;
  max: number;
  step: number;
  suffix: string;
  disabled?: boolean;
  onChange: (value: number) => void;
}) {
  return (
    <label className="block min-w-0">
      <span className="mb-1 block text-[11px] font-medium text-slate-600 dark:text-zinc-300">{props.label}</span>
      <div className="flex items-center gap-2 rounded-lg border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-black/30 px-2.5">
        <input
          type="number"
          min={props.min}
          max={props.max}
          step={props.step}
          value={props.value}
          disabled={props.disabled}
          onChange={(event) => props.onChange(Number(event.target.value))}
          className="w-full min-w-0 bg-transparent py-2 text-xs font-mono-tabular text-slate-900 dark:text-zinc-100 outline-none disabled:opacity-50"
        />
        <span className="shrink-0 text-[10px] text-slate-400">{props.suffix}</span>
      </div>
    </label>
  );
}

export function ProCameraTimeline({ value, onChange }: ProCameraTimelineProps) {
  const language = useUiLanguage();
  const tx = (text: string) => translateUiText(language, text);
  const config = useMemo(
    () => normalizeProCameraConfig(value || createDefaultProCameraConfig()),
    [value],
  );
  const [playheadFrame, setPlayheadFrame] = useState(0);
  const maxFrame = Math.max(1, config.durationSec * config.fps - 1);
  const currentFrame = Math.min(maxFrame, Math.max(0, playheadFrame));
  const selectedKeyframe = config.keyframes.find((keyframe) => keyframe.frame === currentFrame) || null;
  const frameCount = config.durationSec * config.fps;
  const emit = (next: ProCameraConfig) => onChange(normalizeProCameraConfig(next));

  const updateKeyframe = (patch: Partial<ProCameraKeyframe>) => {
    if (!selectedKeyframe) return;
    emit({
      ...config,
      keyframes: config.keyframes.map((keyframe) =>
        keyframe.id === selectedKeyframe.id ? { ...keyframe, ...patch } : keyframe,
      ),
    });
  };

  const addKeyframe = () => {
    if (selectedKeyframe) return;
    const interpolated = interpolateCameraAtFrame(config, currentFrame);
    const keyframe: ProCameraKeyframe = {
      id: 'pro-camera-' + Date.now().toString(36),
      frame: currentFrame,
      ...interpolated,
      interpolationToNext: 'ease-in-out',
    };
    emit({ ...config, keyframes: [...config.keyframes, keyframe].sort((a, b) => a.frame - b.frame) });
  };

  const removeKeyframe = () => {
    if (!selectedKeyframe || config.keyframes.length <= 2) return;
    const remaining = config.keyframes.filter((keyframe) => keyframe.id !== selectedKeyframe.id);
    const nearest = remaining.reduce((best, item) =>
      Math.abs(item.frame - currentFrame) < Math.abs(best.frame - currentFrame) ? item : best,
    remaining[0]);
    setPlayheadFrame(nearest.frame);
    emit({ ...config, keyframes: remaining });
  };

  const changeDuration = (durationSec: number) => {
    const oldMax = config.durationSec * config.fps - 1;
    const newMax = durationSec * config.fps - 1;
    const lastId = config.keyframes[config.keyframes.length - 1].id;
    const keyframes = config.keyframes.map((keyframe) => ({
      ...keyframe,
      frame: keyframe.id === lastId && keyframe.frame === oldMax
        ? newMax
        : Math.min(newMax, keyframe.frame),
    }));
    setPlayheadFrame(Math.min(currentFrame, newMax));
    emit({ ...config, durationSec, keyframes });
  };

  const changeFps = (fps: 24 | 30 | 60) => {
    const keyframes = config.keyframes.map((keyframe) => ({
      ...keyframe,
      frame: Math.round((keyframe.frame / config.fps) * fps),
    }));
    setPlayheadFrame(Math.round((currentFrame / config.fps) * fps));
    emit({ ...config, fps, keyframes });
  };

  const frameLabel = (frame: number) => {
    const second = Math.floor(frame / config.fps);
    const frameInSecond = (frame % config.fps) + 1;
    return second + 's · ' + tx('Frame') + ' ' + frameInSecond;
  };

  return (
    <section className="overflow-hidden rounded-xl border border-violet-300/60 dark:border-violet-400/20 bg-white dark:bg-[#11131B]">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 dark:border-white/10 px-5 py-4">
        <div className="flex items-center gap-2.5">
          <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-violet-500/10 text-violet-500">
            <Camera className="h-4 w-4" />
          </div>
          <div>
            <h2 className="text-sm font-semibold text-slate-900 dark:text-zinc-100">{tx('Pro Camera Timeline')}</h2>
            <p className="mt-0.5 text-[11px] text-slate-500 dark:text-zinc-400">
              {tx('Animate the camera over a short clip with precise frame-based keyframes.')}
            </p>
          </div>
        </div>
        <label className="inline-flex cursor-pointer items-center gap-2 text-xs font-medium text-slate-700 dark:text-zinc-200">
          <input
            type="checkbox"
            checked={config.enabled}
            onChange={(event) => emit({ ...config, enabled: event.target.checked })}
            className="rounded border-slate-300 text-violet-600 focus:ring-violet-500"
          />
          {tx('Enable Pro Camera')}
        </label>
      </div>

      <div className="space-y-5 p-5">
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
          <label className="block">
            <span className="mb-1 block text-[11px] font-medium text-slate-600 dark:text-zinc-300">{tx('Clip duration')}</span>
            <select
              value={config.durationSec}
              onChange={(event) => changeDuration(Number(event.target.value))}
              className="w-full rounded-lg border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-black/30 px-3 py-2 text-xs text-slate-900 dark:text-zinc-100"
            >
              {Array.from({ length: 15 }, (_, index) => index + 1).map((seconds) => (
                <option key={seconds} value={seconds}>{seconds} {tx('seconds')}</option>
              ))}
            </select>
          </label>
          <label className="block">
            <span className="mb-1 block text-[11px] font-medium text-slate-600 dark:text-zinc-300">{tx('Frame rate')}</span>
            <select
              value={config.fps}
              onChange={(event) => changeFps(Number(event.target.value) as 24 | 30 | 60)}
              className="w-full rounded-lg border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-black/30 px-3 py-2 text-xs text-slate-900 dark:text-zinc-100"
            >
              <option value={24}>24 FPS</option>
              <option value={30}>30 FPS</option>
              <option value={60}>60 FPS</option>
            </select>
          </label>
          <div className="flex flex-col justify-end rounded-lg border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-black/20 px-3 py-2">
            <span className="text-[11px] text-slate-500 dark:text-zinc-400">{tx('Total frames')}</span>
            <span className="mt-0.5 font-mono-tabular text-sm font-semibold text-slate-900 dark:text-zinc-100">{frameCount}</span>
          </div>
        </div>

        <div className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-xs font-semibold text-slate-800 dark:text-zinc-200">{tx('Timeline playhead')}</span>
            <span className="rounded-md bg-violet-500/10 px-2.5 py-1 font-mono-tabular text-[11px] font-semibold text-violet-600 dark:text-violet-300">
              {frameLabel(currentFrame)} · { (currentFrame / config.fps).toFixed(3) }s
            </span>
          </div>
          <div className="relative h-12 rounded-lg border border-slate-200 dark:border-white/10 bg-slate-100 dark:bg-black/40 px-2">
            <div className="absolute inset-x-3 top-1/2 h-1 -translate-y-1/2 rounded-full bg-slate-300 dark:bg-slate-700" />
            {config.keyframes.map((keyframe) => {
              const position = (keyframe.frame / maxFrame) * 100;
              const active = keyframe.frame === currentFrame;
              return (
                <button
                  key={keyframe.id}
                  type="button"
                  title={tx('Camera keyframe') + ' · ' + frameLabel(keyframe.frame)}
                  aria-label={tx('Camera keyframe') + ' ' + (keyframe.frame + 1)}
                  onClick={() => setPlayheadFrame(keyframe.frame)}
                  className={'absolute top-1/2 z-20 h-4 w-4 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 shadow-sm transition-transform hover:scale-125 ' + (active
                    ? 'border-white bg-violet-600 ring-2 ring-violet-500/40'
                    : 'border-violet-400 bg-white dark:bg-violet-950')}
                  style={{ left: 'calc(8px + (100% - 16px) * ' + (position / 100) + ')' }}
                />
              );
            })}
            <input
              type="range"
              min={0}
              max={maxFrame}
              step={1}
              value={currentFrame}
              aria-label={tx('Timeline playhead')}
              onChange={(event) => setPlayheadFrame(Number(event.target.value))}
              className="absolute inset-x-2 top-1/2 z-10 w-[calc(100%-16px)] -translate-y-1/2 cursor-pointer accent-violet-500"
            />
          </div>
          <div className="flex flex-wrap items-center justify-between gap-2 text-[10px] text-slate-400">
            <span>0s · {tx('Frame')} 1</span>
            <span>{config.durationSec}s · {frameCount} {tx('frames')}</span>
          </div>
          <p className="text-[11px] leading-relaxed text-slate-500 dark:text-zinc-400">
            {tx('Select a keyframe marker or move the playhead, then add a keyframe to define the camera at that exact frame.')}
          </p>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={addKeyframe}
              disabled={Boolean(selectedKeyframe)}
              className="inline-flex items-center gap-1.5 rounded-lg bg-violet-600 px-3 py-2 text-xs font-medium text-white hover:bg-violet-700 disabled:cursor-not-allowed disabled:opacity-45"
            >
              <Plus className="h-3.5 w-3.5" />
              {tx('Add keyframe here')}
            </button>
            <button
              type="button"
              onClick={removeKeyframe}
              disabled={!selectedKeyframe || config.keyframes.length <= 2}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 dark:border-white/10 px-3 py-2 text-xs font-medium text-slate-700 dark:text-zinc-200 hover:bg-slate-100 dark:hover:bg-white/5 disabled:cursor-not-allowed disabled:opacity-40"
            >
              <Trash2 className="h-3.5 w-3.5" />
              {tx('Remove keyframe')}
            </button>
            <span className="self-center text-[10px] text-slate-400">
              {config.keyframes.length} {tx('Camera keyframe').toLowerCase()}s
            </span>
          </div>
        </div>

        {selectedKeyframe ? (
          <div className="space-y-4 rounded-xl border border-violet-500/25 bg-violet-500/[0.035] p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-xs font-semibold text-slate-900 dark:text-zinc-100">{tx('Camera settings at this frame')}</h3>
              <span className="font-mono-tabular text-[11px] text-violet-600 dark:text-violet-300">
                {frameLabel(selectedKeyframe.frame)}
              </span>
            </div>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
              <NumericControl
                label={tx('Azimuth')}
                value={selectedKeyframe.azimuthDeg}
                min={-180}
                max={180}
                step={1}
                suffix="°"
                onChange={(value) => updateKeyframe({ azimuthDeg: value })}
              />
              <NumericControl
                label={tx('Elevation')}
                value={selectedKeyframe.elevationDeg}
                min={-85}
                max={85}
                step={1}
                suffix="°"
                onChange={(value) => updateKeyframe({ elevationDeg: value })}
              />
              <NumericControl
                label={tx('Camera distance')}
                value={selectedKeyframe.distanceM}
                min={0.5}
                max={20}
                step={0.1}
                suffix="m"
                onChange={(value) => updateKeyframe({ distanceM: value })}
              />
              <NumericControl
                label={tx('Focal length')}
                value={selectedKeyframe.focalLengthMm}
                min={18}
                max={135}
                step={1}
                suffix="mm"
                onChange={(value) => updateKeyframe({ focalLengthMm: value })}
              />
            </div>
            <label className="block max-w-sm">
              <span className="mb-1 block text-[11px] font-medium text-slate-600 dark:text-zinc-300">{tx('Transition to next keyframe')}</span>
              <select
                value={selectedKeyframe.interpolationToNext}
                onChange={(event) => updateKeyframe({ interpolationToNext: event.target.value as ProCameraKeyframe['interpolationToNext'] })}
                className="w-full rounded-lg border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-black/30 px-3 py-2 text-xs text-slate-900 dark:text-zinc-100"
              >
                <option value="ease-in-out">{tx('Ease In / Out')}</option>
                <option value="linear">{tx('Linear')}</option>
                <option value="hold">{tx('Hold')}</option>
              </select>
            </label>
          </div>
        ) : (
          <div className="rounded-xl border border-dashed border-slate-300 dark:border-white/15 p-4 text-xs text-slate-500 dark:text-zinc-400">
            {tx('No keyframe at the current frame.')}
          </div>
        )}

        <div className="flex items-start gap-2 border-t border-slate-200 dark:border-white/10 pt-3 text-[11px] leading-relaxed text-slate-500 dark:text-zinc-400">
          <Camera className="mt-0.5 h-3.5 w-3.5 shrink-0 text-violet-500" />
          <span>{tx('At least two keyframes are required to describe a camera move.')}</span>
        </div>
      </div>
    </section>
  );
}
