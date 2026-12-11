import { CINEMATIC_LOOK_CATALOG } from '../lib/cinematic-look-catalog';
import type {
  AnalysisResult,
  ApiConnectionMetadata,
  ApiRequestLog,
  Asset,
  Project,
  PromptDetailMode,
  PromptVariation,
  Shot,
} from '../types/studio';
import {
  formatReferenceMappingText,
  formatShotReferenceAssignments,
  getDefaultShotReferenceTags,
  getTargetDurationSec,
  normalizeShotsTimeline,
} from '../lib/studio-logic';
import { getMediaBlob } from '../lib/indexeddb';

export interface ServerHealthStatus {
  ok: boolean;
  geminiConfigured: boolean;
  providerAvailability?: { gemini: boolean; openai: boolean; anthropic: boolean };
  timestamp: string;
}

export async function fetchServerHealth(signal?: AbortSignal): Promise<ServerHealthStatus> {
  const res = await fetch('/api/health', { signal });
  if (!res.ok) {
    throw new Error('Could not reach studio backend health endpoint.');
  }
  return (await res.json()) as ServerHealthStatus;
}

export async function fetchHubStatus(
  envVarNames: string[],
  signal?: AbortSignal,
): Promise<{ secretAvailability: Record<string, boolean>; logs: ApiRequestLog[] }> {
  const qs = encodeURIComponent(envVarNames.filter(Boolean).join(','));
  const res = await fetch(`/api/hub/status?envVars=${qs}`, { signal });
  if (!res.ok) {
    throw new Error('Failed to load API Hub status.');
  }
  return (await res.json()) as { secretAvailability: Record<string, boolean>; logs: ApiRequestLog[] };
}

export async function testHubConnection(
  conn: ApiConnectionMetadata,
  signal?: AbortSignal,
): Promise<{
  ok: boolean;
  status?: number;
  latencyMs?: number;
  secretConfigured?: boolean;
  eventId?: string;
  message: string;
}> {
  const res = await fetch('/api/hub/test-connection', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    signal,
    body: JSON.stringify({
      connectionName: conn.name,
      providerKey: conn.providerKey,
      modelName: conn.modelName,
      baseUrl: conn.baseUrl,
      protocol: conn.protocol,
      secretEnvVarName: conn.secretEnvVarName,
      timeoutMs: conn.timeoutMs,
    }),
  });
  const data = (await res.json()) as {
    ok: boolean;
    status?: number;
    latencyMs?: number;
    secretConfigured?: boolean;
    eventId?: string;
    message?: string;
  };
  return {
    ok: Boolean(data.ok),
    status: data.status,
    latencyMs: data.latencyMs,
    secretConfigured: data.secretConfigured,
    eventId: data.eventId,
    message: data.message ?? (res.ok ? 'Connection check completed.' : 'Connection check failed.'),
  };
}

function blobToBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const result = String(reader.result ?? '');
      const idx = result.indexOf(',');
      resolve(idx >= 0 ? result.slice(idx + 1) : result);
    };
    reader.onerror = () => reject(new Error('Failed to read media file bytes.'));
    reader.readAsDataURL(blob);
  });
}

function dataUrlToBase64(dataUrl: string): { mimeType: string; base64: string } | null {
  const match = /^data:([^;]+);base64,(.+)$/.exec(dataUrl);
  if (!match) return null;
  return { mimeType: match[1], base64: match[2] };
}

async function assetToMediaPart(asset: Asset) {

  let base64Data: string | undefined;
  let framesData: string[] | undefined;
  let mimeType = asset.mimeType;

  if (asset.previewDataUrl) {
    const parsed = dataUrlToBase64(asset.previewDataUrl);
    if (parsed && ['image/png', 'image/jpeg', 'image/webp'].includes(parsed.mimeType)) {
      mimeType = parsed.mimeType;
      base64Data = parsed.base64;
    }
  } else if (asset.extractedFrames && asset.extractedFrames.length > 0) {
    framesData = asset.extractedFrames
      .slice(0, 6)
      .map(dataUrlToBase64)
      .filter((item): item is { mimeType: string; base64: string } => Boolean(item && item.mimeType === 'image/jpeg'))
      .map((item) => item.base64);
    mimeType = 'video/mp4';
  } else if (asset.category === 'audio' && asset.audioBlobKey && asset.sizeBytes <= 15 * 1024 * 1024) {
    const blob = await getMediaBlob(asset.audioBlobKey);
    if (blob) {
      base64Data = await blobToBase64(blob);
    }
  }

  const guidanceParts = [
    asset.description,
    asset.shotFramingNote && `Framing: ${asset.shotFramingNote}`,
    asset.videoUsage && `Video Usage: ${asset.videoUsage}`,
    asset.characterGuidance &&
      `Character Guidance: face=${asset.characterGuidance.face}, hair=${asset.characterGuidance.hair}, clothes=${asset.characterGuidance.clothing}, accessories=${asset.characterGuidance.accessories}, marks=${asset.characterGuidance.tattoosOrMarks}, fixed=${asset.characterGuidance.fixedIdentityTraits}`,
    asset.environmentGuidance &&
      `Environment Guidance: space=${asset.environmentGuidance.spaceType}, time=${asset.environmentGuidance.timeOfDay}, weather=${asset.environmentGuidance.weather}, palette=${asset.environmentGuidance.colorPalette}, lighting=${asset.environmentGuidance.lighting}, elements=${asset.environmentGuidance.keyElements}`,
  ].filter(Boolean);

  return {
    refTag: asset.refTag,
    category: asset.category,
    name: asset.name,
    roleLabel: asset.roleLabel,
    mimeType,
    base64Data,
    framesData,
    guidanceText: guidanceParts.join(' | ').slice(0, 950),
  };
}


async function compressReferenceImageForAi(dataUrl: string): Promise<{ mimeType: string; base64: string } | null> {
  const original = dataUrlToBase64(dataUrl);
  if (!original) return null;
  try {
    const response = await fetch(dataUrl);
    const bitmap = await createImageBitmap(await response.blob());
    try {
      const maxSide = 1440;
      const scale = Math.min(1, maxSide / Math.max(bitmap.width, bitmap.height));
      const canvas = document.createElement('canvas');
      canvas.width = Math.max(1, Math.round(bitmap.width * scale));
      canvas.height = Math.max(1, Math.round(bitmap.height * scale));
      const context = canvas.getContext('2d');
      if (!context) return original;
      context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
      let optimized = canvas.toDataURL('image/webp', 0.82);
      if (!optimized.startsWith('data:image/webp;')) {
        optimized = canvas.toDataURL('image/jpeg', 0.84);
      }
      return dataUrlToBase64(optimized) ?? original;
    } finally {
      bitmap.close();
    }
  } catch {
    // Preserve availability on browsers that cannot decode/encode a particular image format.
    return original;
  }
}

async function assetToPromptMediaPart(asset: Asset) {
  const part = await assetToMediaPart(asset);
  if ((asset.category === 'character' || asset.category === 'environment') && asset.previewDataUrl) {
    const optimized = await compressReferenceImageForAi(asset.previewDataUrl);
    if (optimized) {
      return { ...part, mimeType: optimized.mimeType, base64Data: optimized.base64 };
    }
  }
  return part;
}


export async function analyzeProjectWithServer(
  project: Project,
  providerKey: 'gemini' | 'openai' | 'anthropic',
  modelName?: string,
  signal?: AbortSignal,
): Promise<{ modelUsed: string; analysis: AnalysisResult }> {
  const parts = await Promise.all(project.assets.map(assetToMediaPart));
  const requestBody = JSON.stringify({
    projectName: project.name,
    musicGenreStyle: project.musicGenreStyle,
    outputLanguage:
      project.settings.outputLanguage === 'Custom'
        ? project.settings.customOutputLanguage || 'English'
        : project.settings.outputLanguage,
    modelName,
    providerKey,
    assets: parts,
  });
  if (new Blob([requestBody]).size > 38 * 1024 * 1024) {
    throw new Error('Selected media exceeds the 38 MB total analysis request limit. Remove or reduce some assets, then retry.');
  }

  const res = await fetch('/api/ai/analyze', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    signal,
    body: requestBody,
  });

  const data = (await res.json()) as {
    ok: boolean;
    modelUsed?: string;
    message?: string;
    analysis?: {
      warnings: string[];
      characterFindings: AnalysisResult['characterFindings'];
      environmentFindings: AnalysisResult['environmentFindings'];
      audioFindings: AnalysisResult['audioFindings'];
      videoFindings: AnalysisResult['videoFindings'];
    };
  };

  if (!res.ok || !data.ok || !data.analysis) {
    throw new Error(data.message || 'AI analysis failed.');
  }

  return {
    modelUsed: data.modelUsed ?? 'gemini-4-hydrogen',
    analysis: {
      status: 'succeeded',
      analyzedAt: new Date().toISOString(),
      providerUsed: providerKey.toUpperCase() + ' Server-Side Adapter',
      modelUsed: data.modelUsed ?? modelName ?? providerKey,
      warnings: data.analysis.warnings,
      characterFindings: data.analysis.characterFindings,
      environmentFindings: data.analysis.environmentFindings,
      audioFindings: data.analysis.audioFindings,
      videoFindings: data.analysis.videoFindings,
    },
  };
}

export async function generatePromptsWithServer(
  project: Project,
  detailMode: PromptDetailMode,
  providerKey: 'gemini' | 'openai' | 'anthropic',
  modelName?: string,
  signal?: AbortSignal,
): Promise<{
  modelUsed: string;
  finalPrompt: string;
  negativePrompt: string;
  shots: Shot[];
  variations: PromptVariation[];
}> {
  const targetDurationSec = getTargetDurationSec(project.settings);
  const referenceMappingText = formatReferenceMappingText(project.assets);
  // The model must inspect the same uploaded visual references whose tags it assigns to shots.
  // Keep the original local assets intact and send only compact temporary image copies.
  const orderedVisualAssets = [
    ...project.assets.filter((asset) => asset.category === 'character'),
    ...project.assets.filter((asset) => asset.category === 'environment'),
    ...project.assets.filter((asset) => asset.category === 'video'),
  ].slice(0, 16);
  const referenceMedia = [];
  // Process one image at a time to keep peak browser memory low for large reference sets.
  for (const asset of orderedVisualAssets) {
    referenceMedia.push(await assetToPromptMediaPart(asset));
  }
  // Generated prompt text always stays English, independent of interface language.
  const outputLanguage = 'English';

  const projectSummary = {
    name: project.name,
    description: project.description,
    musicGenreStyle: project.musicGenreStyle,
    referenceCatalog: project.assets.map((asset) => ({
      refTag: asset.refTag,
      category: asset.category,
      fileName: asset.name,
      role: asset.roleLabel,
      description: asset.description ?? '',
      characterGuidance: asset.characterGuidance ?? null,
      environmentGuidance: asset.environmentGuidance ?? null,
      videoUsage: asset.videoUsage ?? null,
    })),
    settings: { ...project.settings, outputLanguage: 'English', customOutputLanguage: '' },
    cameraDirection: project.cameraDirection,
    cameraScene: project.cameraScene
      ? { shots: project.cameraScene.shots, activeShotId: project.cameraScene.activeShotId }
      : null,
    proCamera: project.proCamera ?? null,
    cinematicLook: {
      version: 1,
      selectedItemIds: CINEMATIC_LOOK_CATALOG.filter((item) => (project.cinematicLook?.selectedItemIds ?? []).includes(item.id)).map((item) => item.id),
      selectedItems: CINEMATIC_LOOK_CATALOG
        .filter((item) => (project.cinematicLook?.selectedItemIds ?? []).includes(item.id))
        .map(({ id, category, name, descriptionEn, useCaseEn }) => ({ id, category, name, description: descriptionEn, useCase: useCaseEn })),
      applicationRules: [
        'Apply selected techniques only to contextually suitable shots; do not force all selections into every frame.',
        'Treat selected lenses as alternatives across shots, never as simultaneous lenses.',
        'Respect explicit shot-level camera settings and Pro Camera Timeline keyframes over general lens preferences.',
        'Do not silently substitute unselected techniques; maintain project-wide visual continuity.'
      ]
    },
    performanceDirection: project.performanceDirection,
    analysisSummary: {
      character: project.analysis.characterFindings.map((f) => `${f.label}: ${f.value}`),
      environment: project.analysis.environmentFindings.map((f) => `${f.label}: ${f.value}`),
      audio: project.analysis.audioFindings.map((f) => `${f.label}: ${f.value}`),
      video: project.analysis.videoFindings.map((f) => `${f.label}: ${f.value}`),
    },
    existingShots: project.shots,
  };

  const res = await fetch('/api/ai/generate-prompts', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    signal,
    body: JSON.stringify({
      projectSummaryJson: JSON.stringify(projectSummary).slice(0, 28000),
      referenceMappingText,
      referenceMedia,
      sceneReferenceImageDataUrl: project.cameraScene?.previewImageDataUrl,
      targetDurationSec,
      outputLanguage,
      detailMode,
      providerKey,
      modelName,
    }),
  });

  const data = (await res.json()) as {
    ok: boolean;
    modelUsed?: string;
    message?: string;
    bundle?: {
      finalPrompt: string;
      negativePrompt: string;
      shots: Shot[];
      variations: PromptVariation[];
    };
  };

  if (!res.ok || !data.ok || !data.bundle) {
    throw new Error(data.message || 'Prompt generation failed.');
  }

  const allowedVisualTags = new Set(project.assets.filter((asset) => asset.category !== 'audio').map((asset) => asset.refTag));
  const shots = normalizeShotsTimeline(data.bundle.shots, targetDurationSec).map((shot) => {
    const requestedTags = Array.isArray(shot.referenceTags)
      ? [...new Set(shot.referenceTags.filter((tag) => allowedVisualTags.has(tag)))]
      : [];
    return {
      ...shot,
      referenceTags: requestedTags.length > 0
        ? requestedTags
        : getDefaultShotReferenceTags(project.assets),
    };
  });
  const referenceBindings = formatShotReferenceAssignments(shots, project.assets);
  const appendReferenceBindings = (value: string) =>
    value.includes('SHOT-LEVEL REFERENCE BINDINGS:')
      ? value
      : value.trim() + '\n\n' + referenceBindings;

  return {
    modelUsed: data.modelUsed ?? 'gemini-4-hydrogen',
    finalPrompt: appendReferenceBindings(data.bundle.finalPrompt),
    negativePrompt: data.bundle.negativePrompt,
    shots,
    variations: data.bundle.variations.map((variation) => ({
      ...variation,
      promptText: appendReferenceBindings(variation.promptText),
    })),
  };
}

export interface ProviderSecretStatus {
  configured: boolean;
  managed: boolean;
  environmentConfigured: boolean;
  source: 'application-vault' | 'environment' | 'missing';
}
export type ProviderSecretStatuses = Record<'gemini' | 'openai' | 'anthropic', ProviderSecretStatus>;

export async function fetchProviderSecretStatuses(signal?: AbortSignal): Promise<ProviderSecretStatuses> {
  const response = await fetch('/api/hub/secrets/status', { signal, cache: 'no-store' });
  const data = await response.json() as { providers?: ProviderSecretStatuses; message?: string };
  if (!response.ok || !data.providers) throw new Error(data.message ?? 'Failed to load API credential status.');
  return data.providers;
}

export async function saveProviderApiKey(provider: 'gemini' | 'openai' | 'anthropic', apiKey: string): Promise<void> {
  const response = await fetch('/api/hub/secrets/' + provider, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    cache: 'no-store',
    body: JSON.stringify({ apiKey }),
  });
  const data = await response.json() as { ok?: boolean; message?: string };
  if (!response.ok || !data.ok) throw new Error(data.message ?? 'Could not save API key.');
}

export async function deleteProviderApiKey(provider: 'gemini' | 'openai' | 'anthropic'): Promise<void> {
  const response = await fetch('/api/hub/secrets/' + provider, { method: 'DELETE', cache: 'no-store' });
  const data = await response.json() as { ok?: boolean; message?: string };
  if (!response.ok || !data.ok) throw new Error(data.message ?? 'Could not delete API key.');
}
