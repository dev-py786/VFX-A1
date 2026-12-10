import type { Asset, Project, Shot } from '../types/studio';
import { DEFAULT_PROJECT_SETTINGS } from './presets';
import { assembleFinalPrompt, buildNegativePrompt, createDefaultProCameraConfig, formatReferenceMappingText, normalizeShotsTimeline } from './studio-logic';

/**
 * Generates a lightweight self-contained SVG data URL for Demo Mode visual references
 * so Demo Mode has zero external image host dependencies and zero broken images.
 */
function svgDataUrl(svg: string): string {
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
}

const DEMO_CHAR_1_SVG = svgDataUrl(`
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 360 440">
  <defs>
    <linearGradient id="bg1" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0%" stop-color="#171426"/>
      <stop offset="100%" stop-color="#090a0f"/>
    </linearGradient>
    <radialGradient id="rim1" cx="0.72" cy="0.3" r="0.6">
      <stop offset="0%" stop-color="#a855f7" stop-opacity="0.55"/>
      <stop offset="100%" stop-color="#090a0f" stop-opacity="0"/>
    </radialGradient>
  </defs>
  <rect width="360" height="440" fill="url(#bg1)"/>
  <rect width="360" height="440" fill="url(#rim1)"/>
  <path d="M85 440 C95 340, 125 305, 180 305 C235 305, 265 340, 275 440 Z" fill="#1e1f2c" stroke="#7c3aed" stroke-opacity="0.4" stroke-width="1.5"/>
  <path d="M150 305 L180 360 L210 305" fill="none" stroke="#c084fc" stroke-opacity="0.6" stroke-width="2"/>
  <rect x="160" y="255" width="40" height="58" rx="14" fill="#d6b39b"/>
  <ellipse cx="180" cy="190" rx="58" ry="74" fill="#e5c3ab"/>
  <path d="M120 175 C120 105, 240 105, 240 175 C238 140, 210 125, 180 128 C150 125, 122 140, 120 175 Z" fill="#16141f"/>
  <ellipse cx="158" cy="184" rx="7" ry="4.5" fill="#18181b"/>
  <ellipse cx="202" cy="184" rx="7" ry="4.5" fill="#18181b"/>
  <path d="M162 226 Q180 236 198 226" fill="none" stroke="#8c4a46" stroke-width="3" stroke-linecap="round"/>
  <text x="18" y="34" fill="#c4b5fd" font-family="sans-serif" font-size="13" font-weight="600">DEMO CHARACTER · FRONT CU</text>
</svg>
`);

const DEMO_CHAR_2_SVG = svgDataUrl(`
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 360 440">
  <defs>
    <linearGradient id="bg2" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0%" stop-color="#111827"/>
      <stop offset="100%" stop-color="#090a0f"/>
    </linearGradient>
  </defs>
  <rect width="360" height="440" fill="url(#bg2)"/>
  <circle cx="255" cy="120" r="95" fill="#8b5cf6" fill-opacity="0.16"/>
  <path d="M100 440 L125 290 L225 290 L250 440 Z" fill="#181b28" stroke="#a855f7" stroke-opacity="0.45"/>
  <circle cx="176" cy="185" r="56" fill="#debba3"/>
  <path d="M126 168 C135 112, 224 114, 228 174 L216 145 L145 148 Z" fill="#14131c"/>
  <rect x="196" y="182" width="16" height="6" rx="2" fill="#27272a"/>
  <path d="M190 218 L210 219" stroke="#8c4a46" stroke-width="3" stroke-linecap="round"/>
  <text x="18" y="34" fill="#c4b5fd" font-family="sans-serif" font-size="13" font-weight="600">DEMO CHARACTER · SIDE PROFILE</text>
</svg>
`);

const DEMO_ENV_1_SVG = svgDataUrl(`
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 480 280">
  <defs>
    <linearGradient id="sky" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0%" stop-color="#0b0d17"/>
      <stop offset="65%" stop-color="#1e1b38"/>
      <stop offset="100%" stop-color="#11131b"/>
    </linearGradient>
  </defs>
  <rect width="480" height="280" fill="url(#sky)"/>
  <rect x="28" y="42" width="90" height="175" fill="#121420" stroke="#312e81" stroke-opacity="0.5"/>
  <rect x="145" y="24" width="110" height="193" fill="#0f111a" stroke="#6d28d9" stroke-opacity="0.45"/>
  <rect x="295" y="58" width="145" height="159" fill="#141724" stroke="#4c1d95" stroke-opacity="0.45"/>
  <rect x="0" y="216" width="480" height="64" fill="#0a0b10"/>
  <ellipse cx="240" cy="242" rx="140" ry="12" fill="#8b5cf6" fill-opacity="0.22"/>
  <line x1="168" y1="70" x2="168" y2="190" stroke="#a855f7" stroke-width="3" stroke-opacity="0.75"/>
  <line x1="330" y1="90" x2="330" y2="195" stroke="#38bdf8" stroke-width="2" stroke-opacity="0.55"/>
  <text x="18" y="30" fill="#c4b5fd" font-family="sans-serif" font-size="13" font-weight="600">DEMO ENVIRONMENT · WET NEON ALLEY</text>
</svg>
`);

export function createBlankProject(ownerId = 'local-user'): Project {
  const now = new Date().toISOString();
  const id = `proj-${Date.now().toString(36)}`;
  return {
    id,
    ownerId,
    name: 'Untitled Music Video',
    description: '',
    musicGenreStyle: 'Cinematic Pop / R&B',
    status: 'Draft',
    createdAt: now,
    updatedAt: now,
    isDemo: false,
    assets: [],
    cameraDirection: {
      autoDirection: true,
      selectedShotTypes: ['wide-shot', 'medium-close-up', 'close-up'],
      selectedMovements: ['dolly-in', 'gimbal'],
      framing: 'Rule of Thirds',
      headroom: 'Standard',
      depthOfField: 'Shallow',
      lensFeel: 'Portrait / Telephoto',
    },
    cameraScene: {
      shots: [{ id: 'camera-front', name: 'Front / 50mm', azimuthDeg: 0, elevationDeg: 8, distanceM: 5.5, focalLengthMm: 50 }],
      activeShotId: 'camera-front',
    },
    proCamera: createDefaultProCameraConfig(),
    cinematicLook: { version: 1, selectedItemIds: [] },
    performanceDirection: {
      mode: 'Auto',
      handMotion: 'Auto',
      headAndGaze: 'Auto',
      facialIntensity: 'Auto',
      bodyMovement: 'Auto',
      cameraInteraction: 'Auto',
      energyLevel: 6,
      preventRoboticMotion: true,
    },
    settings: { ...DEFAULT_PROJECT_SETTINGS },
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
}

export function createDemoProject(ownerId = 'local-user'): Project {
  const now = new Date().toISOString();
  const id = `proj-demo-${Date.now().toString(36)}`;

  const demoAssets: Asset[] = [
    {
      id: 'demo-asset-audio-1',
      projectId: id,
      category: 'audio',
      refTag: '@audio1',
      name: 'Velvet_Midnight_Demo_Master.wav',
      mimeType: 'audio/wav',
      sizeBytes: 264644,
      durationSec: 15,
      waveformPeaks: [
        0.22, 0.34, 0.28, 0.45, 0.52, 0.38, 0.65, 0.78, 0.61, 0.49, 0.72, 0.88,
        0.95, 0.84, 0.76, 0.91, 0.68, 0.54, 0.42, 0.59, 0.81, 0.93, 0.77, 0.48,
      ],
      roleLabel: 'Demo Master Track (Synthetic Preview)',
      description: 'Synthesized 15s demo waveform with verse build (0-6s) and chorus lift (6-15s).',
      processingStatus: 'ready',
      isDemo: true,
    },
    {
      id: 'demo-asset-char-1',
      projectId: id,
      category: 'character',
      refTag: '@image1',
      name: 'Lead_Artist_Front_CU_Demo.svg',
      mimeType: 'image/svg+xml',
      sizeBytes: 4200,
      previewDataUrl: DEMO_CHAR_1_SVG,
      roleLabel: 'Lead Vocalist Front Close-Up',
      shotFramingNote: 'Front-facing head & shoulders under cool violet rim light',
      characterGuidance: {
        face: 'Defined jawline, expressive eyes (from reference illustration)',
        hair: 'Dark swept short hair',
        clothing: 'Structured dark charcoal jacket',
        accessories: 'Subtle violet collar trim',
        tattoosOrMarks: 'None observed',
        fixedIdentityTraits: 'Consistent facial structure and charcoal jacket across all cuts',
      },
      processingStatus: 'ready',
      isDemo: true,
    },
    {
      id: 'demo-asset-char-2',
      projectId: id,
      category: 'character',
      refTag: '@image2',
      name: 'Lead_Artist_Profile_Demo.svg',
      mimeType: 'image/svg+xml',
      sizeBytes: 3800,
      previewDataUrl: DEMO_CHAR_2_SVG,
      roleLabel: 'Lead Vocalist Side Profile',
      shotFramingNote: '90-degree silhouette angle for verse transition',
      characterGuidance: {
        face: 'Matching jawline and brow profile',
        hair: 'Dark swept short hair',
        clothing: 'Same structured dark charcoal jacket',
        accessories: 'None added',
        tattoosOrMarks: 'None observed',
        fixedIdentityTraits: 'Identical silhouette and lighting continuity',
      },
      processingStatus: 'ready',
      isDemo: true,
    },
    {
      id: 'demo-asset-env-1',
      projectId: id,
      category: 'environment',
      refTag: '@image3',
      name: 'Rainy_Violet_Alley_Demo.svg',
      mimeType: 'image/svg+xml',
      sizeBytes: 4600,
      previewDataUrl: DEMO_ENV_1_SVG,
      roleLabel: 'Rainy Nocturnal Urban Alley',
      environmentGuidance: {
        spaceType: 'Narrow urban alley with brutalist concrete walls',
        timeOfDay: 'Midnight',
        weather: 'Post-rain wet asphalt reflections',
        colorPalette: 'Obsidian charcoal, violet vertical neon strip, muted cyan spill',
        lighting: 'Low-key backlighting with vertical practical neon tube',
        keyElements: 'Wet pavement reflections, vertical purple light bar, moody haze',
      },
      processingStatus: 'ready',
      isDemo: true,
    },
  ];

  const demoShots: Shot[] = normalizeShotsTimeline(
    [
      {
        id: 'demo-shot-1',
        shotNumber: 1,
        startSec: 0,
        endSec: 4,
        durationSec: 4,
        shotType: 'wide-shot',
        movement: 'dolly-in',
        subjectAndPerformance: 'Artist (@image1) stands centered in wet neon alley (@image3), slow breath before first vocal line.',
        sceneLightingFraming: 'Low-key vertical violet backlight, wet pavement reflection, generous headroom.',
        musicalMotivation: 'Atmospheric intro pad before beat entry (estimated).',
        transition: 'Hard Cut',
      },
      {
        id: 'demo-shot-2',
        shotNumber: 2,
        startSec: 4,
        endSec: 8.5,
        durationSec: 4.5,
        shotType: 'side-profile',
        movement: 'orbit',
        subjectAndPerformance: 'Side profile (@image2) turning toward lens as verse vocal begins with subtle hand gesture.',
        sceneLightingFraming: 'Shallow depth of field, cool cyan rim separation against dark alley.',
        musicalMotivation: 'Vocal verse entry and rhythmic pulse build.',
        transition: 'Match Cut',
      },
      {
        id: 'demo-shot-3',
        shotNumber: 3,
        startSec: 8.5,
        endSec: 15,
        durationSec: 6.5,
        shotType: 'close-up',
        movement: 'push-in',
        subjectAndPerformance: 'Intimate vocal close-up (@image1) with clear mouth visibility and emotional chorus lip-sync delivery.',
        sceneLightingFraming: 'Portrait lens feel, soft key light on eyes, vertical purple bokeh behind shoulders.',
        musicalMotivation: 'Chorus energy lift requiring strong eye-to-lens vocal presence.',
        transition: 'Beat Cut',
      },
    ],
    15,
  );

  const project: Project = {
    id,
    ownerId,
    name: 'Velvet Midnight (Demo Project)',
    description: 'Sample 15-second dark cinematic R&B performance sequence demonstrating real reference mapping and contiguous shot planning.',
    musicGenreStyle: 'Dark Synth R&B',
    status: 'Ready',
    createdAt: now,
    updatedAt: now,
    isDemo: true,
    assets: demoAssets,
    cameraDirection: {
      autoDirection: false,
      selectedShotTypes: ['wide-shot', 'side-profile', 'close-up'],
      selectedMovements: ['dolly-in', 'orbit', 'push-in'],
      framing: 'Rule of Thirds',
      headroom: 'Standard',
      depthOfField: 'Shallow',
      lensFeel: 'Portrait / Telephoto',
    },
    cameraScene: {
      shots: [
        { id: 'demo-camera-wide', name: 'Wide / 24mm', azimuthDeg: 0, elevationDeg: 7, distanceM: 8.5, focalLengthMm: 24 },
        { id: 'demo-camera-profile', name: 'Profile / 85mm', azimuthDeg: 88, elevationDeg: 3, distanceM: 4.7, focalLengthMm: 85 },
        { id: 'demo-camera-low', name: 'Low angle / 35mm', azimuthDeg: 28, elevationDeg: -8, distanceM: 5.7, focalLengthMm: 35 },
      ],
      activeShotId: 'demo-camera-wide',
    },
    performanceDirection: {
      mode: 'Custom',
      handMotion: 'Subtle',
      headAndGaze: 'Direct Lens Contact',
      facialIntensity: 'Emotional',
      bodyMovement: 'Rhythmic Groove',
      cameraInteraction: 'Intimate Direct',
      energyLevel: 7,
      preventRoboticMotion: true,
    },
    settings: {
      ...DEFAULT_PROJECT_SETTINGS,
      durationPreset: 15,
      aspectRatio: '16:9',
      lipSyncPriority: 'High',
      visualStyle: 'Cinematic',
      lightingMood: 'Neon',
    },
    analysis: {
      status: 'succeeded',
      analyzedAt: now,
      providerUsed: 'Demo Seed Baseline (Run AI Analysis for live Gemini check)',
      modelUsed: 'demo-baseline',
      warnings: [
        'Demo Mode active: BPM and vocal timestamps are labeled as estimated demo values until you upload your own audio and run Gemini AI Analysis.',
      ],
      characterFindings: [
        {
          id: 'cf-1',
          label: 'Observed Wardrobe & Palette (@image1, @image2)',
          value: 'Structured dark charcoal jacket with violet collar accent; no tattoos visible in reference.',
          source: 'extracted',
          confidence: 'medium',
          editable: true,
        },
        {
          id: 'cf-2',
          label: 'Identity Anchor Rule',
          value: 'Maintain front-facing jaw/eye geometry from @image1 and profile silhouette from @image2.',
          source: 'user_override',
          confidence: 'high',
          editable: true,
        },
      ],
      environmentFindings: [
        {
          id: 'ef-1',
          label: 'Location & Atmosphere (@image3)',
          value: 'Midnight wet-asphalt urban alley illuminated by vertical purple practical light and cyan spill.',
          source: 'extracted',
          confidence: 'high',
          editable: true,
        },
      ],
      audioFindings: [
        {
          id: 'af-1',
          label: 'Tempo & Energy Curve (@audio1)',
          value: 'Estimated ~92 BPM nocturnal groove; low-energy intro (0-4s), vocal verse (4-8.5s), chorus swell (8.5-15s).',
          source: 'model_inference',
          confidence: 'estimated',
          editable: true,
        },
      ],
      videoFindings: [],
    },
    shots: demoShots,
    promptVersions: [],
    activePromptDraft: {
      detailMode: 'standard',
      referenceMappingText: formatReferenceMappingText(demoAssets),
      finalPrompt: '',
      negativePrompt: '',
      variations: [],
    },
  };

  project.activePromptDraft.finalPrompt = assembleFinalPrompt(project, 'standard');
  project.activePromptDraft.negativePrompt = buildNegativePrompt(project);
  project.activePromptDraft.variations = [
    {
      id: 'demo-var-dynamic',
      styleName: 'Dynamic',
      title: 'Dynamic Beat-Synced Cut',
      rationale: 'Emphasizes orbital movement and tighter chorus transition momentum.',
      promptText: `${project.activePromptDraft.referenceMappingText}\n\n[DYNAMIC VARIATION] Drive energetic camera transitions between @image3 wide depth and @image1 tight vocal delivery synced to @audio1 percussion transients.`,
      negativePrompt: project.activePromptDraft.negativePrompt,
    },
    {
      id: 'demo-var-minimal',
      styleName: 'Minimal',
      title: 'Minimal Locked-Off Frame',
      rationale: 'Reduces camera travel so facial performance and neon rim light dominate.',
      promptText: `${project.activePromptDraft.referenceMappingText}\n\n[MINIMAL VARIATION] Hold restrained push-in framing on @image1 inside @image3, letting subtle shadow and vocal breath carry the 15s arc of @audio1.`,
      negativePrompt: project.activePromptDraft.negativePrompt,
    },
    {
      id: 'demo-var-emotional',
      styleName: 'Emotional',
      title: 'Intimate Emotional Vocal',
      rationale: 'Prioritizes shallow depth of field and unobstructed lip-sync close-ups.',
      promptText: `${project.activePromptDraft.referenceMappingText}\n\n[EMOTIONAL VARIATION] Stay close to @image1 and @image2 with soft portrait bokeh over @image3, focusing on nuanced eye contact and natural vocal cadence with @audio1.`,
      negativePrompt: project.activePromptDraft.negativePrompt,
    },
  ];

  return project;
}
