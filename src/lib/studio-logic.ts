import type {
  ApiEndpointDefinition,
  Asset,
  AssetReference,
  CameraMovementId,
  CinematicLookConfig,
  Project,
  ProjectSettings,
  ProCameraConfig,
  ProCameraKeyframe,
  PromptDetailMode,
  ProviderModel,
  Shot,
} from '../types/studio';
import { CAMERA_MOVEMENT_CATALOG, SHOT_TYPE_CATALOG } from './presets';
import { CINEMATIC_LOOK_CATALOG, CINEMATIC_LOOK_CATEGORIES } from './cinematic-look-catalog';

/**
 * Re-indexes @imageN, @aN, and @videoN tags strictly from real existing project assets
 * so deleting or reordering assets never leaves broken or stale reference numbers.
 */
export function reassignAssetRefTags(assets: Asset[]): Asset[] {
  // Stable category order: every character image comes before every environment image,
  // regardless of which upload section the user happened to use first.
  const orderedImages = [
    ...assets.filter((asset) => asset.category === 'character'),
    ...assets.filter((asset) => asset.category === 'environment'),
  ];
  const imageTags = new Map(orderedImages.map((asset, index) => [asset.id, `@image${index + 1}`]));
  let audioCounter = 1;
  let videoCounter = 1;

  return assets.map((asset) => {
    if (asset.category === 'character' || asset.category === 'environment') {
      return { ...asset, refTag: imageTags.get(asset.id) ?? '@image1' };
    }
    if (asset.category === 'audio') {
      const refTag = `@a${audioCounter++}`;
      return { ...asset, refTag };
    }
    const refTag = `@video${videoCounter++}`;
    return { ...asset, refTag };
  });
}

export function buildAssetReferences(assets: Asset[]): AssetReference[] {
  return assets.map((asset) => {
    let mappingLabel = 'Asset Reference';
    if (asset.category === 'character') mappingLabel = 'Character Identity Reference';
    else if (asset.category === 'environment') mappingLabel = 'Environment Reference';
    else if (asset.category === 'audio') mappingLabel = 'Original Music Reference';
    else if (asset.category === 'video') mappingLabel = asset.videoUsage || 'Cinematic Style Reference';

    return {
      refTag: asset.refTag,
      assetId: asset.id,
      category: asset.category,
      mappingLabel,
      roleDescription: asset.roleLabel || asset.name,
    };
  });
}

/**
 * Generates the mandatory Reference Mapping block placed at the very top of every Final Prompt.
 */
export function getDefaultShotReferenceTags(assets: Asset[]): string[] {
  const character = assets.find((asset) => asset.category === 'character');
  const environment = assets.find((asset) => asset.category === 'environment');
  return [character?.refTag, environment?.refTag].filter((tag): tag is string => Boolean(tag));
}

/** Keeps only real visual asset tags. Legacy shots without a selection get the primary character/environment pair. */
export function resolveShotReferenceTags(shot: Pick<Shot, 'referenceTags'>, assets: Asset[]): string[] {
  const validTags = new Set(assets.filter((asset) => asset.category !== 'audio').map((asset) => asset.refTag));
  if (Array.isArray(shot.referenceTags)) {
    return [...new Set(shot.referenceTags.filter((tag) => validTags.has(tag)))];
  }
  return getDefaultShotReferenceTags(assets);
}

export function formatShotReferenceAssignments(shots: Shot[], assets: Asset[]): string {
  if (shots.length === 0) return 'SHOT-LEVEL REFERENCE BINDINGS:\nNo shot breakdown exists yet; apply the reference composition rules above.';
  const assetsByTag = new Map(assets.map((asset) => [asset.refTag, asset]));
  const lines = shots.map((shot) => {
    const tags = resolveShotReferenceTags(shot, assets);
    const details = tags.map((tag) => {
      const asset = assetsByTag.get(tag);
      return asset ? `${tag} [${asset.category.toUpperCase()}: ${asset.roleLabel || asset.name}]` : tag;
    });
    return `Shot #${shot.shotNumber}: ${details.length ? details.join(' + ') : 'No visual reference selected'} — ${shot.subjectAndPerformance}`;
  });
  return 'SHOT-LEVEL REFERENCE BINDINGS:\n' + lines.join('\n');
}

/**
 * Builds an explicit per-file reference index. Character and environment images
 * share one image counter in upload order; audio and video use separate namespaces.
 */
export function formatReferenceMappingText(assets: Asset[]): string {
  if (assets.length === 0) {
    return 'No project assets attached yet. Upload character/environment images, an audio track, or an optional video reference.';
  }

  const lines: string[] = [];
  const images = assets
    .filter((asset) => asset.category === 'character' || asset.category === 'environment')
    .sort((a, b) => Number(a.refTag.replace('@image', '')) - Number(b.refTag.replace('@image', '')));
  const audios = assets.filter((asset) => asset.category === 'audio');
  const videos = assets.filter((asset) => asset.category === 'video');

  if (images.length > 0) {
    lines.push('IMAGE REFERENCE INDEX (one shared sequence in upload order):');
    for (const asset of images) {
      const guidance = asset.category === 'character'
        ? [
            asset.characterGuidance?.face && `face: ${asset.characterGuidance.face}`,
            asset.characterGuidance?.hair && `hair: ${asset.characterGuidance.hair}`,
            asset.characterGuidance?.clothing && `wardrobe: ${asset.characterGuidance.clothing}`,
            asset.characterGuidance?.accessories && `accessories: ${asset.characterGuidance.accessories}`,
            asset.characterGuidance?.fixedIdentityTraits && `identity: ${asset.characterGuidance.fixedIdentityTraits}`,
          ].filter(Boolean).join('; ')
        : [
            asset.environmentGuidance?.spaceType,
            asset.environmentGuidance?.timeOfDay,
            asset.environmentGuidance?.weather,
            asset.environmentGuidance?.lighting,
            asset.environmentGuidance?.keyElements,
          ].filter(Boolean).join('; ');
      lines.push(`- ${asset.refTag} [${asset.category.toUpperCase()}] ${asset.name} | Role: ${asset.roleLabel || 'Unspecified'}${asset.description ? ` | Description: ${asset.description}` : ''}${guidance ? ` | Guidance: ${guidance}` : ''}`);
    }
  }
  if (audios.length > 0) {
    lines.push('AUDIO REFERENCES:');
    for (const asset of audios) lines.push(`- ${asset.refTag} [ORIGINAL MUSIC] ${asset.name}`);
  }
  if (videos.length > 0) {
    lines.push('VIDEO REFERENCES:');
    for (const asset of videos) lines.push(`- ${asset.refTag} [VIDEO STYLE ONLY] ${asset.name} | Usage: ${asset.videoUsage || 'Cinematography Style'}`);
  }

  lines.push(
    'REFERENCE COMPOSITION RULES:',
    '- Character tags identify the performer/subject. Environment tags identify the actual location or background.',
    '- When a shot places a referenced character inside a referenced environment, bind BOTH exact image tags together in that shot (for example: @image1 as the character + @image4 as the background).',
    '- Never use an environment image as the character identity source, and never leave a requested character/location pairing implicit or generic.',
    '- Use @aN only for the original music track. Use @videoN only for cinematography, motion, mood, or edit-style guidance; video must never replace the music.',
    '- Do not invent, renumber, or alter any reference tag. Only use tags listed in this index.',
  );
  return lines.join('\n');
}

export interface MovementConflict {
  pair: [CameraMovementId, CameraMovementId];
  reason: string;
}

const CONTRADICTORY_MOVEMENT_PAIRS: Array<[CameraMovementId, CameraMovementId, string]> = [
  ['dolly-in', 'dolly-out', 'Dolly In and Dolly Out oppose each other within a single continuous movement directive.'],
  ['push-in', 'pull-back', 'Push In and Pull Back move the camera in opposite directions simultaneously.'],
  ['pan-left', 'pan-right', 'Pan Left and Pan Right cancel out horizontal axis direction.'],
  ['tilt-up', 'tilt-down', 'Tilt Up and Tilt Down conflict on vertical pitch direction.'],
  ['pedestal-up', 'pedestal-down', 'Pedestal Up and Pedestal Down oppose vertical camera elevation.'],
  ['zoom-in', 'zoom-out', 'Zoom In and Zoom Out oppose optical focal length direction.'],
  ['handheld', 'gimbal', 'Handheld organic shake conflicts with motorized Gimbal stabilization.'],
  ['handheld-shake', 'gimbal', 'Handheld shake conflicts with motorized Gimbal stabilization.'],
  ['handheld', 'gimbal-tracking', 'Handheld shake conflicts with smooth Gimbal Tracking.'],
  ['handheld-shake', 'gimbal-tracking', 'Handheld shake conflicts with smooth Gimbal Tracking.'],
  ['handheld', 'handheld-shake', 'Choose either the general Handheld profile or the more specific Handheld Shake profile, not both.'],
  ['gimbal', 'gimbal-tracking', 'Choose either general Gimbal stabilization or the combined Gimbal Tracking move, not both.'],
];

export function detectCameraMovementConflicts(movements: CameraMovementId[]): MovementConflict[] {
  const conflicts: MovementConflict[] = [];
  const hasStatic = movements.includes('static');

  if (hasStatic && movements.length > 1) {
    for (const m of movements) {
      if (m !== 'static' && m !== 'rack-focus') {
        conflicts.push({
          pair: ['static', m],
          reason: `Static / Locked-Off conflicts with ${getMovementLabel(m)}. Remove Static or switch to Rack Focus only.`,
        });
      }
    }
  }

  for (const [a, b, reason] of CONTRADICTORY_MOVEMENT_PAIRS) {
    if (movements.includes(a) && movements.includes(b)) {
      conflicts.push({ pair: [a, b], reason });
    }
  }

  return conflicts;
}

export function getShotTypeLabel(id: string): string {
  return SHOT_TYPE_CATALOG.find((item) => item.id === id)?.label ?? id;
}

export function getMovementLabel(id: string): string {
  return CAMERA_MOVEMENT_CATALOG.find((item) => item.id === id)?.label ?? id;
}

export function getTargetDurationSec(settings: ProjectSettings): number {
  if (settings.durationPreset === 'Custom') {
    const raw = Number(settings.customDurationSec);
    if (!Number.isFinite(raw) || raw < 1) return 1;
    return Math.min(180, Math.round(raw * 10) / 10);
  }
  return settings.durationPreset;
}


export function createDefaultProCameraConfig(): ProCameraConfig {
  return {
    enabled: false,
    durationSec: 4,
    fps: 24,
    keyframes: [
      {
        id: 'pro-camera-start',
        frame: 0,
        azimuthDeg: 0,
        elevationDeg: 8,
        distanceM: 5.5,
        focalLengthMm: 50,
        interpolationToNext: 'ease-in-out',
      },
      {
        id: 'pro-camera-end',
        frame: 95,
        azimuthDeg: 28,
        elevationDeg: 12,
        distanceM: 4.8,
        focalLengthMm: 50,
        interpolationToNext: 'linear',
      },
    ],
  };
}

export function normalizeProCameraConfig(config?: ProCameraConfig): ProCameraConfig {
  const fallback = createDefaultProCameraConfig();
  const durationSec = Math.min(15, Math.max(1, Math.round(Number(config?.durationSec) || 4)));
  const fps = config?.fps === 30 || config?.fps === 60 ? config.fps : 24;
  const maxFrame = durationSec * fps - 1;
  const sourceFrames = Array.isArray(config?.keyframes) && config.keyframes.length > 0
    ? config.keyframes
    : fallback.keyframes;
  const sorted = sourceFrames
    .map((keyframe, index) => ({
      id: keyframe.id || ('pro-camera-key-' + index),
      frame: Math.min(maxFrame, Math.max(0, Math.round(Number(keyframe.frame) || 0))),
      azimuthDeg: Math.min(180, Math.max(-180, Number(keyframe.azimuthDeg) || 0)),
      elevationDeg: Math.min(85, Math.max(-85, Number(keyframe.elevationDeg) || 0)),
      distanceM: Math.min(20, Math.max(0.5, Number(keyframe.distanceM) || 5.5)),
      focalLengthMm: Math.min(135, Math.max(18, Number(keyframe.focalLengthMm) || 50)),
      interpolationToNext: keyframe.interpolationToNext === 'linear' || keyframe.interpolationToNext === 'hold'
        ? keyframe.interpolationToNext
        : 'ease-in-out' as const,
    }))
    .sort((a, b) => a.frame - b.frame);

  const unique: ProCameraKeyframe[] = [];
  for (const keyframe of sorted) {
    if (unique.length > 0 && unique[unique.length - 1].frame === keyframe.frame) {
      unique[unique.length - 1] = keyframe;
    } else {
      unique.push(keyframe);
    }
  }

  if (unique.length === 0) {
    return normalizeProCameraConfig(fallback);
  }
  if (unique.length === 1) {
    unique.push({
      ...unique[0],
      id: unique[0].id + '-end',
      frame: maxFrame,
    });
  }

  return {
    enabled: Boolean(config?.enabled),
    durationSec,
    fps,
    keyframes: unique,
  };
}

export function formatProCameraTimeline(config?: ProCameraConfig): string {
  if (!config?.enabled) return '';
  const normalized = normalizeProCameraConfig(config);
  const totalFrames = normalized.durationSec * normalized.fps;
  const keyframeLines = normalized.keyframes.map((keyframe) => {
    const timeSec = (keyframe.frame / normalized.fps).toFixed(3);
    const transition = keyframe.interpolationToNext === 'hold'
      ? 'Hold until the next keyframe'
      : keyframe.interpolationToNext === 'linear'
        ? 'Linear interpolation to the next keyframe'
        : 'Smooth ease-in/ease-out interpolation to the next keyframe';
    return '• ' + timeSec + 's · frame ' + (keyframe.frame + 1) + '/' + totalFrames
      + ': azimuth ' + keyframe.azimuthDeg + '°, elevation ' + keyframe.elevationDeg
      + '°, camera distance ' + keyframe.distanceM + 'm, focal length '
      + keyframe.focalLengthMm + 'mm. ' + transition + '.';
  });

  return 'PRO CAMERA ANIMATION TIMELINE:\n'
    + 'Clip duration: ' + normalized.durationSec + ' seconds at ' + normalized.fps
    + ' fps (' + totalFrames + ' frames). Frame numbers below are 1-based; frame 1 is the first frame.\n'
    + 'Honor every camera keyframe at its exact timestamp. Animate camera azimuth, elevation, distance, and focal length between keyframes according to each transition mode; do not treat the keyframes as unrelated static shots.\n'
    + keyframeLines.join('\n');
}

export function roundTenths(n: number): number {
  return Math.round(n * 10) / 10;
}

/**
 * Ensures shots are strictly contiguous (start == prev.end), have no overlaps or gaps,
 * and sum cleanly to targetDurationSec.
 */
export function normalizeShotsTimeline(shots: Shot[], targetDurationSec: number): Shot[] {
  if (shots.length === 0) return [];
  const safeTarget = Math.max(1, roundTenths(targetDurationSec));

  const currentTotal = shots.reduce((sum, s) => sum + Math.max(0.5, s.durationSec || 0.5), 0);
  const scale = currentTotal > 0 ? safeTarget / currentTotal : 1;

  let cursor = 0;
  return shots.map((shot, idx) => {
    const isLast = idx === shots.length - 1;
    const scaled = isLast
      ? roundTenths(Math.max(0.5, safeTarget - cursor))
      : roundTenths(Math.max(0.5, shot.durationSec * scale));

    const startSec = roundTenths(cursor);
    const endSec = isLast ? safeTarget : roundTenths(startSec + scaled);
    const durationSec = roundTenths(Math.max(0.5, endSec - startSec));
    cursor = endSec;

    return {
      ...shot,
      shotNumber: idx + 1,
      startSec,
      endSec,
      durationSec,
    };
  });
}

export interface TimelineValidationResult {
  valid: boolean;
  totalDurationSec: number;
  errors: string[];
}

export function validateShotsTimeline(shots: Shot[], targetDurationSec: number): TimelineValidationResult {
  const errors: string[] = [];
  if (shots.length === 0) {
    return { valid: false, totalDurationSec: 0, errors: ['Shot timeline cannot be empty.'] };
  }

  let expectedStart = 0;
  let total = 0;
  for (let i = 0; i < shots.length; i++) {
    const s = shots[i];
    if (s.durationSec <= 0) {
      errors.push(`Shot #${i + 1} duration must be greater than 0s.`);
    }
    if (Math.abs(s.startSec - expectedStart) > 0.15) {
      errors.push(`Shot #${i + 1} starts at ${s.startSec}s instead of ${roundTenths(expectedStart)}s (gap or overlap detected).`);
    }
    if (Math.abs((s.endSec - s.startSec) - s.durationSec) > 0.15) {
      errors.push(`Shot #${i + 1} end time (${s.endSec}s) does not match start + duration.`);
    }
    expectedStart = s.endSec;
    total = s.endSec;
  }

  if (Math.abs(total - targetDurationSec) > 0.2) {
    errors.push(`Total shot duration (${roundTenths(total)}s) does not equal target duration (${targetDurationSec}s).`);
  }

  return {
    valid: errors.length === 0,
    totalDurationSec: roundTenths(total),
    errors,
  };
}

export function buildNegativePrompt(project: Project): string {
  const baseItems = [
    'face distortion',
    'identity drift',
    'inconsistent clothing or accessories',
    'inconsistent tattoos or facial marks',
    'temporal flicker',
    'extra fingers or malformed hands',
    'unnatural stiff or robotic posture',
    'lip-sync mismatch or obscured mouth during vocal delivery',
    'duplicate people or phantom limbs',
    'unwanted overlaid text, watermarks, or logos',
    'abrupt continuity jumps between shots',
  ];

  const userExtra = project.settings.negativeConstraints
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);

  return [...baseItems, ...userExtra].join(', ');
}


/** Deterministic authoritative look block shared by AI and local prompt assembly. */
export function formatCinematicLookRequirements(config?: CinematicLookConfig): string {
  const ids = Array.isArray(config?.selectedItemIds) ? [...new Set(config.selectedItemIds)] : [];
  const selected = CINEMATIC_LOOK_CATALOG.filter((item) => ids.includes(item.id));
  if (selected.length === 0) return '';
  const groups = CINEMATIC_LOOK_CATEGORIES.map((category) => {
    const items = selected.filter((item) => item.category === category.id);
    if (!items.length) return '';
    return category.label.toUpperCase() + ':\n' + items.map((item) =>
      '- ' + item.name + ': ' + item.descriptionEn + ' ' + item.useCaseEn
    ).join('\n');
  }).filter(Boolean);
  const rules = [
    'Treat selected techniques as the user-approved visual look palette and preserve their names and intent in the final prompt.',
    'Distribute techniques only to shots where their visual conditions and subject matter make sense; do not force every selection into every frame.',
    'Selected lenses are alternatives for different shots, never simultaneous lenses on one camera.',
    'Explicit shot-level camera settings and Pro Camera Timeline keyframes take precedence over general lens preferences.',
    'Do not silently replace selected techniques with unselected techniques. Avoid muddy combinations and preserve visual continuity.',
    'Maintain a coherent project-wide look while allowing shot-specific variation.'
  ];
  return 'CINEMATIC LOOK REQUIREMENTS:\n' + groups.join('\n\n') + '\n\nAPPLICATION RULES:\n' + rules.map((rule) => '- ' + rule).join('\n');
}

export function assembleFinalPrompt(
  project: Project,
  detailMode: PromptDetailMode,
  targetModel?: ProviderModel,
): string {
  const refMapping = formatReferenceMappingText(project.assets);
  const targetSec = getTargetDurationSec(project.settings);
  const aspect =
    project.settings.aspectRatio === 'Custom'
      ? project.settings.customAspectRatio || '16:9'
      : project.settings.aspectRatio;
  const style =
    project.settings.visualStyle === 'Custom'
      ? project.settings.customVisualStyle || 'Cinematic'
      : project.settings.visualStyle;
  const lighting =
    project.settings.lightingMood === 'Custom'
      ? project.settings.customLightingMood || 'Natural'
      : project.settings.lightingMood;

  const chars = project.assets.filter((a) => a.category === 'character');
  const envs = project.assets.filter((a) => a.category === 'environment');
  const audios = project.assets.filter((a) => a.category === 'audio');
  const videos = project.assets.filter((a) => a.category === 'video');

  const charBlock =
    chars.length > 0
      ? chars
          .map((c) => {
            const traits = [
              c.characterGuidance?.face && `face: ${c.characterGuidance.face}`,
              c.characterGuidance?.hair && `hair: ${c.characterGuidance.hair}`,
              c.characterGuidance?.clothing && `wardrobe: ${c.characterGuidance.clothing}`,
              c.characterGuidance?.accessories && `accessories: ${c.characterGuidance.accessories}`,
              c.characterGuidance?.tattoosOrMarks && `marks: ${c.characterGuidance.tattoosOrMarks}`,
              c.characterGuidance?.fixedIdentityTraits && `fixed traits: ${c.characterGuidance.fixedIdentityTraits}`,
            ]
              .filter(Boolean)
              .join('; ');
            return `${c.refTag} (${c.roleLabel || c.name})${traits ? ` — ${traits}` : ''}`;
          })
          .join(' | ')
      : 'Preserve consistent single performer identity across all shots without inventing unreferenced facial or wardrobe details.';

  const envBlock =
    envs.length > 0
      ? envs
          .map((e) => {
            const envTraits = [
              e.environmentGuidance?.spaceType,
              e.environmentGuidance?.timeOfDay,
              e.environmentGuidance?.weather,
              e.environmentGuidance?.lighting,
              e.environmentGuidance?.keyElements,
            ]
              .filter(Boolean)
              .join(', ');
            return `${e.refTag} (${e.roleLabel || e.name})${envTraits ? ` — ${envTraits}` : ''}`;
          })
          .join(' | ')
      : `Cohesive ${style} music video environment with ${lighting} lighting.`;

  const cam = project.cameraDirection;
  const shotLabels =
    cam.autoDirection || cam.selectedShotTypes.length === 0
      ? 'Auto-directed framing progression (Wide establishment to intimate Close-Up)'
      : cam.selectedShotTypes.map(getShotTypeLabel).join(', ');
  const movementLabels =
    cam.autoDirection || cam.selectedMovements.length === 0
      ? 'Beat-synchronized smooth camera choreography'
      : cam.selectedMovements
          .map((id) => {
            const item = CAMERA_MOVEMENT_CATALOG.find((movement) => movement.id === id);
            return item ? `${item.label}: ${item.description}` : getMovementLabel(id);
          })
          .join(' | ');
  const proCameraTimeline = formatProCameraTimeline(project.proCamera);

  const perf = project.performanceDirection;
  const perfText =
    perf.mode === 'Off'
      ? 'Natural neutral performer presence.'
      : perf.mode === 'Auto'
        ? `Authentic music-driven performance aligned to ${project.musicGenreStyle || 'track'} energy, natural hand and head phrasing, avoiding robotic repetition.`
        : `Hand motion: ${perf.handMotion}; Head & gaze: ${perf.headAndGaze}; Expression: ${perf.facialIntensity}; Body groove: ${perf.bodyMovement}; Camera interaction: ${perf.cameraInteraction}; Energy: ${perf.energyLevel}/10${perf.preventRoboticMotion ? '; strictly natural human micro-motion without robotic loops' : ''}.`;

  const lipSync =
    project.settings.lipSyncPriority === 'High'
      ? `HIGH PRIORITY LIP SYNC: Synchronize jaw, lips, and breath cadence tightly to ${audios[0]?.refTag ?? 'the original audio'} vocal syllables; keep mouth clearly visible and unobstructed in vocal shots; preserve exact facial identity across every frame; never replace original vocal audio.`
      : project.settings.lipSyncPriority === 'Medium'
        ? `MEDIUM LIP SYNC: Maintain natural vocal mouth timing matching ${audios[0]?.refTag ?? 'the original track'} phrasing during performance cuts.`
        : 'LIP SYNC OFF: Atmospheric visual storytelling without close vocal synchronization constraints.';

  const shotSummary =
    project.shots.length > 0
      ? project.shots
          .map(
            (s) =>
              `[${s.startSec}s-${s.endSec}s | ${getShotTypeLabel(s.shotType)} | ${getMovementLabel(s.movement)} | Refs: ${resolveShotReferenceTags(s, project.assets).join(' + ') || 'none'}] ${s.subjectAndPerformance} (${s.transition})`,
          )
          .join('\n')
      : 'Single cohesive continuous cinematic performance sequence.';

  const sceneCameraSetups = project.cameraScene?.shots?.length
    ? project.cameraScene.shots.map((shot, index) =>
        `Setup ${index + 1} — ${shot.name}: azimuth ${shot.azimuthDeg}°, elevation ${shot.elevationDeg}°, camera-to-subject distance ${shot.distanceM} m, ${shot.focalLengthMm} mm full-frame lens.`,
      ).join('\n')
    : 'No saved 3D camera setups; use the selected camera direction controls.';
  const sceneReferenceNote = project.cameraScene?.previewImageDataUrl
    ? 'A multi-view 3D camera-scene contact sheet is attached to AI generation. Use it for subject blocking, perspective, camera angle, and framing only; do not copy the neutral placeholder mannequin design.'
    : 'No 3D camera-scene image has been captured yet.';

  const sections: string[] = [
    `REFERENCE MAPPING:\n${refMapping}`,
    `PROJECT BRIEF:\nTitle: ${project.name} · Style: ${style} · Genre: ${project.musicGenreStyle || 'Music Video'} · Duration: ${targetSec}s · Aspect Ratio: ${aspect} · Lighting: ${lighting}`,
    `CHARACTER IDENTITY:\n${charBlock}`,
    `ENVIRONMENT & CONTINUITY:\n${envBlock}`,
    `CAMERA & LENS DIRECTION:\nShot Types: ${shotLabels} · Camera Movement: ${movementLabels} · Framing: ${cam.framing} (${cam.headroom} headroom) · Depth of Field: ${cam.depthOfField} · Lens Feel: ${cam.lensFeel}${proCameraTimeline ? '\n\n' + proCameraTimeline : ''}`,
    formatCinematicLookRequirements(project.cinematicLook),
    `3D CAMERA SCENE & LENS SETUPS:\n${sceneCameraSetups}\n${sceneReferenceNote}`,
    `PERFORMANCE & LIP SYNC:\n${perfText}\n${lipSync}`,
  ];

  if (project.shots.length > 0) {
    sections.push(formatShotReferenceAssignments(project.shots, project.assets));
  } else {
    sections.push('SHOT-LEVEL REFERENCE BINDINGS:\nFor every shot, pair the exact character image tag with the selected environment/background image tag when both are used.');
  }

  if (videos.length > 0) {
    sections.push(
      `VISUAL STYLE REFERENCE NOTE:\nUse ${videos.map((v) => v.refTag).join(', ')} strictly for ${videos.map((v) => v.videoUsage || 'cinematic pacing').join(', ')}; keep ${audios[0]?.refTag ?? 'original audio'} as the sole music source.`,
    );
  }

  if (detailMode !== 'short') {
    sections.push(`SHOT TIMELINE (${targetSec}s TOTAL):\n${shotSummary}`);
  }

  if (detailMode === 'detailed') {
    sections.push(
      `QUALITY & OUTPUT DIRECTIVES:\nDetail Level: ${project.settings.detailLevel} · Palette: ${project.settings.colorPaletteMode === 'Custom' ? project.settings.colorPaletteHexes.join(', ') : 'Cohesive cinematic grade'} · ${project.settings.outputPreferences}`,
    );
  }

  const neg = buildNegativePrompt(project);
  if (targetModel && !targetModel.supportsNegativePromptField) {
    sections.push(`NEGATIVE CONSTRAINTS (INLINE):\nAvoid: ${neg}.`);
  }

  let assembled = sections.join('\n\n');
  if (detailMode === 'short' && assembled.length > 900) {
    assembled = sections.filter((section, index) => index < 5 || section.startsWith('CINEMATIC LOOK REQUIREMENTS:') || section.startsWith('SHOT-LEVEL REFERENCE BINDINGS:')).join('\n\n');
  }
  return assembled;
}

export function exportShotsToCsv(shots: Shot[]): string {
  const headers = [
    'Shot #',
    'Start (s)',
    'End (s)',
    'Duration (s)',
    'Shot Type',
    'Camera Movement',
    'Reference Tags',
    'Subject & Performance',
    'Scene / Lighting / Framing',
    'Musical Motivation',
    'Transition',
  ];

  const escapeCsv = (val: string | number) => {
    const str = String(val ?? '');
    if (str.includes(',') || str.includes('"') || str.includes('\n')) {
      return `"${str.replace(/"/g, '""')}"`;
    }
    return str;
  };

  const rows = shots.map((s) =>
    [
      s.shotNumber,
      s.startSec,
      s.endSec,
      s.durationSec,
      getShotTypeLabel(s.shotType),
      getMovementLabel(s.movement),
      (s.referenceTags ?? []).join(' + '),
      s.subjectAndPerformance,
      s.sceneLightingFraming,
      s.musicalMotivation,
      s.transition,
    ]
      .map(escapeCsv)
      .join(','),
  );

  return [headers.join(','), ...rows].join('\n');
}

export interface ParsedOpenApiResult {
  title: string;
  version: string;
  baseUrl: string;
  endpoints: ApiEndpointDefinition[];
}

/**
 * Safely parses OpenAPI JSON specs into static form/endpoint metadata.
 * Never executes arbitrary scripts, eval, or dynamic imports.
 */
export function parseOpenApiSpecSafe(rawText: string): ParsedOpenApiResult {
  const trimmed = rawText.trim();
  if (!trimmed) {
    throw new Error('OpenAPI specification input is empty.');
  }
  if (!trimmed.startsWith('{')) {
    throw new Error('Only strict OpenAPI JSON documents are supported for automated schema import.');
  }

  const parsed = JSON.parse(trimmed) as Record<string, unknown>;
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    throw new Error('Invalid OpenAPI JSON root object.');
  }

  const info = (parsed.info && typeof parsed.info === 'object' ? parsed.info : {}) as Record<string, unknown>;
  const servers = Array.isArray(parsed.servers) ? parsed.servers : [];
  const firstServer = servers[0] && typeof servers[0] === 'object' ? (servers[0] as Record<string, unknown>) : {};
  const paths = parsed.paths && typeof parsed.paths === 'object' ? (parsed.paths as Record<string, unknown>) : {};

  const endpoints: ApiEndpointDefinition[] = [];
  const allowedMethods = ['GET', 'POST', 'PUT', 'PATCH', 'DELETE'] as const;

  for (const [pathKey, methodsObj] of Object.entries(paths)) {
    if (!methodsObj || typeof methodsObj !== 'object') continue;
    for (const [methodKey, opObj] of Object.entries(methodsObj as Record<string, unknown>)) {
      const upper = methodKey.toUpperCase();
      if (!allowedMethods.includes(upper as (typeof allowedMethods)[number])) continue;
      const op = (opObj && typeof opObj === 'object' ? opObj : {}) as Record<string, unknown>;
      endpoints.push({
        id: `ep-${endpoints.length + 1}`,
        name: typeof op.summary === 'string' && op.summary ? op.summary : `${upper} ${pathKey}`,
        method: upper as ApiEndpointDefinition['method'],
        path: pathKey,
        headersTemplate: { 'Content-Type': 'application/json' },
        queryOrBodySchema: op.requestBody ? 'JSON Request Body defined in OpenAPI' : 'Query / Path parameters',
        inputMapping: 'Map studio payload fields',
        outputMapping: 'Map JSON response',
      });
      if (endpoints.length >= 25) break;
    }
    if (endpoints.length >= 25) break;
  }

  if (endpoints.length === 0) {
    throw new Error('No valid HTTP endpoints found under paths in OpenAPI JSON.');
  }

  return {
    title: typeof info.title === 'string' ? info.title : 'Imported OpenAPI Service',
    version: typeof info.version === 'string' ? info.version : 'v1',
    baseUrl: typeof firstServer.url === 'string' ? firstServer.url : '',
    endpoints,
  };
}
