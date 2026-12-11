import type { Asset, AssetCategory } from '../types/studio';
import { saveMediaBlob } from './indexeddb';

function readFileAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result ?? ''));
    reader.onerror = () => reject(new Error('خواندن فایل ناموفق بود.'));
    reader.readAsDataURL(file);
  });
}

function getMediaDuration(file: File, category: 'audio' | 'video'): Promise<number | undefined> {
  return new Promise((resolve) => {
    const media = document.createElement(category === 'audio' ? 'audio' : 'video');
    const url = URL.createObjectURL(file);
    let settled = false;
    const finish = (duration?: number) => {
      if (settled) return;
      settled = true;
      window.clearTimeout(timer);
      media.onloadedmetadata = null;
      media.onerror = null;
      media.removeAttribute('src');
      media.load();
      URL.revokeObjectURL(url);
      resolve(duration && Number.isFinite(duration) ? Math.round(duration * 10) / 10 : undefined);
    };
    const timer = window.setTimeout(() => finish(), 8000);
    media.preload = 'metadata';
    media.onloadedmetadata = () => finish(media.duration);
    media.onerror = () => finish();
    media.src = url;
  });
}

async function extractVideoFrames(file: File): Promise<{ durationSec?: number; frames: string[] }> {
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
      const durationSec = Number.isFinite(video.duration) && video.duration > 0
        ? Math.round(video.duration * 10) / 10
        : undefined;
      const points = durationSec && durationSec > 1
        ? [0.1, durationSec * 0.5, Math.max(0.2, durationSec - 0.5)]
        : [Math.max(0, Math.min((durationSec ?? 0) / 2, (durationSec ?? 0) - 0.05))];
      const sourceWidth = video.videoWidth || 16;
      const sourceHeight = video.videoHeight || 9;
      const scale = Math.min(320 / sourceWidth, 180 / sourceHeight);
      const canvas = document.createElement('canvas');
      canvas.width = Math.max(1, Math.round(sourceWidth * scale));
      canvas.height = Math.max(1, Math.round(sourceHeight * scale));
      const context = canvas.getContext('2d');
      const frames: string[] = [];

      for (const point of [...new Set(points)]) {
        if (finished) break;
        await new Promise<void>((seekDone) => {
          let settled = false;
          let seekTimer = 0;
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
                // Keep the upload usable; the Agent will report when no keyframes were extracted.
              }
            }
            seekDone();
          };
          const onSeeked = () => settle();
          seekTimer = window.setTimeout(settle, 3500);
          video.addEventListener('seeked', onSeeked, { once: true });
          try {
            const safeTime = Math.max(0, durationSec ? Math.min(point, durationSec - 0.04) : point);
            if (Math.abs(video.currentTime - safeTime) < 0.015 && video.readyState >= HTMLMediaElement.HAVE_CURRENT_DATA) settle();
            else video.currentTime = safeTime;
          } catch {
            settle();
          }
        });
      }
      finish({ durationSec, frames });
    };
    video.onerror = () => finish({ frames: [] });
  });
}

export async function createAgentUploadedAsset(
  category: AssetCategory,
  file: File,
  projectId: string,
): Promise<Asset> {
  if (category === 'character' || category === 'environment') {
    if (!['image/png', 'image/jpeg', 'image/webp'].includes(file.type)) {
      throw new Error('برای تصویر فقط PNG، JPG و WebP پشتیبانی می‌شود.');
    }
    if (file.size > 10 * 1024 * 1024) throw new Error('حجم هر تصویر رفرنس حداکثر ۱۰ مگابایت است.');
    const previewDataUrl = await readFileAsDataUrl(file);
    return {
      id: 'asset-agent-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 7),
      projectId, category, refTag: '@imageX', name: file.name, mimeType: file.type,
      sizeBytes: file.size, previewDataUrl,
      roleLabel: category === 'character' ? 'Character Reference' : 'Environment / Background Reference',
      characterGuidance: category === 'character'
        ? { face: '', hair: '', clothing: '', accessories: '', tattoosOrMarks: '', fixedIdentityTraits: '' }
        : undefined,
      environmentGuidance: category === 'environment'
        ? { spaceType: '', timeOfDay: '', weather: '', colorPalette: '', lighting: '', keyElements: '' }
        : undefined,
      processingStatus: 'ready',
    };
  }

  if (category === 'audio') {
    if (!['audio/mpeg', 'audio/mp3', 'audio/wav', 'audio/x-wav'].includes(file.type) && !/\.(mp3|wav)$/i.test(file.name)) {
      throw new Error('برای موسیقی فقط MP3 و WAV پشتیبانی می‌شود.');
    }
    if (file.size > 15 * 1024 * 1024) throw new Error('حجم فایل موسیقی حداکثر ۱۵ مگابایت است.');
    const blobKey = 'agent-audio-' + projectId + '-' + Date.now().toString(36);
    await saveMediaBlob(blobKey, file);
    return {
      id: 'asset-agent-' + Date.now().toString(36), projectId, category, refTag: '@a1',
      name: file.name, mimeType: file.type || (/\.wav$/i.test(file.name) ? 'audio/wav' : 'audio/mpeg'),
      sizeBytes: file.size, durationSec: await getMediaDuration(file, 'audio'),
      audioBlobKey: blobKey, roleLabel: 'Original Music Track', processingStatus: 'ready',
    };
  }

  if (category === 'video') {
    if (!file.type.startsWith('video/')) throw new Error('فایل انتخاب‌شده ویدیو نیست.');
    if (file.size > 40 * 1024 * 1024) throw new Error('حجم ویدیو حداکثر ۴۰ مگابایت است.');
    const blobKey = 'agent-video-' + projectId + '-' + Date.now().toString(36);
    await saveMediaBlob(blobKey, file);
    const { durationSec, frames } = await extractVideoFrames(file);
    return {
      id: 'asset-agent-' + Date.now().toString(36), projectId, category, refTag: '@video1',
      name: file.name, mimeType: file.type, sizeBytes: file.size, durationSec,
      audioBlobKey: blobKey, extractedFrames: frames, roleLabel: 'Visual Cinematography Reference',
      videoUsage: 'Cinematography Style',
      processingStatus: frames.length > 0 ? 'ready' : 'error',
      errorMessage: frames.length > 0 ? undefined : 'No usable keyframes could be extracted.',
    };
  }

  throw new Error('نوع فایل پشتیبانی نمی‌شود.');
}
