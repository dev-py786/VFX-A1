import test from 'node:test';
import assert from 'node:assert/strict';
import {
  assembleFinalPrompt,
  detectCameraMovementConflicts,
  exportShotsToCsv,
  formatReferenceMappingText,
  formatShotReferenceAssignments,
  getDefaultShotReferenceTags,
  formatCinematicLookRequirements,
  normalizeProCameraConfig,
  normalizeShotsTimeline,
  parseOpenApiSpecSafe,
  reassignAssetRefTags,
  validateShotsTimeline,
} from './studio-logic';
import { DEFAULT_PROJECT_SETTINGS } from './presets';
import type { Asset, Project, Shot } from '../types/studio';
import { CINEMATIC_LOOK_CATALOG, CINEMATIC_LOOK_CATEGORIES } from './cinematic-look-catalog';

function makeAsset(overrides: Partial<Asset>): Asset {
  return {
    id: overrides.id ?? 'a1',
    projectId: 'p1',
    category: overrides.category ?? 'character',
    refTag: overrides.refTag ?? '@image1',
    name: overrides.name ?? 'file.png',
    mimeType: overrides.mimeType ?? 'image/png',
    sizeBytes: 1024,
    roleLabel: overrides.roleLabel ?? 'Lead Artist',
    processingStatus: 'ready',
    ...overrides,
  };
}

test('reassignAssetRefTags dynamically reindexes @imageN, @aN, @videoN without gaps after deletion', () => {
  const initial: Asset[] = [
    makeAsset({ id: 'c1', category: 'character', refTag: '@image1', roleLabel: 'Singer Front' }),
    makeAsset({ id: 'c2', category: 'character', refTag: '@image2', roleLabel: 'Singer Profile' }),
    makeAsset({ id: 'e1', category: 'environment', refTag: '@image3', roleLabel: 'Neon Alley' }),
    makeAsset({ id: 'a1', category: 'audio', refTag: '@a1', name: 'track.mp3', mimeType: 'audio/mpeg' }),
    makeAsset({ id: 'v1', category: 'video', refTag: '@video1', name: 'ref.mp4', mimeType: 'video/mp4', videoUsage: 'Edit Rhythm' }),
  ];

  // Simulate deleting @image1 (c1)
  const afterDelete = reassignAssetRefTags(initial.filter((a) => a.id !== 'c1'));
  assert.deepEqual(
    afterDelete.map((a) => a.refTag),
    ['@image1', '@image2', '@a1', '@video1'],
  );

  const mapping = formatReferenceMappingText(afterDelete);
  assert.ok(mapping.includes('@image1 [CHARACTER]'));
  assert.ok(mapping.includes('@image2 [ENVIRONMENT]'));
  assert.ok(mapping.includes('@a1 [ORIGINAL MUSIC]'));
  assert.ok(mapping.includes('@video1 [VIDEO STYLE ONLY]'));
});

test('character and environment images share one global upload-order sequence', () => {
  const assets = reassignAssetRefTags([
    makeAsset({ id: 'c1', category: 'character', roleLabel: 'Lead Performer' }),
    makeAsset({ id: 'c2', category: 'character', roleLabel: 'Performer Profile' }),
    makeAsset({ id: 'c3', category: 'character', roleLabel: 'Wardrobe Detail' }),
    makeAsset({ id: 'e1', category: 'environment', roleLabel: 'Neon Alley' }),
    makeAsset({ id: 'e2', category: 'environment', roleLabel: 'Rooftop' }),
    makeAsset({ id: 'a1', category: 'audio', name: 'track.mp3', mimeType: 'audio/mpeg' }),
    makeAsset({ id: 'v1', category: 'video', name: 'reference.mp4', mimeType: 'video/mp4' }),
  ]);

  assert.deepEqual(assets.map((asset) => asset.refTag), [
    '@image1', '@image2', '@image3', '@image4', '@image5', '@a1', '@video1',
  ]);
  assert.deepEqual(getDefaultShotReferenceTags(assets), ['@image1', '@image4']);
  const mapping = formatReferenceMappingText(assets);
  assert.ok(mapping.includes('@image1 [CHARACTER]'));
  assert.ok(mapping.includes('@image4 [ENVIRONMENT]'));
  assert.ok(mapping.includes('@image1 as the character + @image4 as the background'));
  const assignmentText = formatShotReferenceAssignments([{
    id: 's1', shotNumber: 1, startSec: 0, endSec: 5, durationSec: 5,
    shotType: 'wide-shot', movement: 'static', subjectAndPerformance: 'Performer in the alley',
    sceneLightingFraming: 'Night lighting', musicalMotivation: 'Intro', transition: 'Hard Cut',
    referenceTags: ['@image1', '@image4'],
  }], assets);
  assert.ok(assignmentText.includes('@image1 [CHARACTER: Lead Performer] + @image4 [ENVIRONMENT: Neon Alley]'));

  // Even when environment uploads were added first in real time, character refs remain first.
  const uploadedOutOfSectionOrder = reassignAssetRefTags([
    makeAsset({ id: 'env-first', category: 'environment', roleLabel: 'Background First' }),
    makeAsset({ id: 'char-later', category: 'character', roleLabel: 'Character Added Later' }),
  ]);
  assert.deepEqual(
    uploadedOutOfSectionOrder.map((asset) => [asset.id, asset.refTag]),
    [['env-first', '@image2'], ['char-later', '@image1']],
  );
});

test('detectCameraMovementConflicts catches static + orbit and opposing dolly directions', () => {
  const conflicts1 = detectCameraMovementConflicts(['static', 'orbit']);
  assert.equal(conflicts1.length, 1);

  const conflicts2 = detectCameraMovementConflicts(['dolly-in', 'dolly-out', 'handheld', 'gimbal']);
  assert.equal(conflicts2.length, 2);

  // Static + rack focus is valid (optical focus pull on locked tripod)
  const validStaticRack = detectCameraMovementConflicts(['static', 'rack-focus']);
  assert.equal(validStaticRack.length, 0);
});

test('normalizeShotsTimeline produces strictly contiguous intervals matching target duration', () => {
  const rawShots: Shot[] = [
    {
      id: 's1',
      shotNumber: 1,
      startSec: 0,
      endSec: 4,
      durationSec: 4,
      shotType: 'wide-shot',
      movement: 'dolly-in',
      subjectAndPerformance: 'Artist enters',
      sceneLightingFraming: 'Low-key backlight',
      musicalMotivation: 'Intro bar',
      transition: 'Hard Cut',
    },
    {
      id: 's2',
      shotNumber: 2,
      startSec: 5, // deliberate gap
      endSec: 12,
      durationSec: 6,
      shotType: 'close-up',
      movement: 'push-in',
      subjectAndPerformance: 'Chorus vocal',
      sceneLightingFraming: 'Key light on eyes',
      musicalMotivation: 'Chorus drop',
      transition: 'Beat Cut',
    },
  ];

  const normalized = normalizeShotsTimeline(rawShots, 15);
  const validation = validateShotsTimeline(normalized, 15);
  assert.equal(validation.valid, true);
  assert.equal(validation.totalDurationSec, 15);
  assert.equal(normalized[0].startSec, 0);
  assert.equal(normalized[0].endSec, normalized[1].startSec);
  assert.equal(normalized[1].endSec, 15);
});

test('Cinematic Look catalog contains six groups and exactly 34 unique techniques', () => {
  assert.equal(CINEMATIC_LOOK_CATALOG.length, 34);
  assert.deepEqual(CINEMATIC_LOOK_CATEGORIES.map((category) =>
    CINEMATIC_LOOK_CATALOG.filter((item) => item.category === category.id).length
  ), [8, 8, 4, 4, 4, 6]);
  assert.equal(new Set(CINEMATIC_LOOK_CATALOG.map((item) => item.id)).size, 34);
});

test('Cinematic Look prompt formatting preserves selections, deduplicates IDs, and treats lenses as alternatives', () => {
  const block = formatCinematicLookRequirements({
    version: 1,
    selectedItemIds: ['rembrandt-lighting', '85mm-portrait-lens', '35mm-lens', 'not-a-real-item', 'rembrandt-lighting'],
  });
  assert.match(block, /CINEMATIC LOOK REQUIREMENTS:/);
  assert.match(block, /Rembrandt Lighting/);
  assert.match(block, /85mm Portrait Lens/);
  assert.match(block, /35mm Lens/);
  assert.match(block, /alternatives for different shots/);
  assert.equal((block.match(/Rembrandt Lighting/g) ?? []).length, 1);
  assert.doesNotMatch(block, /not-a-real-item/);
});

test('assembleFinalPrompt puts Reference Mapping first and injects inline negative constraints when model lacks negative field', () => {
  const project: Project = {
    id: 'proj-1',
    ownerId: 'local-user',
    name: 'Midnight Pulse',
    description: 'Synthwave ballad',
    musicGenreStyle: 'Synthwave',
    status: 'Draft',
    createdAt: '2026-12-03T00:00:00Z',
    updatedAt: '2026-12-03T00:00:00Z',
    isDemo: true,
    assets: [
      makeAsset({ id: 'c1', category: 'character', refTag: '@image1', roleLabel: 'Lead Vocalist' }),
      makeAsset({ id: 'a1', category: 'audio', refTag: '@a1', name: 'midnight.mp3', mimeType: 'audio/mpeg' }),
    ],
    cinematicLook: { version: 1, selectedItemIds: ['neon-lighting', 'film-grain'] },
    cameraDirection: {
      autoDirection: false,
      selectedShotTypes: ['close-up'],
      selectedMovements: ['dolly-in'],
      framing: 'Rule of Thirds',
      headroom: 'Standard',
      depthOfField: 'Shallow',
      lensFeel: 'Portrait / Telephoto',
    },
    performanceDirection: {
      mode: 'Auto',
      handMotion: 'Auto',
      headAndGaze: 'Auto',
      facialIntensity: 'Auto',
      bodyMovement: 'Auto',
      cameraInteraction: 'Auto',
      energyLevel: 7,
      preventRoboticMotion: true,
    },
    settings: { ...DEFAULT_PROJECT_SETTINGS, durationPreset: 10 },
    analysis: {
      status: 'idle',
      warnings: [],
      characterFindings: [],
      environmentFindings: [],
      audioFindings: [],
      videoFindings: [],
    },
    shots: [],
    promptVersions: [],
    activePromptDraft: {
      detailMode: 'standard',
      referenceMappingText: '',
      finalPrompt: '',
      negativePrompt: '',
      variations: [],
    },
  };

  const prompt = assembleFinalPrompt(project, 'standard', {
    id: 'm1',
    providerId: 'p1',
    modelId: 'm1',
    displayName: 'Target',
    supportedInputs: ['text'],
    outputType: 'video',
    maxPromptChars: 1500,
    maxFileSizeMb: 20,
    supportsJson: false,
    supportsSeed: false,
    supportsNegativePromptField: false,
    enabled: true,
    notes: '',
  });

  assert.equal(prompt.startsWith('REFERENCE MAPPING:'), true);
  assert.ok(prompt.includes('@image1 [CHARACTER]'));
  assert.match(prompt, /CINEMATIC LOOK REQUIREMENTS:/);
  assert.match(prompt, /Neon Lighting/);
  assert.match(prompt, /Film Grain/);
  assert.match(prompt, /NEGATIVE CONSTRAINTS \(INLINE\):/);
});


test('Pro Camera clamps timeline values and keeps frame-based camera choreography in deterministic prompts', () => {
  const proCamera = normalizeProCameraConfig({
    enabled: true,
    durationSec: 4,
    fps: 24,
    keyframes: [
      { id: 'start', frame: 0, azimuthDeg: -24, elevationDeg: 5, distanceM: 6, focalLengthMm: 35, interpolationToNext: 'ease-in-out' },
      { id: 'end', frame: 200, azimuthDeg: 42, elevationDeg: 18, distanceM: 3.8, focalLengthMm: 85, interpolationToNext: 'linear' },
    ],
  });
  assert.equal(proCamera.durationSec, 4);
  assert.equal(proCamera.keyframes[1].frame, 95);

  const project = {
    id: 'pro-camera-project',
    ownerId: 'local-user',
    name: 'Camera Move Test',
    description: '',
    musicGenreStyle: 'Cinematic',
    status: 'Draft' as const,
    createdAt: '2026-12-09T00:00:00Z',
    updatedAt: '2026-12-09T00:00:00Z',
    isDemo: false,
    assets: [],
    cameraDirection: {
      autoDirection: false,
      selectedShotTypes: ['wide-shot'] as const,
      selectedMovements: ['dolly-in'] as const,
      framing: 'Rule of Thirds' as const,
      headroom: 'Standard' as const,
      depthOfField: 'Balanced' as const,
      lensFeel: 'Normal' as const,
    },
    proCamera,
    performanceDirection: {
      mode: 'Auto' as const,
      handMotion: 'Auto' as const,
      headAndGaze: 'Auto' as const,
      facialIntensity: 'Auto' as const,
      bodyMovement: 'Auto' as const,
      cameraInteraction: 'Auto' as const,
      energyLevel: 5,
      preventRoboticMotion: true,
    },
    settings: { ...DEFAULT_PROJECT_SETTINGS, durationPreset: 10 },
    analysis: { status: 'idle' as const, warnings: [], characterFindings: [], environmentFindings: [], audioFindings: [], videoFindings: [] },
    shots: [],
    promptVersions: [],
    activePromptDraft: { detailMode: 'standard' as const, referenceMappingText: '', finalPrompt: '', negativePrompt: '', variations: [] },
  } satisfies Project;

  const prompt = assembleFinalPrompt(project, 'short');
  assert.match(prompt, /PRO CAMERA ANIMATION TIMELINE/);
  assert.match(prompt, /4 seconds at 24 fps \(96 frames\)/);
  assert.match(prompt, /frame 96\/96/);
  assert.match(prompt, /azimuth 42°/);
});

test('exportShotsToCsv escapes commas and quotes cleanly', () => {
  const csv = exportShotsToCsv([
    {
      id: 's1',
      shotNumber: 1,
      startSec: 0,
      endSec: 5,
      durationSec: 5,
      shotType: 'close-up',
      movement: 'static',
      subjectAndPerformance: 'Artist sings, softly',
      sceneLightingFraming: 'Warm "key" light',
      musicalMotivation: 'Verse 1',
      transition: 'Hard Cut',
    },
  ]);
  assert.match(csv, /"Artist sings, softly"/);
  assert.match(csv, /"Warm ""key"" light"/);
});

test('parseOpenApiSpecSafe extracts REST endpoints safely without code execution', () => {
  const spec = JSON.stringify({
    openapi: '3.0.0',
    info: { title: 'Video Align API', version: '1.2' },
    servers: [{ url: 'https://api.example.com' }],
    paths: {
      '/v1/align': {
        post: { summary: 'Align Vocals', requestBody: { required: true } },
      },
    },
  });
  const result = parseOpenApiSpecSafe(spec);
  assert.equal(result.title, 'Video Align API');
  assert.equal(result.endpoints.length, 1);
  assert.equal(result.endpoints[0].method, 'POST');
  assert.equal(result.endpoints[0].path, '/v1/align');
});
