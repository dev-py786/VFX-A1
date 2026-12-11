import type {
  AgentSkill,
  AgentToolAction,
  AgentExecutionResult,
} from '../types/agent';
import type {
  ApiConnectionMetadata,
  CameraDirectionConfig,
  CameraSceneConfig,
  NativeAiProvider,
  PerformanceDirectionConfig,
  Project,
  ProjectSettings,
  PromptDetailMode,
  PromptVariation,
  ProCameraConfig,
  Shot,
  TaskRoutingRule,
} from '../types/studio';
import {
  CAMERA_MOVEMENT_CATALOG,
  DEFAULT_TASK_ROUTING,
  SHOT_TYPE_CATALOG,
  TEMPLATES_CATALOG,
} from './presets';
import {
  CINEMATIC_LOOK_CATALOG,
} from './cinematic-look-catalog';
import { AGENT_TOOL_CATALOG } from './agent-capabilities';
import {
  formatReferenceMappingText,
  getTargetDurationSec,
  normalizeProCameraConfig,
  normalizeShotsTimeline,
  resolveShotReferenceTags,
} from './studio-logic';
import { createBlankProject } from './demo-data';
import { analyzeProjectWithServer, generatePromptsWithServer, testHubConnection } from '../services/studioApi';

export interface AgentExecutionContext {
  project: Project;
  projects: Project[];
  connections: ApiConnectionMetadata[];
  modelIds: string[];
  routing: TaskRoutingRule[];
  providerKey: NativeAiProvider;
  modelName: string;
  onUpdateProject: (patch: Partial<Project>) => void;
  onCreateProject: (name?: string, description?: string, musicGenreStyle?: string) => Project;
  onSwitchProject: (projectId: string) => Project | null;
  onRenameProject: (projectId: string, name: string) => Promise<void>;
  onDuplicateProject: (projectId: string) => Promise<Project | null>;
  onToggleArchiveProject: (projectId: string) => Promise<Project | null>;
  onUpdateRouting: (routing: TaskRoutingRule[]) => Promise<void>;
  skills: AgentSkill[];
  onUpdateSkills: (skills: AgentSkill[]) => Promise<void>;
  onNavigateToStudioStep: (step: 'details' | 'assets' | 'analysis' | 'camera' | 'output') => void;
}

function record(value: unknown): Record<string, unknown> {
  return value && typeof value === 'object' && !Array.isArray(value)
    ? value as Record<string, unknown>
    : {};
}
function stringArg(args: Record<string, unknown>, key: string, fallback = ''): string {
  return typeof args[key] === 'string' ? (args[key] as string).trim() : fallback;
}
function numberArg(args: Record<string, unknown>, key: string, fallback: number): number {
  const value = Number(args[key]);
  return Number.isFinite(value) ? value : fallback;
}
function boolArg(args: Record<string, unknown>, key: string, fallback: boolean): boolean {
  return typeof args[key] === 'boolean' ? args[key] as boolean : fallback;
}
function asStringArray(value: unknown): string[] {
  return Array.isArray(value) ? value.filter((item): item is string => typeof item === 'string') : [];
}
function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}
function safeText(value: unknown, max: number, fallback = ''): string {
  return typeof value === 'string' ? value.trim().slice(0, max) : fallback;
}
function toolSuccess(summary: string, projectPatch?: Record<string, unknown>, data?: unknown): AgentExecutionResult {
  return { success: true, summary, projectPatch, data };
}
function downloadJson(name: string, data: unknown): string {
  const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = name;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1500);
  return name;
}

const VALID_TRANSITIONS = ['Hard Cut', 'Beat Cut', 'Match Cut', 'Cross Dissolve', 'Whip Pan', 'Flash Cut'] as const;
const VALID_FRAMING = ['Rule of Thirds', 'Centered', 'Symmetry', 'Dynamic Off-Center'] as const;
const VALID_HEADROOM = ['Tight', 'Standard', 'Generous'] as const;
const VALID_DOF = ['Shallow', 'Balanced', 'Deep Focus'] as const;
const VALID_LENS = ['Wide', 'Normal', 'Portrait / Telephoto'] as const;

function normalizeProjectSettingsPatch(raw: unknown, project: Project, modelIds: string[]): Partial<ProjectSettings> {
  const input = record(raw);
  const patch: Partial<ProjectSettings> = {};
  if (typeof input.durationPreset === 'number' && (Number.isInteger(input.durationPreset) && input.durationPreset >= 1 && input.durationPreset <= 30 || input.durationPreset === 45)) {
    patch.durationPreset = input.durationPreset as ProjectSettings['durationPreset'];
  } else if (input.durationPreset === 'Custom') {
    patch.durationPreset = 'Custom';
  }
  if (input.customDurationSec !== undefined) patch.customDurationSec = clamp(numberArg(input, 'customDurationSec', project.settings.customDurationSec), 1, 180);
  if (['9:16', '16:9', '1:1', '4:5', '3:4', '4:3', 'Custom'].includes(String(input.aspectRatio))) patch.aspectRatio = input.aspectRatio as ProjectSettings['aspectRatio'];
  if (input.customAspectRatio !== undefined) patch.customAspectRatio = safeText(input.customAspectRatio, 30);
  if (['High', 'Medium', 'Off'].includes(String(input.lipSyncPriority))) patch.lipSyncPriority = input.lipSyncPriority as ProjectSettings['lipSyncPriority'];
  if (['Cinematic', 'Documentary', 'Performance', 'Music Video', 'Cyberpunk', 'Vintage', 'Dreamlike', 'Minimal', 'Custom'].includes(String(input.visualStyle))) patch.visualStyle = input.visualStyle as ProjectSettings['visualStyle'];
  if (input.customVisualStyle !== undefined) patch.customVisualStyle = safeText(input.customVisualStyle, 80);
  if (['Natural', 'Low-Key', 'High-Key', 'Neon', 'Backlit', 'Practical Lights', 'Custom'].includes(String(input.lightingMood))) patch.lightingMood = input.lightingMood as ProjectSettings['lightingMood'];
  if (input.customLightingMood !== undefined) patch.customLightingMood = safeText(input.customLightingMood, 80);
  if (input.colorPaletteMode === 'Auto' || input.colorPaletteMode === 'Custom') patch.colorPaletteMode = input.colorPaletteMode;
  if (Array.isArray(input.colorPaletteHexes)) {
    patch.colorPaletteHexes = input.colorPaletteHexes
      .filter((item): item is string => typeof item === 'string' && /^#[0-9a-fA-F]{6}$/.test(item))
      .slice(0, 8);
  }
  if (['Standard', 'High', 'Very High'].includes(String(input.detailLevel))) patch.detailLevel = input.detailLevel as ProjectSettings['detailLevel'];
  if (['English', 'Persian', 'Custom'].includes(String(input.outputLanguage))) patch.outputLanguage = input.outputLanguage as ProjectSettings['outputLanguage'];
  if (input.customOutputLanguage !== undefined) patch.customOutputLanguage = safeText(input.customOutputLanguage, 60);
  if (typeof input.targetVideoModelId === 'string' && modelIds.includes(input.targetVideoModelId)) patch.targetVideoModelId = input.targetVideoModelId;
  if (input.seed === null) patch.seed = undefined;
  else if (input.seed !== undefined && Number.isFinite(Number(input.seed))) patch.seed = Math.trunc(clamp(Number(input.seed), 0, 2147483647));
  if (input.negativeConstraints !== undefined) patch.negativeConstraints = safeText(input.negativeConstraints, 2500);
  if (input.maxPromptChars !== undefined) patch.maxPromptChars = Math.trunc(clamp(numberArg(input, 'maxPromptChars', project.settings.maxPromptChars), 256, 20000));
  if (input.outputPreferences !== undefined) patch.outputPreferences = safeText(input.outputPreferences, 1500);
  return patch;
}

export async function executeAgentAction(
  action: AgentToolAction,
  context: AgentExecutionContext,
): Promise<AgentExecutionResult> {
  const args = record(action.arguments);
  const project = context.project;

  switch (action.tool) {
    case 'get_workspace_status': {
      const assets = project.assets.map((asset) => ({
        tag: asset.refTag, category: asset.category, name: asset.name, role: asset.roleLabel,
        description: asset.description ?? '', status: asset.processingStatus,
      }));
      return toolSuccess('وضعیت ورک‌اسپیس بررسی شد.', undefined, {
        project: { id: project.id, name: project.name, status: project.status, durationSec: getTargetDurationSec(project.settings), shots: project.shots.length },
        assets,
        analysis: { status: project.analysis.status, warnings: project.analysis.warnings, characterFindings: project.analysis.characterFindings.length, environmentFindings: project.analysis.environmentFindings.length, audioFindings: project.analysis.audioFindings.length, videoFindings: project.analysis.videoFindings.length },
        prompt: { ready: Boolean(project.activePromptDraft.finalPrompt), characters: project.activePromptDraft.finalPrompt.length, variations: project.activePromptDraft.variations.length },
        camera: { shotTypes: project.cameraDirection.selectedShotTypes, movements: project.cameraDirection.selectedMovements, proCameraEnabled: Boolean(project.proCamera?.enabled), cinematicLookIds: project.cinematicLook?.selectedItemIds ?? [] },
        projects: context.projects.map((item) => ({ id: item.id, name: item.name, status: item.status })),
        providers: { selected: context.providerKey, configuredConnections: context.connections.map((item) => ({ id: item.id, name: item.name, provider: item.providerKey, status: item.status })) },
      });
    }

    case 'create_project': {
      const created = context.onCreateProject(
        stringArg(args, 'name', 'Untitled Music Video'),
        stringArg(args, 'description'),
        stringArg(args, 'musicGenreStyle'),
      );
      return { success: true, summary: 'پروژه‌ی جدید ساخته شد: ' + created.name, nextProject: created };
    }

    case 'switch_project': {
      const projectId = stringArg(args, 'projectId');
      const next = context.onSwitchProject(projectId);
      if (!next) return { success: false, summary: 'پروژه‌ای با این شناسه در فهرست پروژه‌های محلی پیدا نشد.' };
      return { success: true, summary: 'پروژه‌ی فعال به «' + next.name + '» تغییر کرد.', nextProject: next };
    }

    case 'rename_project': {
      const projectId = stringArg(args, 'projectId');
      const name = stringArg(args, 'name');
      if (!projectId || !name) return { success: false, summary: 'شناسه و نام جدید پروژه الزامی است.' };
      if (name.length > 120) return { success: false, summary: 'نام پروژه بیش از حد طولانی است.' };
      await context.onRenameProject(projectId, name);
      return toolSuccess('نام پروژه به «' + name + '» تغییر کرد.');
    }

    case 'duplicate_project': {
      const projectId = stringArg(args, 'projectId', project.id);
      const duplicated = await context.onDuplicateProject(projectId);
      if (!duplicated) return { success: false, summary: 'پروژه‌ای برای کپی‌کردن پیدا نشد.' };
      return { success: true, summary: 'یک کپی مستقل از «' + duplicated.name + '» ساخته شد.', data: { projectId: duplicated.id, name: duplicated.name } };
    }

    case 'toggle_project_archive': {
      const projectId = stringArg(args, 'projectId', project.id);
      const updated = await context.onToggleArchiveProject(projectId);
      if (!updated) return { success: false, summary: 'پروژه‌ای با این شناسه پیدا نشد.' };
      return { success: true, summary: updated.status === 'Archived' ? 'پروژه بایگانی شد.' : 'پروژه از بایگانی خارج شد.', data: { projectId: updated.id, status: updated.status } };
    }

    case 'apply_template': {
      const templateId = stringArg(args, 'templateId');
      const template = TEMPLATES_CATALOG.find((item) => item.id === templateId);
      if (!template) return { success: false, summary: 'این قالب در فهرست قالب‌های برنامه وجود ندارد.' };
      const patch: Partial<Project> = {
        description: template.creativeDirectives,
        musicGenreStyle: template.musicGenreStyle,
        settings: { ...project.settings, ...template.settingsPatch },
        cameraDirection: { ...project.cameraDirection, ...template.cameraPatch },
        performanceDirection: { ...project.performanceDirection, ...template.performancePatch },
      };
      context.onUpdateProject(patch);
      return toolSuccess('قالب «' + template.nameFa + '» روی پروژه اعمال شد.', patch as Record<string, unknown>);
    }

    case 'update_project_brief': {
      const patch: Partial<Project> = {};
      if (args.name !== undefined) patch.name = safeText(args.name, 120, project.name);
      if (args.description !== undefined) patch.description = safeText(args.description, 4000);
      if (args.musicGenreStyle !== undefined) patch.musicGenreStyle = safeText(args.musicGenreStyle, 120);
      if (Object.keys(patch).length === 0) return { success: false, summary: 'هیچ فیلد قابل‌تغییری ارسال نشد.' };
      context.onUpdateProject(patch);
      return toolSuccess('مشخصات اصلی پروژه به‌روزرسانی شد.', patch as Record<string, unknown>);
    }

    case 'update_project_settings': {
      const settingsPatch = normalizeProjectSettingsPatch(args.settings, project, context.modelIds);
      if (Object.keys(settingsPatch).length === 0) return { success: false, summary: 'تنظیمات قابل‌اعتماد و معتبری برای تغییر پیدا نشد.' };
      const next = { ...project.settings, ...settingsPatch };
      const projectPatch = { settings: next };
      context.onUpdateProject(projectPatch);
      return toolSuccess('تنظیمات پروژه به‌روزرسانی شد.', projectPatch as Record<string, unknown>);
    }

    case 'update_camera_direction': {
      const camera = project.cameraDirection;
      const patch: Partial<CameraDirectionConfig> = {};
      if (typeof args.autoDirection === 'boolean') patch.autoDirection = args.autoDirection;
      if (Array.isArray(args.selectedShotTypes)) {
        const allowed = new Set(SHOT_TYPE_CATALOG.map((item) => item.id));
        patch.selectedShotTypes = [...new Set(asStringArray(args.selectedShotTypes).filter((id) => allowed.has(id as never))) ] as CameraDirectionConfig['selectedShotTypes'];
      }
      if (Array.isArray(args.selectedMovements)) {
        const allowed = new Set(CAMERA_MOVEMENT_CATALOG.map((item) => item.id));
        patch.selectedMovements = [...new Set(asStringArray(args.selectedMovements).filter((id) => allowed.has(id as never))) ] as CameraDirectionConfig['selectedMovements'];
      }
      if (isValidFraming(args.framing)) patch.framing = args.framing as CameraDirectionConfig['framing'];
      if (isValidHeadroom(args.headroom)) patch.headroom = args.headroom as CameraDirectionConfig['headroom'];
      if (isValidDepthOfField(args.depthOfField)) patch.depthOfField = args.depthOfField as CameraDirectionConfig['depthOfField'];
      if (isValidLensFeel(args.lensFeel)) patch.lensFeel = args.lensFeel as CameraDirectionConfig['lensFeel'];
      if (Object.keys(patch).length === 0) return { success: false, summary: 'هیچ تنظیم دوربین معتبری مشخص نشد.' };
      const next = { ...camera, ...patch };
      const projectPatch = { cameraDirection: next };
      context.onUpdateProject(projectPatch);
      return toolSuccess('جهت‌گیری دوربین به‌روزرسانی شد.', projectPatch as Record<string, unknown>);
    }

    case 'update_camera_scene': {
      const entries = Array.isArray(args.shots) ? args.shots.slice(0, 12).map(record) : [];
      if (entries.length === 0) return { success: false, summary: 'حداقل یک Camera Setup لازم است.' };
      const shots = entries.map((item, index) => ({
        id: 'agent-camera-' + (index + 1),
        name: safeText(item.name, 80, 'Camera Setup ' + (index + 1)),
        azimuthDeg: clamp(numberArg(item, 'azimuthDeg', 0), -180, 180),
        elevationDeg: clamp(numberArg(item, 'elevationDeg', 8), -85, 85),
        distanceM: clamp(numberArg(item, 'distanceM', 5.5), 0.5, 20),
        focalLengthMm: clamp(numberArg(item, 'focalLengthMm', 50), 18, 135),
      }));
      const scene: CameraSceneConfig = {
        shots,
        activeShotId: shots[0].id,
      };
      const projectPatch = { cameraScene: scene };
      context.onUpdateProject(projectPatch);
      return toolSuccess(shots.length + ' Camera Setup ذخیره شد.', projectPatch as Record<string, unknown>);
    }

    case 'configure_pro_camera_timeline': {
      const raw = record(args);
      const config: ProCameraConfig = normalizeProCameraConfig({
        enabled: boolArg(raw, 'enabled', true),
        durationSec: numberArg(raw, 'durationSec', project.proCamera?.durationSec ?? 4),
        fps: raw.fps === 30 || raw.fps === 60 ? raw.fps : 24,
        keyframes: Array.isArray(raw.keyframes) ? raw.keyframes.map((item, index) => {
          const frame = record(item);
          return {
            id: 'agent-key-' + (index + 1),
            frame: Math.trunc(numberArg(frame, 'frame', 0)),
            azimuthDeg: numberArg(frame, 'azimuthDeg', 0),
            elevationDeg: numberArg(frame, 'elevationDeg', 8),
            distanceM: numberArg(frame, 'distanceM', 5.5),
            focalLengthMm: numberArg(frame, 'focalLengthMm', 50),
            interpolationToNext: frame.interpolationToNext === 'linear' || frame.interpolationToNext === 'hold' ? frame.interpolationToNext : 'ease-in-out',
          };
        }) : project.proCamera?.keyframes ?? [],
      });
      const projectPatch = { proCamera: config };
      context.onUpdateProject(projectPatch);
      return toolSuccess('مسیر Pro Camera (' + config.durationSec + 's / ' + config.fps + ' FPS) ذخیره شد.', projectPatch as Record<string, unknown>);
    }

    case 'update_performance_direction': {
      const input = record(args);
      const patch: Partial<PerformanceDirectionConfig> = {};
      const enums: Array<[keyof PerformanceDirectionConfig, string[]]> = [
        ['mode', ['Auto', 'Custom', 'Off']],
        ['handMotion', ['Subtle', 'Expressive', 'Minimal', 'Auto']],
        ['headAndGaze', ['Direct Lens Contact', 'Profile / Reflective', 'Dynamic Scanning', 'Auto']],
        ['facialIntensity', ['Restrained', 'Emotional', 'Intense', 'Auto']],
        ['bodyMovement', ['Rhythmic Groove', 'High-Energy Stage', 'Still / Stoic', 'Auto']],
        ['cameraInteraction', ['Intimate Direct', 'Observational', 'Interactive Environment', 'Auto']],
      ];
      for (const [key, allowed] of enums) {
        if (typeof input[key] === 'string' && allowed.includes(input[key] as string)) (patch as Record<string, unknown>)[key] = input[key];
      }
      if (input.energyLevel !== undefined) patch.energyLevel = Math.round(clamp(numberArg(input, 'energyLevel', project.performanceDirection.energyLevel), 1, 10));
      if (typeof input.preventRoboticMotion === 'boolean') patch.preventRoboticMotion = input.preventRoboticMotion;
      if (Object.keys(patch).length === 0) return { success: false, summary: 'هیچ تنظیم اجرای معتبری مشخص نشد.' };
      const projectPatch = { performanceDirection: { ...project.performanceDirection, ...patch } };
      context.onUpdateProject(projectPatch);
      return toolSuccess('جهت‌دهی اجرای کاراکتر به‌روزرسانی شد.', projectPatch as Record<string, unknown>);
    }

    case 'set_cinematic_look': {
      const allowed = new Set(CINEMATIC_LOOK_CATALOG.map((item) => item.id));
      const selectedItemIds = [...new Set(asStringArray(args.selectedItemIds).filter((id) => allowed.has(id)))];
      const projectPatch = { cinematicLook: { version: 1 as const, selectedItemIds } };
      context.onUpdateProject(projectPatch);
      return toolSuccess(selectedItemIds.length + ' تکنیک از کتابخانه‌ی Cinematic Look انتخاب شد.', projectPatch as Record<string, unknown>);
    }

    case 'analyze_project_references': {
      const provider = (['gemini', 'openai', 'anthropic'].includes(String(args.provider)) ? args.provider : context.providerKey) as NativeAiProvider;
      const modelName = safeText(args.modelName, 100, context.modelName);
      const out = await analyzeProjectWithServer(project, provider, modelName);
      const projectPatch = { analysis: out.analysis };
      context.onUpdateProject(projectPatch);
      return toolSuccess('تحلیل رفرنس‌ها توسط ' + out.modelUsed + ' انجام شد.', projectPatch as Record<string, unknown>, out.analysis);
    }

    case 'generate_shot_plan_and_prompts': {
      const provider = (['gemini', 'openai', 'anthropic'].includes(String(args.provider)) ? args.provider : context.providerKey) as NativeAiProvider;
      const detailMode = (['short', 'standard', 'detailed'].includes(String(args.detailMode)) ? args.detailMode : project.activePromptDraft.detailMode) as PromptDetailMode;
      const modelName = safeText(args.modelName, 100, context.modelName);
      const out = await generatePromptsWithServer(project, detailMode, provider, modelName);
      const projectPatch = {
        status: 'Ready' as const,
        shots: out.shots,
        activePromptDraft: {
          detailMode,
          referenceMappingText: formatReferenceMappingText(project.assets),
          finalPrompt: out.finalPrompt,
          negativePrompt: out.negativePrompt,
          variations: out.variations,
        },
      };
      context.onUpdateProject(projectPatch);
      return toolSuccess('پرامپت و ' + out.shots.length + ' شات با ' + out.modelUsed + ' ساخته شد.', projectPatch as Record<string, unknown>);
    }

    case 'edit_shot_timeline': {
      const source = Array.isArray(args.shots) ? args.shots.slice(0, 80).map(record) : [];
      if (source.length === 0) return { success: false, summary: 'فهرست شات معتبری برای جایگزینی دریافت نشد.' };
      const allowedTypes = new Set(SHOT_TYPE_CATALOG.map((item) => item.id));
      const allowedMovements = new Set(CAMERA_MOVEMENT_CATALOG.map((item) => item.id));
      const validRefs = new Set(project.assets.filter((asset) => asset.category !== 'audio').map((asset) => asset.refTag));
      const nextShots: Shot[] = source.map((item, index) => {
        const shotType = allowedTypes.has(String(item.shotType) as never) ? String(item.shotType) as Shot['shotType'] : (project.cameraDirection.selectedShotTypes[0] ?? 'wide-shot');
        const movement = allowedMovements.has(String(item.movement) as never) ? String(item.movement) as Shot['movement'] : (project.cameraDirection.selectedMovements[0] ?? 'dolly-in');
        const referenceTags = [...new Set(asStringArray(item.referenceTags).filter((tag) => validRefs.has(tag)))];
        return {
          id: 'agent-shot-' + (index + 1) + '-' + Date.now().toString(36),
          shotNumber: index + 1,
          startSec: 0, endSec: 1,
          durationSec: clamp(numberArg(item, 'durationSec', 3), 0.5, 60),
          shotType, movement,
          subjectAndPerformance: safeText(item.subjectAndPerformance, 900, 'Cinematic performer blocking.'),
          sceneLightingFraming: safeText(item.sceneLightingFraming, 900, project.settings.lightingMood + ' cinematic lighting.'),
          musicalMotivation: safeText(item.musicalMotivation, 500, 'Follow the music phrase.'),
          transition: VALID_TRANSITIONS.includes(item.transition as never) ? item.transition as Shot['transition'] : 'Hard Cut',
          referenceTags: referenceTags.length > 0 ? referenceTags : resolveShotReferenceTags({ referenceTags: undefined }, project.assets),
        };
      });
      const shots = normalizeShotsTimeline(nextShots, getTargetDurationSec(project.settings));
      const projectPatch = { shots };
      context.onUpdateProject(projectPatch);
      return toolSuccess(shots.length + ' شات در تایم‌لاین ذخیره شد.', projectPatch as Record<string, unknown>);
    }

    case 'edit_prompt_output': {
      const draft = project.activePromptDraft;
      const patch: Partial<Project['activePromptDraft']> = {};
      if (args.finalPrompt !== undefined) patch.finalPrompt = safeText(args.finalPrompt, 24000);
      if (args.negativePrompt !== undefined) patch.negativePrompt = safeText(args.negativePrompt, 8000);
      if (['short', 'standard', 'detailed'].includes(String(args.detailMode))) patch.detailMode = args.detailMode as PromptDetailMode;
      if (Array.isArray(args.variations)) {
        const variations = args.variations.slice(0, 4).filter((item) => record(item).id && record(item).styleName && record(item).title && record(item).promptText);
        patch.variations = variations.map((item, index) => {
          const variation = record(item);
          const styles = ['Dynamic', 'Minimal', 'Emotional', 'Performance-Focused'];
          return {
            id: safeText(variation.id, 80, 'agent-variation-' + index),
            styleName: (styles.includes(String(variation.styleName)) ? variation.styleName : styles[index % 4]) as PromptVariation['styleName'],
            title: safeText(variation.title, 120),
            rationale: safeText(variation.rationale, 500),
            promptText: safeText(variation.promptText, 12000),
            negativePrompt: safeText(variation.negativePrompt, 5000, draft.negativePrompt),
          };
        });
      }
      if (Object.keys(patch).length === 0) return { success: false, summary: 'متن جدیدی برای تغییر پرامپت دریافت نشد.' };
      const projectPatch = { activePromptDraft: { ...draft, ...patch } };
      context.onUpdateProject(projectPatch);
      return toolSuccess('خروجی پرامپت به‌روزرسانی شد.', projectPatch as Record<string, unknown>);
    }

    case 'save_prompt_version': {
      if (!project.activePromptDraft.finalPrompt.trim()) return { success: false, summary: 'هنوز پرامپتی برای ذخیره وجود ندارد.' };
      const version = {
        id: 'prompt-version-' + Date.now().toString(36),
        versionNumber: project.promptVersions.length + 1,
        createdAt: new Date().toISOString(),
        label: safeText(args.label, 100, 'Saved by AI Agent'),
        detailMode: project.activePromptDraft.detailMode,
        referenceMappingText: project.activePromptDraft.referenceMappingText,
        finalPrompt: project.activePromptDraft.finalPrompt,
        negativePrompt: project.activePromptDraft.negativePrompt,
        shots: project.shots,
        variations: project.activePromptDraft.variations,
      };
      const projectPatch = { promptVersions: [...project.promptVersions, version] };
      context.onUpdateProject(projectPatch);
      return toolSuccess('نسخه‌ی ' + version.versionNumber + ' از پرامپت ذخیره شد.', projectPatch as Record<string, unknown>);
    }

    case 'export_project_bundle': {
      const safeProject = {
        ...project,
        assets: project.assets.map(({ previewDataUrl, audioBlobKey, ...asset }) => asset),
      };
      const filename = (project.name || 'vfx-project').replace(/[^a-zA-Z0-9-_]+/g, '-').slice(0, 50) + '-bundle.json';
      downloadJson(filename, safeProject);
      return toolSuccess('فایل خروجی پروژه دانلود شد: ' + filename);
    }

    case 'update_task_routing': {
      const taskType = stringArg(args, 'taskType') as TaskRoutingRule['taskType'];
      const primaryConnectionId = stringArg(args, 'primaryConnectionId');
      const fallbackConnectionId = stringArg(args, 'fallbackConnectionId');
      const validTasks = DEFAULT_TASK_ROUTING.map((item) => item.taskType);
      const ids = new Set(context.connections.map((item) => item.id));
      if (!validTasks.includes(taskType) || !ids.has(primaryConnectionId) || fallbackConnectionId && !ids.has(fallbackConnectionId)) {
        return { success: false, summary: 'نوع وظیفه یا شناسه‌ی اتصال API معتبر نیست.' };
      }
      const next = context.routing.map((rule) => rule.taskType === taskType
        ? { ...rule, primaryConnectionId, fallbackConnectionId: fallbackConnectionId || undefined }
        : rule);
      if (!next.some((rule) => rule.taskType === taskType)) {
        next.push({ taskType, label: taskType, primaryConnectionId, fallbackConnectionId: fallbackConnectionId || undefined });
      }
      await context.onUpdateRouting(next);
      return toolSuccess('مسیر ارائه‌دهنده برای ' + taskType + ' به‌روزرسانی شد.');
    }

    case 'test_api_connection': {
      const connectionId = stringArg(args, 'connectionId');
      const connection = context.connections.find((item) => item.id === connectionId);
      if (!connection) return { success: false, summary: 'اتصالی با این شناسه در API Hub وجود ندارد.' };
      const result = await testHubConnection(connection);
      return toolSuccess(connection.name + ': ' + result.message + (result.latencyMs ? ' (' + result.latencyMs + ' ms)' : ''));
    }

    case 'create_agent_skill': {
      const name = stringArg(args, 'name');
      const instructions = stringArg(args, 'instructions');
      if (!name || !instructions) return { success: false, summary: 'نام و دستورهای Skill الزامی هستند.' };
      const skill: AgentSkill = {
        id: 'skill-' + Date.now().toString(36),
        name: name.slice(0, 100),
        description: stringArg(args, 'description').slice(0, 500),
        instructions: instructions.slice(0, 2500),
        toolIds: [...new Set(asStringArray(args.toolIds).filter((id) => AGENT_TOOL_CATALOG.some((tool) => tool.id === id)))].slice(0, 24),
        enabled: true,
        builtIn: false,
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      };
      const skills = [...context.skills, skill].slice(0, 40);
      await context.onUpdateSkills(skills);
      return { success: true, summary: 'Skill «' + skill.name + '» ساخته و ذخیره شد.', skills };
    }

    case 'navigate_to_studio_step': {
      const step = stringArg(args, 'step');
      if (!['details', 'assets', 'analysis', 'camera', 'output'].includes(step)) {
        return { success: false, summary: 'مرحله‌ی درخواستی معتبر نیست.' };
      }
      context.onNavigateToStudioStep(step as 'details' | 'assets' | 'analysis' | 'camera' | 'output');
      return toolSuccess('مرحله‌ی ' + step + ' باز شد.');
    }

    default:
      return { success: false, summary: 'این ابزار در نسخه‌ی فعلی Agent فعال نیست: ' + action.tool };
  }
}

function isValidFraming(value: unknown): value is CameraDirectionConfig['framing'] {
  return typeof value === 'string' && VALID_FRAMING_VALUES.includes(value as never);
}
const VALID_FRAMING_VALUES = ['Rule of Thirds', 'Centered', 'Symmetry', 'Dynamic Off-Center'];
function isValidHeadroom(value: unknown): value is CameraDirectionConfig['headroom'] {
  return typeof value === 'string' && ['Tight', 'Standard', 'Generous'].includes(value);
}
function isValidDepthOfField(value: unknown): value is CameraDirectionConfig['depthOfField'] {
  return typeof value === 'string' && ['Shallow', 'Balanced', 'Deep Focus'].includes(value);
}
function isValidLensFeel(value: unknown): value is CameraDirectionConfig['lensFeel'] {
  return typeof value === 'string' && ['Wide', 'Normal', 'Portrait / Telephoto'].includes(value);
}
