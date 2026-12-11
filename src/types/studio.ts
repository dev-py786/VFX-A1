export type UiLanguage = 'en' | 'fa';
export type ThemeMode = 'dark' | 'light' | 'system';
export type UserRole = 'admin' | 'user';
export type NativeAiProvider = 'gemini' | 'openai' | 'anthropic';

export interface UserProfile {
  id: string;
  displayName: string;
  email: string;
  role: UserRole;
  authMode: 'local_browser';
}

export type ProjectStatus = 'Draft' | 'Analyzing' | 'Ready' | 'Error' | 'Archived';

export type AssetCategory = 'audio' | 'character' | 'environment' | 'video';

export type AssetProcessingStatus = 'pending' | 'ready' | 'analyzing' | 'analyzed' | 'error';

export type VideoReferenceUsage =
  | 'Cinematography Style'
  | 'Edit Rhythm'
  | 'Camera Movement'
  | 'Visual Mood';

export interface CharacterGuidance {
  face: string;
  hair: string;
  clothing: string;
  accessories: string;
  tattoosOrMarks: string;
  fixedIdentityTraits: string;
}

export interface EnvironmentGuidance {
  spaceType: string;
  timeOfDay: string;
  weather: string;
  colorPalette: string;
  lighting: string;
  keyElements: string;
}

export interface Asset {
  id: string;
  projectId: string;
  category: AssetCategory;
  refTag: string; // e.g., @image1, @audio1, @video1
  name: string;
  mimeType: string;
  sizeBytes: number;
  durationSec?: number;
  previewDataUrl?: string; // Data URL for images / extracted keyframes
  audioBlobKey?: string; // IndexedDB key for binary audio/video
  waveformPeaks?: number[];
  extractedFrames?: string[]; // Keyframe data URLs for video reference fallback
  roleLabel: string; // e.g., "Lead Singer Close-Up", "Neon Alleyway"
  shotFramingNote?: string;
  description?: string;
  videoUsage?: VideoReferenceUsage;
  characterGuidance?: CharacterGuidance;
  environmentGuidance?: EnvironmentGuidance;
  processingStatus: AssetProcessingStatus;
  errorMessage?: string;
  isDemo?: boolean;
}

export interface AssetReference {
  refTag: string;
  assetId: string;
  category: AssetCategory;
  mappingLabel: string;
  roleDescription: string;
}

export type ShotTypeId =
  | 'extreme-close-up'
  | 'close-up'
  | 'medium-close-up'
  | 'medium-shot'
  | 'medium-full-shot'
  | 'full-shot'
  | 'wide-shot'
  | 'extreme-wide-shot'
  | 'low-angle'
  | 'high-angle'
  | 'eye-level'
  | 'birds-eye'
  | 'worms-eye'
  | 'side-profile'
  | 'over-the-shoulder'
  | 'pov'
  | 'dutch-angle';

export type CameraMovementId =
  | 'static'
  | 'pan-left'
  | 'pan-right'
  | 'tilt-up'
  | 'tilt-down'
  | 'dolly-in'
  | 'dolly-out'
  | 'push-in'
  | 'pull-back'
  | 'tracking'
  | 'orbit'
  | 'rotation-360'
  | 'crane-jib'
  | 'pedestal-up'
  | 'pedestal-down'
  | 'handheld'
  | 'gimbal'
  | 'whip-pan'
  | 'zoom-in'
  | 'zoom-out'
  | 'rack-focus'
  | 'gimbal-tracking'
  | 'handheld-shake'
  | 'fpv-fly-through'
  | 'low-angle-tracking'
  | 'parallax-slide';

export type FramingComposition = 'Rule of Thirds' | 'Centered' | 'Symmetry' | 'Dynamic Off-Center';
export type HeadroomStyle = 'Tight' | 'Standard' | 'Generous';
export type DepthOfFieldStyle = 'Shallow' | 'Balanced' | 'Deep Focus';
export type LensFeel = 'Wide' | 'Normal' | 'Portrait / Telephoto';

export interface CameraDirectionConfig {
  autoDirection: boolean;
  selectedShotTypes: ShotTypeId[];
  selectedMovements: CameraMovementId[];
  framing: FramingComposition;
  headroom: HeadroomStyle;
  depthOfField: DepthOfFieldStyle;
  lensFeel: LensFeel;
}

export interface CameraSceneShotConfig {
  id: string;
  name: string;
  azimuthDeg: number;
  elevationDeg: number;
  distanceM: number;
  focalLengthMm: number;
}

export interface CameraSceneConfig {
  shots: CameraSceneShotConfig[];
  activeShotId: string;
  previewImageDataUrl?: string;
}

export type ProCameraInterpolation = 'linear' | 'ease-in-out' | 'hold';

export interface ProCameraKeyframe {
  id: string;
  /** Zero-based frame index within the selected clip. */
  frame: number;
  azimuthDeg: number;
  elevationDeg: number;
  distanceM: number;
  focalLengthMm: number;
  interpolationToNext: ProCameraInterpolation;
}

export interface ProCameraConfig {
  enabled: boolean;
  durationSec: number;
  fps: 24 | 30 | 60;
  keyframes: ProCameraKeyframe[];
}

export type PerformanceMode = 'Auto' | 'Custom' | 'Off';

export interface PerformanceDirectionConfig {
  mode: PerformanceMode;
  handMotion: 'Subtle' | 'Expressive' | 'Minimal' | 'Auto';
  headAndGaze: 'Direct Lens Contact' | 'Profile / Reflective' | 'Dynamic Scanning' | 'Auto';
  facialIntensity: 'Restrained' | 'Emotional' | 'Intense' | 'Auto';
  bodyMovement: 'Rhythmic Groove' | 'High-Energy Stage' | 'Still / Stoic' | 'Auto';
  cameraInteraction: 'Intimate Direct' | 'Observational' | 'Interactive Environment' | 'Auto';
  energyLevel: number; // 1-10
  preventRoboticMotion: boolean;
}

export type LipSyncPriority = 'High' | 'Medium' | 'Off';

export type VideoDurationPreset = 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9 | 10 | 11 | 12 | 13 | 14 | 15 | 16 | 17 | 18 | 19 | 20 | 21 | 22 | 23 | 24 | 25 | 26 | 27 | 28 | 29 | 30 | 45 | 'Custom';
export type AspectRatioOption = '9:16' | '16:9' | '1:1' | '4:5' | '3:4' | '4:3' | 'Custom';
export type VisualStyleOption =
  | 'Cinematic'
  | 'Documentary'
  | 'Performance'
  | 'Music Video'
  | 'Cyberpunk'
  | 'Vintage'
  | 'Dreamlike'
  | 'Minimal'
  | 'Custom';

export type LightingMoodOption =
  | 'Natural'
  | 'Low-Key'
  | 'High-Key'
  | 'Neon'
  | 'Backlit'
  | 'Practical Lights'
  | 'Custom';

export type DetailLevelOption = 'Standard' | 'High' | 'Very High';
export type OutputLanguageOption = 'English' | 'Persian' | 'Custom';

export interface ProjectSettings {
  durationPreset: VideoDurationPreset;
  customDurationSec: number;
  aspectRatio: AspectRatioOption;
  customAspectRatio: string;
  lipSyncPriority: LipSyncPriority;
  visualStyle: VisualStyleOption;
  customVisualStyle: string;
  lightingMood: LightingMoodOption;
  customLightingMood: string;
  colorPaletteMode: 'Auto' | 'Custom';
  colorPaletteHexes: string[];
  detailLevel: DetailLevelOption;
  outputLanguage: OutputLanguageOption;
  customOutputLanguage: string;
  targetVideoModelId: string;
  seed?: number;
  negativeConstraints: string;
  maxPromptChars: number;
  outputPreferences: string;
}

export type FindingSource = 'extracted' | 'model_inference' | 'user_override';
export type FindingConfidence = 'high' | 'medium' | 'estimated' | 'unverified';

export interface AnalysisField {
  id: string;
  label: string;
  value: string;
  source: FindingSource;
  confidence: FindingConfidence;
  editable: boolean;
}

export interface AnalysisResult {
  status: 'idle' | 'queued' | 'running' | 'succeeded' | 'failed';
  analyzedAt?: string;
  providerUsed?: string;
  modelUsed?: string;
  errorMessage?: string;
  warnings: string[];
  characterFindings: AnalysisField[];
  environmentFindings: AnalysisField[];
  audioFindings: AnalysisField[];
  videoFindings: AnalysisField[];
}

export type CutTransitionType =
  | 'Hard Cut'
  | 'Beat Cut'
  | 'Match Cut'
  | 'Cross Dissolve'
  | 'Whip Pan'
  | 'Flash Cut';

export interface Shot {
  id: string;
  shotNumber: number;
  startSec: number;
  endSec: number;
  durationSec: number;
  shotType: ShotTypeId;
  movement: CameraMovementId;
  subjectAndPerformance: string;
  sceneLightingFraming: string;
  musicalMotivation: string;
  transition: CutTransitionType;
  /** Exact uploaded visual asset tags used by this shot. Optional for legacy projects. */
  referenceTags?: string[];
}

export type PromptDetailMode = 'short' | 'standard' | 'detailed';

export interface PromptVariation {
  id: string;
  styleName: 'Dynamic' | 'Minimal' | 'Emotional' | 'Performance-Focused';
  title: string;
  rationale: string;
  promptText: string;
  negativePrompt: string;
}

export interface PromptVersion {
  id: string;
  versionNumber: number;
  createdAt: string;
  label: string;
  detailMode: PromptDetailMode;
  referenceMappingText: string;
  finalPrompt: string;
  negativePrompt: string;
  shots: Shot[];
  variations: PromptVariation[];
  isDemo?: boolean;
}

export type CinematicLookCategoryId = 'lighting' | 'lenses' | 'diffusion' | 'refraction' | 'motion' | 'film';

export interface CinematicLookConfig { version: 1; selectedItemIds: string[]; }

export interface Project {
  id: string;
  ownerId: string;
  name: string;
  description: string;
  musicGenreStyle: string;
  status: ProjectStatus;
  createdAt: string;
  updatedAt: string;
  isDemo: boolean;
  assets: Asset[];
  cameraDirection: CameraDirectionConfig;
  cameraScene?: CameraSceneConfig;
  /** Optional for backwards compatibility with projects created before Pro Camera. */
  proCamera?: ProCameraConfig;
  /** Optional for projects created before Cinematic Look Library. */
  cinematicLook?: CinematicLookConfig;
  performanceDirection: PerformanceDirectionConfig;
  settings: ProjectSettings;
  analysis: AnalysisResult;
  shots: Shot[];
  promptVersions: PromptVersion[];
  activePromptDraft: {
    detailMode: PromptDetailMode;
    referenceMappingText: string;
    finalPrompt: string;
    negativePrompt: string;
    variations: PromptVariation[];
  };
}

export interface Template {
  id: string;
  name: string;
  nameFa: string;
  category: string;
  description: string;
  descriptionFa: string;
  musicGenreStyle: string;
  settingsPatch: Partial<ProjectSettings>;
  cameraPatch: Partial<CameraDirectionConfig>;
  performancePatch: Partial<PerformanceDirectionConfig>;
  creativeDirectives: string;
}

export type ProviderCategory =
  | 'LLM / Text Generation'
  | 'Image Understanding'
  | 'Audio Understanding'
  | 'Video Understanding'
  | 'Transcription'
  | 'Alignment / Lip Sync'
  | 'Video Generation'
  | 'Storage'
  | 'Authentication'
  | 'Custom REST API';

export type ApiProtocol = 'REST/JSON' | 'GraphQL' | 'WebSocket' | 'Webhook';

export type AuthMethod =
  | 'Secret Reference'
  | 'Bearer Token'
  | 'API Key Header'
  | 'OAuth2'
  | 'None';

export type ConnectionHealthStatus = 'Healthy' | 'Warning' | 'Error' | 'Unconfigured';

export interface ProviderModel {
  id: string;
  providerId: string;
  modelId: string;
  displayName: string;
  supportedInputs: ('text' | 'image' | 'audio' | 'video')[];
  outputType: string;
  maxPromptChars: number;
  maxFileSizeMb: number;
  maxDurationSec?: number;
  supportsJson: boolean;
  supportsSeed: boolean;
  supportsNegativePromptField: boolean;
  enabled: boolean;
  notes: string;
}

export interface ApiEndpointDefinition {
  id: string;
  name: string;
  method: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';
  path: string;
  headersTemplate: Record<string, string>;
  queryOrBodySchema: string;
  inputMapping: string;
  outputMapping: string;
}

export interface ApiConnectionMetadata {
  id: string;
  name: string;
  description: string;
  category: ProviderCategory;
  providerKey: string;
  protocol: ApiProtocol;
  protocolEnabled: boolean;
  baseUrl: string;
  apiVersion: string;
  modelName: string;
  authMethod: AuthMethod;
  secretEnvVarName: string; // e.g., GEMINI_API_KEY (name only, never value!)
  secretConfiguredOnServer?: boolean;
  timeoutMs: number;
  retryCount: number;
  rateLimitRpm: number;
  status: ConnectionHealthStatus;
  lastTestedAt?: string;
  lastTestMessage?: string;
  lastLatencyMs?: number;
  endpoints: ApiEndpointDefinition[];
  isBuiltIn?: boolean;
}

export interface TaskRoutingRule {
  taskType:
    | 'image_analysis'
    | 'audio_analysis'
    | 'video_analysis'
    | 'prompt_generation'
    | 'variations_generation'
    | 'lip_sync_alignment';
  label: string;
  primaryConnectionId: string;
  fallbackConnectionId?: string;
}

export interface ApiRequestLog {
  id: string;
  eventId: string;
  timestamp: string;
  providerName: string;
  taskType: string;
  durationMs: number;
  status: 'succeeded' | 'failed';
  message: string;
}

export interface AppSettings {
  uiLanguage: UiLanguage;
  theme: ThemeMode;
  defaultOutputLanguage: OutputLanguageOption;
  defaultDurationPreset: VideoDurationPreset;
  defaultAspectRatio: AspectRatioOption;
  defaultDetailLevel: DetailLevelOption;
  defaultLipSyncPriority: LipSyncPriority;
  autoDeleteLocalMediaOnProjectDelete: boolean;
  activeRolePreview: UserRole;
}
