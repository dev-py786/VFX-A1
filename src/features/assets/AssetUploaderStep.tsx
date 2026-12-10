import { useEffect, useRef, useState } from 'react';
import {
  Film,
  Image as ImageIcon,
  MapPin,
  Music,
  Pause,
  Play,
  Replace,
  Trash2,
  Upload,
  AlertCircle,
} from 'lucide-react';
import type { Asset, AssetCategory, Project, VideoReferenceUsage } from '../../types/studio';
import { formatReferenceMappingText, reassignAssetRefTags } from '../../lib/studio-logic';
import { deleteMediaBlob, getMediaBlob, saveMediaBlob } from '../../lib/indexeddb';

import { useUiLanguage, translateUiText } from '../../lib/i18n';

interface AssetUploaderStepProps {
  project: Project;
  onUpdateAssets: (assets: Asset[]) => void;
}

const MAX_AUDIO_MB = 15;
const MAX_IMAGE_MB = 10;
const MAX_VIDEO_MB = 40;

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function formatDuration(sec?: number): string {
  if (!sec || !Number.isFinite(sec)) return 'Duration unknown';
  const m = Math.floor(sec / 60);
  const s = Math.round(sec % 60);
  return `${m}:${String(s).padStart(2, '0')}`;
}

async function computeAudioMetadata(file: File): Promise<{ durationSec?: number; waveformPeaks: number[] }> {
  try {
    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return { waveformPeaks: [] };
    const ctx = new AudioCtx();
    const buffer = await file.arrayBuffer();
    const decoded = await ctx.decodeAudioData(buffer.slice(0));
    const channel = decoded.getChannelData(0);
    const bars = 40;
    const blockSize = Math.max(1, Math.floor(channel.length / bars));
    const peaks: number[] = [];
    for (let i = 0; i < bars; i++) {
      let max = 0;
      const start = i * blockSize;
      for (let j = 0; j < blockSize && start + j < channel.length; j++) {
        const val = Math.abs(channel[start + j]);
        if (val > max) max = val;
      }
      peaks.push(Math.max(0.08, Math.min(1, max)));
    }
    await ctx.close().catch(() => undefined);
    return { durationSec: Math.round(decoded.duration * 10) / 10, waveformPeaks: peaks };
  } catch {
    return { waveformPeaks: [] };
  }
}

function readFileAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result ?? ''));
    reader.onerror = () => reject(new Error('Failed to read image file.'));
    reader.readAsDataURL(file);
  });
}

async function extractVideoKeyframes(file: File): Promise<{ durationSec?: number; frames: string[] }> {
  return new Promise((resolve) => {
    const video = document.createElement('video');
    const url = URL.createObjectURL(file);
    let finished = false;
    let metadataTimer: number | undefined;

    const cleanup = () => {
      if (metadataTimer !== undefined) window.clearTimeout(metadataTimer);
      video.onloadedmetadata = null;
      video.onerror = null;
      video.removeAttribute('src');
      video.load();
      URL.revokeObjectURL(url);
    };

    const finish = (result: { durationSec?: number; frames: string[] }) => {
      if (finished) return;
      finished = true;
      cleanup();
      resolve(result);
    };

    video.preload = 'auto';
    video.muted = true;
    video.playsInline = true;
    video.src = url;
    metadataTimer = window.setTimeout(() => finish({ frames: [] }), 10_000);

    video.onloadedmetadata = async () => {
      const duration = Number.isFinite(video.duration) && video.duration > 0
        ? Math.round(video.duration * 10) / 10
        : undefined;
      const frames: string[] = [];
      const samplePoints = duration && duration > 1
        ? [0.1, duration * 0.5, Math.max(0.2, duration - 0.5)]
        : duration
          ? [Math.max(0, Math.min(duration / 2, duration - 0.05))]
          : [0];

      const canvas = document.createElement('canvas');
      const sourceWidth = video.videoWidth || 16;
      const sourceHeight = video.videoHeight || 9;
      const scale = Math.min(320 / sourceWidth, 180 / sourceHeight);
      canvas.width = Math.max(1, Math.round(sourceWidth * scale));
      canvas.height = Math.max(1, Math.round(sourceHeight * scale));
      const context = canvas.getContext('2d');

      for (const sampleTime of [...new Set(samplePoints)]) {
        if (finished) break;
        await new Promise<void>((seekDone) => {
          let settled = false;
          let seekTimer: number;
          const settle = () => {
            if (settled) return;
            settled = true;
            window.clearTimeout(seekTimer);
            video.removeEventListener('seeked', onSeeked);
            if (context && video.readyState >= HTMLMediaElement.HAVE_CURRENT_DATA) {
              try {
                context.drawImage(video, 0, 0, canvas.width, canvas.height);
                frames.push(canvas.toDataURL('image/jpeg', 0.8));
              } catch {
                // The upload UI reports when no usable keyframe could be extracted.
              }
            }
            seekDone();
          };
          const onSeeked = () => settle();
          seekTimer = window.setTimeout(settle, 3500);
          video.addEventListener('seeked', onSeeked, { once: true });
          try {
            const safeTime = Math.max(0, duration ? Math.min(sampleTime, duration - 0.04) : sampleTime);
            if (Math.abs(video.currentTime - safeTime) < 0.015 && video.readyState >= HTMLMediaElement.HAVE_CURRENT_DATA) {
              settle();
            } else {
              video.currentTime = safeTime;
            }
          } catch {
            settle();
          }
        });
      }

      finish({ durationSec: duration, frames });
    };

    video.onerror = () => finish({ frames: [] });
  });
}

function AudioPlayerRow({ asset, onReplace, onRemove }: { asset: Asset; onReplace: () => void; onRemove: () => void }) {
  const uiLanguage = useUiLanguage();
  const tx = (value: string) => translateUiText(uiLanguage, value);
  const [playing, setPlaying] = useState(false);
  const [audioUrl, setAudioUrl] = useState<string | null>(null);
  const audioRef = useRef<HTMLAudioElement | null>(null);

  useEffect(() => {
    let activeUrl: string | null = null;
    if (asset.audioBlobKey) {
      getMediaBlob(asset.audioBlobKey).then((blob) => {
        if (blob) {
          activeUrl = URL.createObjectURL(blob);
          setAudioUrl(activeUrl);
        }
      });
    }
    return () => {
      if (activeUrl) URL.revokeObjectURL(activeUrl);
    };
  }, [asset.audioBlobKey]);

  const togglePlay = () => {
    const el = audioRef.current;
    if (!el) return;
    if (el.paused) {
      el.play().then(() => setPlaying(true)).catch(() => setPlaying(false));
    } else {
      el.pause();
      setPlaying(false);
    }
  };

  const peaks = asset.waveformPeaks && asset.waveformPeaks.length > 0
    ? asset.waveformPeaks
    : [0.3, 0.5, 0.4, 0.7, 0.8, 0.5, 0.6, 0.9, 0.7, 0.4, 0.6, 0.8, 0.5, 0.3];

  return (
    <div className="rounded-lg border border-slate-200 dark:border-white/10 bg-white dark:bg-[#11131B] p-4 space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0">
          <div className="flex items-center gap-2 text-sm font-medium text-slate-900 dark:text-zinc-100">
            <span className="font-mono-tabular text-violet-600 dark:text-violet-400">{asset.refTag}</span>
            <span aria-hidden="true">·</span>
            <span className="truncate">{asset.name}</span>
          </div>
          <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-slate-500 dark:text-zinc-400 font-mono-tabular">
            <span>{formatBytes(asset.sizeBytes)}</span>
            <span aria-hidden="true">·</span>
            <span>{tx(formatDuration(asset.durationSec))}</span>
            <span aria-hidden="true">·</span>
            <span>{tx("Original Music Reference")}</span>
            {asset.isDemo && (
              <>
                <span aria-hidden="true">·</span>
                <span className="text-amber-500">{tx("Demo Synthetic Waveform")}</span>
              </>
            )}
          </div>
        </div>
        <div className="flex items-center gap-2">
          {audioUrl && (
            <>
              <audio
                ref={audioRef}
                src={audioUrl}
                onEnded={() => setPlaying(false)}
                className="hidden"
              />
              <button
                type="button"
                onClick={togglePlay}
                aria-label={playing ? `Pause ${asset.name}` : `Play ${asset.name}`}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-violet-600 text-white text-xs font-medium hover:bg-violet-700 transition-colors whitespace-nowrap shrink-0"
              >
                {playing ? <Pause className="h-3.5 w-3.5" /> : <Play className="h-3.5 w-3.5" />}
                {playing ? 'Pause' : 'Play'}
              </button>
            </>
          )}
          <button
            type="button"
            onClick={onReplace}
            aria-label={`Replace ${asset.name}`}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 dark:border-white/10 text-xs font-medium text-slate-700 dark:text-zinc-200 hover:bg-slate-100 dark:hover:bg-white/5 transition-colors whitespace-nowrap shrink-0"
          >
            <Replace className="h-3.5 w-3.5" />
            Replace
          </button>
          <button
            type="button"
            onClick={onRemove}
            aria-label={`Delete ${asset.name}`}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-red-500/20 text-xs font-medium text-red-500 hover:bg-red-500/10 transition-colors whitespace-nowrap shrink-0"
          >
            <Trash2 className="h-3.5 w-3.5" />
            Remove
          </button>
        </div>
      </div>

      {/* Waveform Visualizer */}
      <div className="flex items-end gap-1 h-12 px-2 py-2 rounded-md bg-slate-100 dark:bg-black/40 border border-slate-200/70 dark:border-white/5" aria-label={tx("Audio waveform visualizer")}>
        {peaks.map((p, idx) => (
          <div
            key={idx}
            className="flex-1 rounded-xs bg-violet-500/75 dark:bg-violet-400/70 transition-all"
            style={{ height: `${Math.max(12, Math.round(p * 100))}%` }}
          />
        ))}
      </div>
    </div>
  );
}

export function AssetUploaderStep({ project, onUpdateAssets }: AssetUploaderStepProps) {
  const uiLanguage = useUiLanguage();
  const tx = (value: string) => translateUiText(uiLanguage, value);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [busyMessage, setBusyMessage] = useState<string | null>(null);

  const audioInputRef = useRef<HTMLInputElement>(null);
  const charInputRef = useRef<HTMLInputElement>(null);
  const envInputRef = useRef<HTMLInputElement>(null);
  const videoInputRef = useRef<HTMLInputElement>(null);

  const handleAudioSelected = async (files: FileList | null) => {
    if (!files || files.length === 0) return;
    setUploadError(null);
    const file = files[0];
    const ext = file.name.split('.').pop()?.toLowerCase() ?? '';
    const validAudio = ['mp3', 'wav'].includes(ext) || ['audio/mpeg', 'audio/mp3', 'audio/wav', 'audio/x-wav'].includes(file.type);
    if (!validAudio) {
      setUploadError(`Unsupported audio format "${file.name}". Version 1 supports MP3 and WAV files.`);
      return;
    }
    if (file.size > MAX_AUDIO_MB * 1024 * 1024) {
      setUploadError(`Audio file exceeds ${MAX_AUDIO_MB} MB browser storage limit.`);
      return;
    }

    setBusyMessage('Analyzing audio duration & waveform...');
    try {
      const blobKey = `blob-${project.id}-audio-${Date.now()}`;
      await saveMediaBlob(blobKey, file);
      const { durationSec, waveformPeaks } = await computeAudioMetadata(file);

      // Remove previous audio assets & clean up blobs
      const oldAudios = project.assets.filter((a) => a.category === 'audio');
      for (const old of oldAudios) {
        if (old.audioBlobKey) await deleteMediaBlob(old.audioBlobKey);
      }

      const newAsset: Asset = {
        id: `asset-${Date.now().toString(36)}`,
        projectId: project.id,
        category: 'audio',
        refTag: '@a1',
        name: file.name,
        mimeType: ext === 'wav' ? 'audio/wav' : 'audio/mpeg',
        sizeBytes: file.size,
        durationSec,
        audioBlobKey: blobKey,
        waveformPeaks,
        roleLabel: 'Original Music Track',
        processingStatus: 'ready',
      };

      const remaining = project.assets.filter((a) => a.category !== 'audio');
      onUpdateAssets(reassignAssetRefTags([...remaining, newAsset]));
    } catch (err) {
      setUploadError(err instanceof Error ? err.message : 'Failed to store audio file.');
    } finally {
      setBusyMessage(null);
      if (audioInputRef.current) audioInputRef.current.value = '';
    }
  };

  const handleImageSelected = async (category: 'character' | 'environment', files: FileList | null) => {
    if (!files || files.length === 0) return;
    setUploadError(null);
    setBusyMessage(`Processing ${category} reference image(s)...`);

    try {
      const newAssets: Asset[] = [];
      for (const file of Array.from(files)) {
        if (!['image/png', 'image/jpeg', 'image/webp'].includes(file.type)) {
          setUploadError(`Skipped "${file.name}": only PNG, JPG, and WebP images are supported.`);
          continue;
        }
        if (file.size > MAX_IMAGE_MB * 1024 * 1024) {
          setUploadError(`Skipped "${file.name}": exceeds ${MAX_IMAGE_MB} MB limit.`);
          continue;
        }
        const dataUrl = await readFileAsDataUrl(file);
        newAssets.push({
          id: `asset-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
          projectId: project.id,
          category,
          refTag: '@imageX',
          name: file.name,
          mimeType: file.type,
          sizeBytes: file.size,
          previewDataUrl: dataUrl,
          roleLabel: category === 'character' ? 'Lead Performer Reference' : 'Scene Location Reference',
          shotFramingNote: category === 'character' ? 'Medium Close-Up' : undefined,
          characterGuidance:
            category === 'character'
              ? {
                  face: '',
                  hair: '',
                  clothing: '',
                  accessories: '',
                  tattoosOrMarks: '',
                  fixedIdentityTraits: '',
                }
              : undefined,
          environmentGuidance:
            category === 'environment'
              ? {
                  spaceType: '',
                  timeOfDay: '',
                  weather: '',
                  colorPalette: '',
                  lighting: '',
                  keyElements: '',
                }
              : undefined,
          processingStatus: 'ready',
        });
      }
      if (newAssets.length > 0) {
        onUpdateAssets(reassignAssetRefTags([...project.assets, ...newAssets]));
      }
    } catch (err) {
      setUploadError(err instanceof Error ? err.message : 'Failed to load image.');
    } finally {
      setBusyMessage(null);
      if (charInputRef.current) charInputRef.current.value = '';
      if (envInputRef.current) envInputRef.current.value = '';
    }
  };

  const handleVideoSelected = async (files: FileList | null) => {
    if (!files || files.length === 0) return;
    setUploadError(null);
    const file = files[0];
    if (!file.type.startsWith('video/')) {
      setUploadError(`"${file.name}" is not a valid video file.`);
      return;
    }
    if (file.size > MAX_VIDEO_MB * 1024 * 1024) {
      setUploadError(`Video reference exceeds ${MAX_VIDEO_MB} MB browser storage limit.`);
      return;
    }

    setBusyMessage('Extracting keyframe thumbnails from video reference...');
    try {
      const blobKey = `blob-${project.id}-video-${Date.now()}`;
      await saveMediaBlob(blobKey, file);
      const { durationSec, frames } = await extractVideoKeyframes(file);

      const newAsset: Asset = {
        id: `asset-${Date.now().toString(36)}`,
        projectId: project.id,
        category: 'video',
        refTag: '@video1',
        name: file.name,
        mimeType: file.type,
        sizeBytes: file.size,
        durationSec,
        audioBlobKey: blobKey,
        extractedFrames: frames,
        roleLabel: 'Visual Cinematography Reference',
        videoUsage: 'Cinematography Style',
        processingStatus: frames.length > 0 ? 'ready' : 'error',
        errorMessage: frames.length > 0 ? undefined : 'No usable keyframes could be extracted from this video. Try a shorter MP4 or WebM clip.',

      };
      onUpdateAssets(reassignAssetRefTags([...project.assets, newAsset]));
    } catch (err) {
      setUploadError(err instanceof Error ? err.message : 'Failed to process video file.');
    } finally {
      setBusyMessage(null);
      if (videoInputRef.current) videoInputRef.current.value = '';
    }
  };

  const removeAsset = async (asset: Asset) => {
    if (asset.audioBlobKey) {
      await deleteMediaBlob(asset.audioBlobKey);
    }
    const next = reassignAssetRefTags(project.assets.filter((a) => a.id !== asset.id));
    onUpdateAssets(next);
  };

  const updateAssetField = (assetId: string, updater: (a: Asset) => Asset) => {
    onUpdateAssets(project.assets.map((a) => (a.id === assetId ? updater(a) : a)));
  };

  const audioAssets = project.assets.filter((a) => a.category === 'audio');
  const charAssets = project.assets.filter((a) => a.category === 'character');
  const envAssets = project.assets.filter((a) => a.category === 'environment');
  const videoAssets = project.assets.filter((a) => a.category === 'video');
  const mappingText = formatReferenceMappingText(project.assets);

  const renderSectionHeader = (
    icon: React.ReactNode,
    title: string,
    subtitle: string,
    actionLabel: string,
    onAction: () => void,
  ) => (
    <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-slate-200 dark:border-white/10">
      <div className="flex items-center gap-2.5">
        <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-violet-500/10 text-violet-500 dark:text-violet-400">
          {icon}
        </div>
        <div>
          <h3 className="text-sm font-semibold text-slate-900 dark:text-zinc-100">{title}</h3>
          <p className="text-xs text-slate-500 dark:text-zinc-400">{subtitle}</p>
        </div>
      </div>
      <button
        type="button"
        onClick={onAction}
        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-violet-600 hover:bg-violet-700 text-white text-xs font-medium transition-colors whitespace-nowrap shrink-0"
      >
        <Upload className="h-3.5 w-3.5" />
        {actionLabel}
      </button>
    </div>
  );

  return (
    <div className="space-y-6">
      {uploadError && (
        <div
          role="alert"
          className="flex items-start gap-2.5 rounded-lg border border-red-500/30 bg-red-500/10 p-3 text-xs text-red-600 dark:text-red-300"
        >
          <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
          <span>{uploadError}</span>
        </div>
      )}

      {busyMessage && (
        <div className="rounded-lg border border-violet-500/30 bg-violet-500/10 p-3 text-xs text-violet-700 dark:text-violet-300">
          {busyMessage ? tx(busyMessage) : busyMessage}
        </div>
      )}

      {/* 1. Music / Audio */}
      <section className="rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50/70 dark:bg-[#11131B] p-5 space-y-4">
        <input
          ref={audioInputRef}
          type="file"
          accept=".mp3,.wav,audio/mpeg,audio/wav"
          onChange={(e) => handleAudioSelected(e.target.files)}
          className="hidden"
        />
        {renderSectionHeader(
          <Music className="h-4 w-4" />,
          '1. Music / Original Audio Track',
          'MP3 or WAV up to 15 MB. Preserved untouched as @a1 Original Music Reference.',
          audioAssets.length > 0 ? 'Replace Audio' : 'Upload MP3 / WAV',
          () => audioInputRef.current?.click(),
        )}

        {audioAssets.length === 0 ? (
          <div className="rounded-lg border border-dashed border-slate-300 dark:border-white/15 p-6 text-center text-xs text-slate-500 dark:text-zinc-400">
            {tx("No audio track uploaded yet. Upload your song master so shot timing and vocal lip-sync references stay anchored.")}
          </div>
        ) : (
          audioAssets.map((a) => (
            <AudioPlayerRow
              key={a.id}
              asset={a}
              onReplace={() => audioInputRef.current?.click()}
              onRemove={() => removeAsset(a)}
            />
          ))
        )}
      </section>

      {/* 2. Character References */}
      <section className="rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50/70 dark:bg-[#11131B] p-5 space-y-4">
        <input
          ref={charInputRef}
          type="file"
          accept="image/png,image/jpeg,image/webp"
          multiple
          onChange={(e) => handleImageSelected('character', e.target.files)}
          className="hidden"
        />
        {renderSectionHeader(
          <ImageIcon className="h-4 w-4" />,
          tx('2. Character Identity References'),
          tx('Upload multiple angles of the artist. Never guess facial features or tattoos absent from the photos.'),
          tx('Add Character Photos'),
          () => charInputRef.current?.click(),
        )}

        {charAssets.length === 0 ? (
          <div className="rounded-lg border border-dashed border-slate-300 dark:border-white/15 p-6 text-center text-xs text-slate-500 dark:text-zinc-400">
            {tx("No character images added yet. Upload front, profile, or wardrobe reference shots.")}
          </div>
        ) : (
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            {charAssets.map((asset) => (
              <div
                key={asset.id}
                className="rounded-lg border border-slate-200 dark:border-white/10 bg-white dark:bg-[#161923] p-4 flex flex-col sm:flex-row gap-4"
              >
                <div className="w-full sm:w-28 shrink-0 space-y-2">
                  <div className="h-36 rounded-md overflow-hidden border border-slate-200 dark:border-white/10 bg-slate-950">
                    {asset.previewDataUrl ? (
                      <img
                        src={asset.previewDataUrl}
                        alt={asset.roleLabel || asset.name}
                        referrerPolicy="no-referrer"
                        className="w-full h-full object-cover"
                      />
                    ) : (
                      <div className="w-full h-full flex items-center justify-center text-xs text-zinc-500">{tx("No preview")}</div>
                    )}
                  </div>
                  <div className="text-center">
                    <span className="inline-flex rounded-md border border-violet-500/30 bg-violet-500/10 px-2.5 py-1 text-[11px] font-mono-tabular font-semibold text-violet-700 dark:text-violet-300">{asset.refTag}</span>
                  </div>
                </div>

                <div className="flex-1 min-w-0 space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2 min-w-0">

                      <span className="text-xs text-slate-500 dark:text-zinc-400 truncate">
                        {asset.name} · {formatBytes(asset.sizeBytes)}
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={() => removeAsset(asset)}
                      aria-label={`Remove ${asset.name}`}
                      className="p-1.5 rounded-md text-red-500 hover:bg-red-500/10"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    <label className="block">
                      <span className="text-[11px] text-slate-500 dark:text-zinc-400">{tx("Role / Shot Angle")}</span>
                      <input
                        type="text"
                        value={asset.roleLabel}
                        onChange={(e) => updateAssetField(asset.id, (cur) => ({ ...cur, roleLabel: e.target.value }))}
                        placeholder={tx("e.g., Lead Singer Front CU")}
                        className="mt-0.5 w-full rounded-md border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-black/30 px-2.5 py-1.5 text-xs text-slate-900 dark:text-zinc-100"
                      />
                    </label>
                    <label className="block">
                      <span className="text-[11px] text-slate-500 dark:text-zinc-400">{tx("Clothing / Hair Note")}</span>
                      <input
                        type="text"
                        value={asset.characterGuidance?.clothing ?? ''}
                        onChange={(e) =>
                          updateAssetField(asset.id, (cur) => ({
                            ...cur,
                            characterGuidance: {
                              face: cur.characterGuidance?.face ?? '',
                              hair: cur.characterGuidance?.hair ?? '',
                              clothing: e.target.value,
                              accessories: cur.characterGuidance?.accessories ?? '',
                              tattoosOrMarks: cur.characterGuidance?.tattoosOrMarks ?? '',
                              fixedIdentityTraits: cur.characterGuidance?.fixedIdentityTraits ?? '',
                            },
                          }))
                        }
                        placeholder={tx("Visible wardrobe only")}
                        className="mt-0.5 w-full rounded-md border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-black/30 px-2.5 py-1.5 text-xs text-slate-900 dark:text-zinc-100"
                      />
                    </label>
                  </div>

                  <label className="block">
                    <span className="text-[11px] text-slate-500 dark:text-zinc-400">{tx("Fixed Identity Traits / Visible Marks")}</span>
                    <input
                      type="text"
                      value={asset.characterGuidance?.fixedIdentityTraits ?? ''}
                      onChange={(e) =>
                        updateAssetField(asset.id, (cur) => ({
                          ...cur,
                          characterGuidance: {
                            face: cur.characterGuidance?.face ?? '',
                            hair: cur.characterGuidance?.hair ?? '',
                            clothing: cur.characterGuidance?.clothing ?? '',
                            accessories: cur.characterGuidance?.accessories ?? '',
                            tattoosOrMarks: cur.characterGuidance?.tattoosOrMarks ?? '',
                            fixedIdentityTraits: e.target.value,
                          },
                        }))
                      }
                      placeholder={tx("Only traits directly visible in photo")}
                      className="mt-0.5 w-full rounded-md border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-black/30 px-2.5 py-1.5 text-xs text-slate-900 dark:text-zinc-100"
                    />
                  </label>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* 3. Location / Environment References */}
      <section className="rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50/70 dark:bg-[#11131B] p-5 space-y-4">
        <input
          ref={envInputRef}
          type="file"
          accept="image/png,image/jpeg,image/webp"
          multiple
          onChange={(e) => handleImageSelected('environment', e.target.files)}
          className="hidden"
        />
        {renderSectionHeader(
          <MapPin className="h-4 w-4" />,
          tx('3. Location / Environment References'),
          tx('Define set space, time of day, weather, color palette, and key practical lighting.'),
          tx('Add Location Photos'),
          () => envInputRef.current?.click(),
        )}

        {envAssets.length === 0 ? (
          <div className="rounded-lg border border-dashed border-slate-300 dark:border-white/15 p-6 text-center text-xs text-slate-500 dark:text-zinc-400">
            {tx("No environment references added yet. Upload stage, street, studio, or landscape photos.")}
          </div>
        ) : (
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            {envAssets.map((asset) => (
              <div
                key={asset.id}
                className="rounded-lg border border-slate-200 dark:border-white/10 bg-white dark:bg-[#161923] p-4 flex flex-col sm:flex-row gap-4"
              >
                <div className="w-full sm:w-32 shrink-0 space-y-2">
                  <div className="h-28 rounded-md overflow-hidden border border-slate-200 dark:border-white/10 bg-slate-950">
                    {asset.previewDataUrl ? (
                      <img
                        src={asset.previewDataUrl}
                        alt={asset.roleLabel || asset.name}
                        referrerPolicy="no-referrer"
                        className="w-full h-full object-cover"
                      />
                    ) : (
                      <div className="w-full h-full flex items-center justify-center text-xs text-zinc-500">{tx("No preview")}</div>
                    )}
                  </div>
                  <div className="text-center">
                    <span className="inline-flex rounded-md border border-violet-500/30 bg-violet-500/10 px-2.5 py-1 text-[11px] font-mono-tabular font-semibold text-violet-700 dark:text-violet-300">{asset.refTag}</span>
                  </div>
                </div>

                <div className="flex-1 min-w-0 space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2 min-w-0">

                      <span className="text-xs text-slate-500 dark:text-zinc-400 truncate">
                        {asset.name} · {formatBytes(asset.sizeBytes)}
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={() => removeAsset(asset)}
                      aria-label={`Remove ${asset.name}`}
                      className="p-1.5 rounded-md text-red-500 hover:bg-red-500/10"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    <label className="block">
                      <span className="text-[11px] text-slate-500 dark:text-zinc-400">{tx("Location Role")}</span>
                      <input
                        type="text"
                        value={asset.roleLabel}
                        onChange={(e) => updateAssetField(asset.id, (cur) => ({ ...cur, roleLabel: e.target.value }))}
                        className="mt-0.5 w-full rounded-md border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-black/30 px-2.5 py-1.5 text-xs text-slate-900 dark:text-zinc-100"
                      />
                    </label>
                    <label className="block">
                      <span className="text-[11px] text-slate-500 dark:text-zinc-400">{tx("Time / Weather / Lighting")}</span>
                      <input
                        type="text"
                        value={asset.environmentGuidance?.lighting ?? ''}
                        onChange={(e) =>
                          updateAssetField(asset.id, (cur) => ({
                            ...cur,
                            environmentGuidance: {
                              spaceType: cur.environmentGuidance?.spaceType ?? '',
                              timeOfDay: cur.environmentGuidance?.timeOfDay ?? '',
                              weather: cur.environmentGuidance?.weather ?? '',
                              colorPalette: cur.environmentGuidance?.colorPalette ?? '',
                              lighting: e.target.value,
                              keyElements: cur.environmentGuidance?.keyElements ?? '',
                            },
                          }))
                        }
                        placeholder={tx("e.g., Midnight neon rain")}
                        className="mt-0.5 w-full rounded-md border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-black/30 px-2.5 py-1.5 text-xs text-slate-900 dark:text-zinc-100"
                      />
                    </label>
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* 4. Video References (Optional) */}
      <section className="rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50/70 dark:bg-[#11131B] p-5 space-y-4">
        <input
          ref={videoInputRef}
          type="file"
          accept="video/mp4,video/webm,video/quicktime"
          onChange={(e) => handleVideoSelected(e.target.files)}
          className="hidden"
        />
        {renderSectionHeader(
          <Film className="h-4 w-4" />,
          tx('4. Video References (Optional)'),
          tx('Used purely for cinematography, edit rhythm, or camera motion. Keyframes are extracted for analysis.'),
          tx('Add Reference Video'),
          () => videoInputRef.current?.click(),
        )}

        {videoAssets.length === 0 ? (
          <div className="rounded-lg border border-dashed border-slate-300 dark:border-white/15 p-5 text-center text-xs text-slate-500 dark:text-zinc-400">
            {tx("Optional: attach a short cinematography or pacing clip. Never replaces your @a1 master track.")}
          </div>
        ) : (
          <div className="space-y-3">
            {videoAssets.map((asset) => (
              <div
                key={asset.id}
                className="rounded-lg border border-slate-200 dark:border-white/10 bg-white dark:bg-[#161923] p-4 space-y-3"
              >
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <div className="text-sm font-medium text-slate-900 dark:text-zinc-100">
                      <span className="font-mono-tabular text-violet-600 dark:text-violet-400 mr-2">{asset.refTag}</span>
                      {asset.name}
                    </div>
                    <div className="text-xs text-slate-500 dark:text-zinc-400 font-mono-tabular">
                      {formatBytes(asset.sizeBytes)} · {formatDuration(asset.durationSec)} · Extracted {asset.extractedFrames?.length ?? 0} keyframe(s) for AI analysis
                      {asset.errorMessage && <p className="mt-1 text-[11px] text-amber-600 dark:text-amber-300">{tx(asset.errorMessage)}</p>}
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    <select
                      aria-label={`Usage for ${asset.refTag}`}
                      value={asset.videoUsage ?? 'Cinematography Style'}
                      onChange={(e) =>
                        updateAssetField(asset.id, (cur) => ({
                          ...cur,
                          videoUsage: e.target.value as VideoReferenceUsage,
                        }))
                      }
                      className="rounded-md border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-black/30 px-2.5 py-1.5 text-xs text-slate-900 dark:text-zinc-100"
                    >
                      <option value="Cinematography Style">{tx("Cinematography Style")}</option>
                      <option value="Edit Rhythm">{tx("Edit Rhythm")}</option>
                      <option value="Camera Movement">{tx("Camera Movement")}</option>
                      <option value="Visual Mood">{tx("Visual Mood")}</option>
                    </select>
                    <button
                      type="button"
                      onClick={() => removeAsset(asset)}
                      aria-label={`Remove ${asset.name}`}
                      className="p-1.5 rounded-md text-red-500 hover:bg-red-500/10"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
                {asset.extractedFrames && asset.extractedFrames.length > 0 && (
                  <div className="grid grid-cols-3 gap-2">
                    {asset.extractedFrames.map((frame, i) => (
                      <img
                        key={i}
                        src={frame}
                        alt={`${asset.refTag} keyframe ${i + 1}`}
                        referrerPolicy="no-referrer"
                        className="h-20 w-full object-cover rounded-md border border-white/10"
                      />
                    ))}
                  </div>
                )}
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Live Reference Mapping Output */}
      <section className="rounded-xl border border-violet-500/30 bg-violet-500/5 p-5 space-y-2">
        <div className="flex items-center justify-between gap-2">
          <h3 className="text-sm font-semibold text-slate-900 dark:text-zinc-100">
            {tx("Live Reference Mapping (Injected Before Prompt)")}
          </h3>
          <span className="text-xs text-violet-600 dark:text-violet-300 font-mono-tabular">
            {project.assets.length} bound asset(s)
          </span>
        </div>
        <pre className="whitespace-pre-wrap text-xs leading-relaxed font-mono-tabular text-slate-700 dark:text-zinc-300 bg-white/70 dark:bg-black/30 rounded-lg p-3 border border-slate-200 dark:border-white/10">
          {mappingText}
        </pre>
      </section>
    </div>
  );
}
