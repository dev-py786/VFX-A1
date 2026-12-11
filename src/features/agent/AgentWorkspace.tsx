import { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  ArrowUp,
  Bot,
  BookOpen,
  CheckCircle2,
  ImagePlus,
  Loader2,
  MessageSquarePlus,
  Music2,
  Plus,
  ShieldCheck,
  Trash2,
  Video,
  X,
} from 'lucide-react';
import type { AgentChatMessage, AgentSkill, AgentActionResult } from '../../types/agent';
import type {
  ApiConnectionMetadata,
  AssetCategory,
  NativeAiProvider,
  Project,
  ProviderModel,
  TaskRoutingRule,
} from '../../types/studio';
import {
  loadAgentSession,
  loadAgentSkills,
  saveAgentSession,
  saveAgentSkills,
} from '../../lib/indexeddb';
import { requestAgentTurn } from '../../services/agentApi';
import { executeAgentAction, type AgentExecutionContext } from '../../lib/agent-executor';
import { createAgentUploadedAsset } from '../../lib/agent-media';
import { reassignAssetRefTags, formatReferenceMappingText } from '../../lib/studio-logic';
import { TEMPLATES_CATALOG, SHOT_TYPE_CATALOG, CAMERA_MOVEMENT_CATALOG } from '../../lib/presets';
import { CINEMATIC_LOOK_CATALOG } from '../../lib/cinematic-look-catalog';
import { AGENT_TOOL_CATALOG, AGENT_TOOL_BY_ID } from '../../lib/agent-capabilities';

interface AgentWorkspaceProps {
  project: Project;
  projects: Project[];
  models: ProviderModel[];
  connections: ApiConnectionMetadata[];
  routing: TaskRoutingRule[];
  providerKey: NativeAiProvider;
  providerName: string;
  modelName: string;
  providerAvailability: Record<NativeAiProvider, boolean>;
  onUpdateProject: (patch: Partial<Project>) => void;
  onCreateProject: (name?: string, description?: string, musicGenreStyle?: string) => Project;
  onSwitchProject: (projectId: string) => Project | null;
  onRenameProject: (projectId: string, name: string) => Promise<void>;
  onDuplicateProject: (projectId: string) => Promise<Project | null>;
  onToggleArchiveProject: (projectId: string) => Promise<Project | null>;
  onUpdateRouting: (routing: TaskRoutingRule[]) => Promise<void>;
  onNavigateToStudioStep: (step: 'details' | 'assets' | 'analysis' | 'camera' | 'output') => void;
  onOpenApiHub: () => void;
}

const WELCOME_MESSAGE: AgentChatMessage = {
  id: 'agent-welcome',
  role: 'assistant',
  content: 'سلام! من دستیار یکپارچه‌ی VFX هستم. می‌توانی با من مثل کارگردان، فیلم‌بردار، ناظر رفرنس و مهندس پرامپت کار کنی.\n\nپروژه را از همین‌جا بساز، تصویر و موسیقی آپلود کن، تحلیل بگیر، دوربین و شات‌ها را تنظیم کن و در نهایت پرامپت آماده تحویل بگیر. لازم نیست برای کارهای معمول وارد بخش‌های مختلف برنامه شوی.',
  createdAt: '2026-01-01T00:00:00.000Z',
};

const PROVIDER_LABELS: Record<NativeAiProvider, string> = {
  gemini: 'Gemini',
  openai: 'OpenAI',
  anthropic: 'Anthropic',
};

function makeId(prefix: string): string {
  return prefix + '-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 7);
}

function buildProjectContext(
  project: Project,
  projects: Project[],
  models: ProviderModel[],
  connections: ApiConnectionMetadata[],
  routing: TaskRoutingRule[],
): string {
  const context = {
    application: {
      name: 'VFX Studio',
      purpose: 'Professional AI music-video pre-production workspace for project briefs, reference assets, visual analysis, camera direction, cinematic looks, performance direction, shot planning, prompt generation, variations, prompt versions and local project management.',
      workflow: ['Project Details', 'Reference Assets', 'AI Reference Analysis', 'Camera & Performance Direction', 'Shot Planner & Prompt Output'],
      capabilities: [
        'Upload character images, environment/background images, original music (MP3/WAV) and short visual reference videos.',
        'Every image has an exact @imageN tag. Character references come first; environment images continue the same numbering. Audio uses @aN; video uses @videoN.',
        'AI reference analysis returns character, environment, audio and video findings with uncertainty/warnings.',
        'Camera direction includes 17 shot/framing types, physical camera moves, lens/optical changes, stabilization styles, framing, headroom, depth of field and lens feel.',
        'Camera Scene Studio stores azimuth, elevation, distance and focal length camera setups.',
        'Pro Camera Timeline stores clip duration, FPS, exact frame-based camera keyframes and interpolation.',
        'Cinematic Look Library contains 34 techniques across lighting, lenses, diffusion, refraction, motion and film texture.',
        'Performance direction covers hand motion, gaze, facial intensity, body movement, camera interaction and energy.',
        'Shot planner supports contiguous timelines, shot editing, CSV/JSON export, camera movement validation and per-shot image-reference bindings.',
        'Prompt output creates a final prompt, negative prompt and four creative variations; supports local assembly, AI generation, copying, version history and bundle export.',
        'Templates provide pre-configured visual, camera and performance directions.',
        'API Hub manages native AI providers, custom API connection metadata, model registry and task routing. The Agent never reads API key values.',
        'Projects are stored locally in IndexedDB. Uploaded media blobs remain local unless a specific AI analysis/generation tool sends required media to the selected provider.',
      ],
    },
    activeProject: {
      id: project.id,
      name: project.name,
      description: project.description,
      musicGenreStyle: project.musicGenreStyle,
      status: project.status,
      settings: project.settings,
      assets: project.assets.map((asset) => ({
        id: asset.id, refTag: asset.refTag, category: asset.category, name: asset.name,
        mimeType: asset.mimeType, sizeBytes: asset.sizeBytes, durationSec: asset.durationSec,
        roleLabel: asset.roleLabel, description: asset.description,
        characterGuidance: asset.characterGuidance, environmentGuidance: asset.environmentGuidance,
        videoUsage: asset.videoUsage, processingStatus: asset.processingStatus,
        errorMessage: asset.errorMessage, extractedFrameCount: asset.extractedFrames?.length ?? 0,
      })),
      referenceMapping: formatReferenceMappingText(project.assets),
      cameraDirection: project.cameraDirection,
      cameraScene: project.cameraScene ? { shots: project.cameraScene.shots, activeShotId: project.cameraScene.activeShotId } : null,
      proCamera: project.proCamera ?? null,
      cinematicLook: project.cinematicLook ?? { version: 1, selectedItemIds: [] },
      performanceDirection: project.performanceDirection,
      analysis: {
        status: project.analysis.status,
        warnings: project.analysis.warnings,
        characterFindings: project.analysis.characterFindings,
        environmentFindings: project.analysis.environmentFindings,
        audioFindings: project.analysis.audioFindings,
        videoFindings: project.analysis.videoFindings,
      },
      shots: project.shots.slice(0, 60),
      promptOutput: {
        detailMode: project.activePromptDraft.detailMode,
        referenceMappingText: project.activePromptDraft.referenceMappingText,
        finalPrompt: project.activePromptDraft.finalPrompt.slice(0, 9000),
        negativePrompt: project.activePromptDraft.negativePrompt.slice(0, 2500),
        variationCount: project.activePromptDraft.variations.length,
        variations: project.activePromptDraft.variations.slice(0, 4).map((item) => ({
          styleName: item.styleName, title: item.title, rationale: item.rationale,
          promptText: item.promptText.slice(0, 1800),
        })),
        savedVersionCount: project.promptVersions.length,
      },
    },
    otherProjects: projects.filter((item) => item.id !== project.id).slice(0, 30).map((item) => ({
      id: item.id, name: item.name, status: item.status, updatedAt: item.updatedAt,
    })),
    templates: TEMPLATES_CATALOG.map((item) => ({
      id: item.id, name: item.name, nameFa: item.nameFa,
      description: item.description, descriptionFa: item.descriptionFa,
      genre: item.musicGenreStyle,
    })),
    supportedShotTypes: SHOT_TYPE_CATALOG.map(({ id, label, labelFa, description }) => ({ id, label, labelFa, description })),
    supportedCameraMovements: CAMERA_MOVEMENT_CATALOG.map(({ id, label, labelFa, kind, description }) => ({ id, label, labelFa, kind, description })),
    cinematicLookItems: CINEMATIC_LOOK_CATALOG.map(({ id, category, name, descriptionFa, useCaseFa, descriptionEn, useCaseEn }) => ({
      id, category, name, descriptionFa, useCaseFa, descriptionEn, useCaseEn,
    })),
    availableModels: models.map((item) => ({
      id: item.id, providerId: item.providerId, modelId: item.modelId,
      displayName: item.displayName, supportedInputs: item.supportedInputs,
      maxPromptChars: item.maxPromptChars, maxFileSizeMb: item.maxFileSizeMb,
      supportsJson: item.supportsJson, supportsNegativePromptField: item.supportsNegativePromptField,
      enabled: item.enabled,
    })),
    connections: connections.map((item) => ({
      id: item.id, name: item.name, category: item.category, providerKey: item.providerKey,
      protocol: item.protocol, status: item.status, protocolEnabled: item.protocolEnabled,
    })),
    taskRouting: routing,
  };
  return JSON.stringify(context);
}

export function AgentWorkspace({
  project,
  projects,
  models,
  connections,
  routing,
  providerKey,
  providerName,
  modelName,
  providerAvailability,
  onUpdateProject,
  onCreateProject,
  onSwitchProject,
  onRenameProject,
  onDuplicateProject,
  onToggleArchiveProject,
  onUpdateRouting,
  onNavigateToStudioStep,
  onOpenApiHub,
}: AgentWorkspaceProps) {
  const [messages, setMessages] = useState<AgentChatMessage[]>([WELCOME_MESSAGE]);
  const [skills, setSkills] = useState<AgentSkill[]>([]);
  const [messageDraft, setMessageDraft] = useState('');
  const [sending, setSending] = useState(false);
  const [loadingLocal, setLoadingLocal] = useState(true);
  const [skillsOpen, setSkillsOpen] = useState(false);
  const [skillFormOpen, setSkillFormOpen] = useState(false);
  const [skillName, setSkillName] = useState('');
  const [skillDescription, setSkillDescription] = useState('');
  const [skillInstructions, setSkillInstructions] = useState('');
  const [skillToolIds, setSkillToolIds] = useState<string[]>([]);
  const [agentProvider, setAgentProvider] = useState<NativeAiProvider>(providerKey);
  const [agentModel, setAgentModel] = useState(modelName);
  const [attachingCategory, setAttachingCategory] = useState<AssetCategory | null>(null);
  const [uploading, setUploading] = useState(false);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const messageEndRef = useRef<HTMLDivElement | null>(null);
  const [localReady, setLocalReady] = useState(false);

  useEffect(() => {
    let active = true;
    Promise.all([loadAgentSession(), loadAgentSkills()]).then(([storedMessages, storedSkills]) => {
      if (!active) return;
      setMessages(storedMessages.length > 0 ? storedMessages : [WELCOME_MESSAGE]);
      setSkills(storedSkills);
      setLoadingLocal(false);
      setLocalReady(true);
    }).catch(() => {
      if (active) {
        setSkills([]);
        setLoadingLocal(false);
        setLocalReady(true);
      }
    });
    return () => { active = false; };
  }, []);

  useEffect(() => {
    if (localReady) void saveAgentSession(messages);
  }, [messages, localReady]);

  useEffect(() => {
    messageEndRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
  }, [messages, sending]);

  useEffect(() => {
    if (!providerAvailability[agentProvider] && providerAvailability[providerKey]) {
      setAgentProvider(providerKey);
      setAgentModel(modelName);
    }
  }, [providerAvailability, providerKey, modelName, agentProvider]);

  const enabledSkills = useMemo(() => skills.filter((skill) => skill.enabled), [skills]);
  const availableAgentModels = useMemo(() => {
    const matching = models.filter((item) => item.enabled && item.id.toLowerCase().startsWith(agentProvider));
    return matching.length > 0 ? matching : [];
  }, [models, agentProvider]);
  const appendLocalAssistantMessage = (content: string) => {
    const message: AgentChatMessage = {
      id: makeId('agent-message'), role: 'assistant', content, createdAt: new Date().toISOString(),
    };
    setMessages((current) => [...current, message].slice(-80));
  };

  const handlePickAsset = (category: AssetCategory) => {
    setUploadError(null);
    setAttachingCategory(category);
    if (fileInputRef.current) {
      fileInputRef.current.value = '';
      fileInputRef.current.click();
    }
  };

  const handleAssetSelected = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const files = event.target.files;
    const category = attachingCategory;
    if (!files || files.length === 0 || !category) return;
    setUploading(true);
    setUploadError(null);
    try {
      const additions = [];
      for (const file of Array.from(files)) {
        additions.push(await createAgentUploadedAsset(category, file, project.id));
      }
      const assets = reassignAssetRefTags([...project.assets, ...additions]);
      onUpdateProject({ assets });
      appendLocalAssistantMessage(
        additions.map((asset) => asset.refTag + ' · ' + asset.name).join('\n') +
        '\n\nفایل‌ها به پروژه اضافه شدند. می‌توانم همین حالا آن‌ها را تحلیل کنم یا در شات‌ها و پرامپت استفاده کنم.',
      );
    } catch (error) {
      setUploadError(error instanceof Error ? error.message : 'آپلود فایل ناموفق بود.');
    } finally {
      setUploading(false);
      setAttachingCategory(null);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const updateSkills = async (next: AgentSkill[]) => {
    setSkills(next);
    await saveAgentSkills(next);
  };

  const handleToggleSkill = async (skillId: string, enabled: boolean) => {
    const next = skills.map((skill) => skill.id === skillId
      ? { ...skill, enabled, updatedAt: new Date().toISOString() }
      : skill);
    await updateSkills(next);
  };

  const handleRemoveSkill = async (skillId: string) => {
    const next = skills.filter((skill) => skill.id !== skillId || skill.builtIn);
    await updateSkills(next);
  };

  const handleCreateSkill = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!skillName.trim() || !skillInstructions.trim()) return;
    const now = new Date().toISOString();
    const skill: AgentSkill = {
      id: makeId('skill'),
      name: skillName.trim().slice(0, 100),
      description: skillDescription.trim().slice(0, 500),
      instructions: skillInstructions.trim().slice(0, 2500),
      toolIds: skillToolIds.slice(0, 24),
      enabled: true,
      builtIn: false,
      createdAt: now,
      updatedAt: now,
    };
    await updateSkills([...skills, skill].slice(0, 40));
    setSkillName('');
    setSkillDescription('');
    setSkillInstructions('');
    setSkillToolIds([]);
    setSkillFormOpen(false);
  };

  const handleNewConversation = () => {
    setMessages([WELCOME_MESSAGE]);
    void saveAgentSession([WELCOME_MESSAGE]);
  };

  const handleSend = async (event?: React.FormEvent) => {
    event?.preventDefault();
    const text = messageDraft.trim();
    if (!text || sending || loadingLocal) return;
    if (!providerAvailability[agentProvider]) {
      appendLocalAssistantMessage('این ارائه‌دهنده در API Hub تنظیم نشده است. ابتدا کلید API آن را ثبت و اتصال را آزمایش کن.');
      return;
    }

    const userMessage: AgentChatMessage = {
      id: makeId('user-message'), role: 'user', content: text, createdAt: new Date().toISOString(),
    };
    const nextMessages = [...messages, userMessage].slice(-80);
    setMessages(nextMessages);
    setMessageDraft('');
    setSending(true);

    try {
      const contextText = buildProjectContext(project, projects, models, connections, routing);
      const response = await requestAgentTurn({
        providerKey: agentProvider,
        modelName: agentModel || undefined,
        messages: nextMessages,
        projectContext: contextText,
        skills: enabledSkills,
      });

      const actionResults: AgentActionResult[] = [];
      let workingProject = project;
      let workingSkills = skills;
      for (const action of response.actions) {
        const definition = AGENT_TOOL_BY_ID[action.tool];
        if (!definition) {
          actionResults.push({ tool: action.tool, summary: action.summary, success: false, result: 'این ابزار در فهرست مجاز Agent وجود ندارد.' });
          continue;
        }

        const context: AgentExecutionContext = {
          project: workingProject,
          projects,
          connections,
          modelIds: models.map((item) => item.modelId),
          routing,
          providerKey: agentProvider,
          modelName: agentModel || modelName,
          onUpdateProject: (patch) => {
            workingProject = { ...workingProject, ...patch };
            onUpdateProject(patch);
          },
          onCreateProject,
          onSwitchProject,
          onRenameProject,
          onDuplicateProject,
          onToggleArchiveProject,
          onUpdateRouting,
          skills: workingSkills,
          onUpdateSkills: async (nextSkills) => {
            workingSkills = nextSkills;
            await updateSkills(nextSkills);
          },
          onNavigateToStudioStep,
        };

        try {
          const result = await executeAgentAction(action, context);
          if (result.nextProject) workingProject = result.nextProject;
          if (result.projectPatch) workingProject = { ...workingProject, ...result.projectPatch } as Project;
          if (result.skills) workingSkills = result.skills;
          actionResults.push({
            tool: action.tool,
            summary: action.summary || definition.label,
            success: result.success,
            result: result.summary,
            data: result.data,
          });
        } catch (error) {
          actionResults.push({
            tool: action.tool,
            summary: action.summary || definition.label,
            success: false,
            result: error instanceof Error ? error.message : 'اجرای ابزار ناموفق بود.',
          });
        }
      }

      let finalReply = response.reply;
      if (actionResults.length > 0) {
        // A second, tool-free model pass reads actual tool results before confirming anything.
        const executionSummaryMessage: AgentChatMessage = {
          id: makeId('tool-results'),
          role: 'assistant',
          content: 'Preliminary tool plan: ' + response.reply,
          actions: actionResults,
          createdAt: new Date().toISOString(),
        };
        try {
          const finalized = await requestAgentTurn({
            providerKey: agentProvider,
            modelName: agentModel || undefined,
            messages: [...nextMessages, executionSummaryMessage],
            projectContext: buildProjectContext(workingProject, projects, models, connections, routing),
            skills: workingSkills,
            finalizeOnly: true,
          });
          finalReply = finalized.reply;
        } catch {
          const succeeded = actionResults.filter((item) => item.success).length;
          const failed = actionResults.length - succeeded;
          finalReply = 'نتیجه‌ی اجرای ابزارها: ' + succeeded + ' مورد موفق و ' + failed + ' مورد ناموفق. جزئیات هر ابزار در گزارش زیر آمده است.';
        }
      }

      const assistantMessage: AgentChatMessage = {
        id: makeId('assistant-message'),
        role: 'assistant',
        content: finalReply,
        actions: actionResults.length > 0 ? actionResults : undefined,
        createdAt: new Date().toISOString(),
      };
      setMessages((current) => [...current, assistantMessage].slice(-80));
    } catch (error) {
      const failed: AgentChatMessage = {
        id: makeId('assistant-error'),
        role: 'assistant',
        content: error instanceof Error ? error.message : 'درخواست Agent ناموفق بود.',
        createdAt: new Date().toISOString(),
      };
      setMessages((current) => [...current, failed].slice(-80));
    } finally {
      setSending(false);
    }
  };

  const providerReady = providerAvailability[agentProvider];
  const providerModels = availableAgentModels.length > 0
    ? availableAgentModels
    : models.filter((item) => item.enabled).slice(0, 8);

  return (
    <div className="mx-auto flex h-full min-h-0 w-full max-w-none flex-col gap-3 overflow-hidden">
      <div className="flex shrink-0 flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className="flex h-12 w-12 items-center justify-center rounded-2xl border border-violet-500/30 bg-violet-500/10 text-violet-300">
            <Bot className="h-6 w-6" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h1 className="text-xl font-semibold text-slate-900 dark:text-zinc-100">VFX AI Agent</h1>
              <span className="rounded-full border border-emerald-500/20 bg-emerald-500/10 px-2 py-0.5 text-[10px] font-semibold text-emerald-600 dark:text-emerald-300">TOOLS ENABLED</span>
            </div>
            <p className="mt-1 text-xs text-slate-500 dark:text-zinc-400">یک گفت‌وگو برای هدایت تمام مراحل ساخت موزیک‌ویدیو</p>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button type="button" onClick={() => setSkillsOpen((value) => !value)} className="inline-flex items-center gap-2 rounded-lg border border-slate-200 px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-100 dark:border-white/10 dark:text-zinc-200 dark:hover:bg-white/5">
            <BookOpen className="h-3.5 w-3.5 text-violet-400" />
            Skillها ({enabledSkills.length})
          </button>
          <button type="button" onClick={handleNewConversation} className="inline-flex items-center gap-2 rounded-lg border border-slate-200 px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-100 dark:border-white/10 dark:text-zinc-200 dark:hover:bg-white/5">
            <MessageSquarePlus className="h-3.5 w-3.5" />
            گفت‌وگوی جدید
          </button>
        </div>
      </div>

      <div className="grid flex-1 min-h-0 gap-3 lg:grid-cols-[minmax(0,1fr)_260px]">
        <section className="flex min-h-0 min-w-0 flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white dark:border-white/10 dark:bg-[#0F0D17]">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 px-4 py-3 dark:border-white/10 sm:px-5">
            <div className="min-w-0">
              <div className="text-xs font-semibold text-slate-900 dark:text-zinc-100">پروژه‌ی فعال</div>
              <select
                value={project.id}
                onChange={(event) => onSwitchProject(event.target.value)}
                className="mt-1 max-w-[250px] truncate bg-transparent text-xs text-slate-600 outline-none dark:text-zinc-300"
              >
                <option value={project.id}>{project.name}</option>
                {projects.filter((item) => item.id !== project.id).map((item) => (
                  <option key={item.id} value={item.id}>{item.name}</option>
                ))}
              </select>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <select
                value={agentProvider}
                onChange={(event) => {
                  const next = event.target.value as NativeAiProvider;
                  setAgentProvider(next);
                  setAgentModel('');
                }}
                className="max-w-32 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-2 text-[11px] text-slate-700 dark:border-white/10 dark:bg-black/30 dark:text-zinc-200"
              >
                {(['gemini', 'openai', 'anthropic'] as NativeAiProvider[]).map((item) => (
                  <option key={item} value={item}>{PROVIDER_LABELS_LOCAL(item)}{providerAvailability[item] ? '' : ' · تنظیم‌نشده'}</option>
                ))}
              </select>
              {providerModels.length > 0 && (
                <select
                  value={agentModel}
                  onChange={(event) => setAgentModel(event.target.value)}
                  className="max-w-40 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-2 text-[11px] text-slate-700 dark:border-white/10 dark:bg-black/30 dark:text-zinc-200"
                >
                  <option value="">{agentProvider === providerKey ? (providerName + ' · پیش‌فرض') : 'مدل پیش‌فرض'}</option>
                  {providerModels.map((item) => (
                    <option key={item.id} value={item.modelId}>{item.displayName}</option>
                  ))}
                </select>
              )}
              <span className="hidden rounded-lg border border-violet-500/20 bg-violet-500/5 px-2.5 py-2 text-[10px] text-violet-600 dark:text-violet-300 sm:inline-flex">
                {project.assets.length} رفرنس · {project.shots.length} شات
              </span>
            </div>
          </div>

          {!providerReady && (
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-amber-500/20 bg-amber-500/5 px-4 py-3 text-xs text-amber-700 dark:text-amber-200">
              <span>ارائه‌دهنده‌ی انتخاب‌شده هنوز API Key ندارد؛ برای گفت‌وگو باید ابتدا آن را در API Hub تنظیم کنی.</span>
              <button type="button" onClick={onOpenApiHub} className="rounded-lg border border-amber-500/30 px-3 py-1.5 font-semibold">رفتن به API Hub</button>
            </div>
          )}

          <div className="flex-1 min-h-0 space-y-4 overflow-y-auto overscroll-contain px-4 py-3 sm:px-5">
            {loadingLocal && (
              <div className="flex items-center gap-2 text-xs text-slate-500 dark:text-zinc-400"><Loader2 className="h-4 w-4 animate-spin" /> بارگذاری Skillها و گفت‌وگوی قبلی...</div>
            )}
            {messages.map((message) => (
              <div key={message.id} className={message.role === 'user' ? 'flex justify-end' : 'flex justify-start'}>
                <div className={message.role === 'user'
                  ? 'max-w-[88%] rounded-2xl rounded-br-md bg-violet-600 px-4 py-3 text-sm leading-7 text-white'
                  : 'max-w-[94%] min-w-0 rounded-2xl rounded-bl-md border border-slate-200 bg-slate-50 px-4 py-3 text-sm leading-7 text-slate-800 dark:border-white/10 dark:bg-white/[0.035] dark:text-zinc-200'}>
                  {message.role === 'assistant' && (
                    <div className="mb-2 flex items-center gap-2 text-[10px] font-semibold tracking-wide text-violet-600 dark:text-violet-300">
                      <Bot className="h-3.5 w-3.5" /> VFX AGENT
                    </div>
                  )}
                  <div className="whitespace-pre-wrap break-words">{message.content}</div>
                  {message.actions && message.actions.length > 0 && (
                    <div className="mt-4 space-y-2 border-t border-slate-200 pt-3 dark:border-white/10">
                      <div className="text-[10px] font-semibold text-slate-500 dark:text-zinc-400">نتیجه‌ی اجرای ابزارها</div>
                      {message.actions.map((item, index) => {
                        const definition = AGENT_TOOL_BY_ID[item.tool];
                        return (
                          <div key={item.tool + index} className="flex gap-2 rounded-lg border border-slate-200 bg-white p-2.5 dark:border-white/10 dark:bg-black/20">
                            {item.success
                              ? <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-500" />
                              : <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-amber-500" />}
                            <div className="min-w-0">
                              <div className="text-[11px] font-semibold text-slate-800 dark:text-zinc-200">{definition?.label ?? item.tool}</div>
                              <div className="mt-0.5 text-[11px] leading-5 text-slate-600 dark:text-zinc-400">{item.result}</div>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              </div>
            ))}
            {sending && (
              <div className="flex justify-start">
                <div className="flex items-center gap-2 rounded-xl border border-violet-500/20 bg-violet-500/5 px-4 py-3 text-xs text-violet-600 dark:text-violet-300">
                  <Loader2 className="h-4 w-4 animate-spin" />
                  در حال فکر کردن و اجرای ابزارهای لازم...
                </div>
              </div>
            )}
            <div ref={messageEndRef} />
          </div>

          <form onSubmit={handleSend} className="border-t border-slate-200 bg-white p-3 dark:border-white/10 dark:bg-[#100E18] sm:p-4">
            <input ref={fileInputRef} type="file" multiple onChange={handleAssetSelected} accept="image/png,image/jpeg,image/webp,audio/mpeg,audio/wav,video/mp4,video/webm,video/quicktime" className="hidden" />
            <div className="mb-2 flex flex-wrap items-center gap-1.5">
              <button type="button" disabled={uploading || sending} onClick={() => handlePickAsset('character')} className="inline-flex items-center gap-1.5 rounded-md border border-slate-200 px-2.5 py-1.5 text-[10px] text-slate-600 hover:border-violet-400 dark:border-white/10 dark:text-zinc-300">
                <ImagePlus className="h-3 w-3 text-violet-400" /> کاراکتر
              </button>
              <button type="button" disabled={uploading || sending} onClick={() => handlePickAsset('environment')} className="inline-flex items-center gap-1.5 rounded-md border border-slate-200 px-2.5 py-1.5 text-[10px] text-slate-600 hover:border-violet-400 dark:border-white/10 dark:text-zinc-300">
                <ImagePlus className="h-3 w-3 text-cyan-400" /> بک‌گراند
              </button>
              <button type="button" disabled={uploading || sending} onClick={() => handlePickAsset('audio')} className="inline-flex items-center gap-1.5 rounded-md border border-slate-200 px-2.5 py-1.5 text-[10px] text-slate-600 hover:border-violet-400 dark:border-white/10 dark:text-zinc-300">
                <Music2 className="h-3 w-3 text-emerald-400" /> موسیقی
              </button>
              <button type="button" disabled={uploading || sending} onClick={() => handlePickAsset('video')} className="inline-flex items-center gap-1.5 rounded-md border border-slate-200 px-2.5 py-1.5 text-[10px] text-slate-600 hover:border-violet-400 dark:border-white/10 dark:text-zinc-300">
                <Video className="h-3 w-3 text-amber-400" /> ویدیوی رفرنس
              </button>
              {uploading && <span className="inline-flex items-center gap-1 text-[10px] text-violet-500"><Loader2 className="h-3 w-3 animate-spin" /> در حال افزودن فایل...</span>}
            </div>
            {uploadError && <p role="alert" className="mb-2 text-[11px] text-rose-500">{uploadError}</p>}
            <div className="flex items-end gap-2 rounded-xl border border-slate-200 bg-slate-50 p-2 focus-within:border-violet-500 dark:border-white/10 dark:bg-black/30">
              <textarea
                rows={2}
                value={messageDraft}
                onChange={(event) => setMessageDraft(event.target.value)}
                onKeyDown={(event) => {
                  if (event.key === 'Enter' && !event.shiftKey) {
                    event.preventDefault();
                    void handleSend();
                  }
                }}
                placeholder="مثلاً: یک موزیک‌ویدیوی تاریک و سینمایی با این کاراکتر و این لوکیشن بساز؛ پرامپت نهایی هم کوتاه باشد."
                className="max-h-40 min-h-[48px] flex-1 resize-y bg-transparent px-2 py-2 text-sm leading-6 text-slate-900 outline-none placeholder:text-slate-400 dark:text-zinc-100 dark:placeholder:text-zinc-600"
              />
              <button type="submit" disabled={!messageDraft.trim() || sending || loadingLocal || !providerReady} className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-violet-600 text-white transition-colors hover:bg-violet-500 disabled:cursor-not-allowed disabled:opacity-40" aria-label="Send message">
                {sending ? <Loader2 className="h-4 w-4 animate-spin" /> : <ArrowUp className="h-5 w-5" />}
              </button>
            </div>
            <p className="mt-2 flex items-center gap-1.5 px-1 text-[10px] text-slate-400"><ShieldCheck className="h-3 w-3" /> ابزارها فقط از فهرست مجاز اجرا می‌شوند؛ کلیدهای API در اختیار Agent قرار نمی‌گیرند.</p>
          </form>
        </section>

        <aside className="vfx-agent-rail min-h-0 overflow-y-auto space-y-2">
          <details className="vfx-agent-accordion rounded-xl border border-slate-200 bg-white dark:border-white/10 dark:bg-[#11101A]" open>
            <summary><span>مهارت‌های فعال</span><span className="vfx-accordion-count">{enabledSkills.length}</span></summary>
            <div className="p-3">
              <div className="flex justify-end">
                <button type="button" onClick={() => setSkillsOpen((value) => !value)} className="text-[11px] font-semibold text-violet-600 dark:text-violet-300">{skillsOpen ? 'بستن مدیریت' : 'مدیریت Skillها'}</button>
              </div>
              <p className="mt-1 text-[11px] leading-5 text-slate-500 dark:text-zinc-400">Skillها به Agent تخصص و روش کار می‌دهند؛ ابزارهای مجاز برنامه را تغییر نمی‌دهند.</p>
            <div className="mt-3 space-y-2">
              {skills.filter((skill) => skill.enabled).map((skill) => (
                <div key={skill.id} className="rounded-lg border border-violet-500/15 bg-violet-500/5 px-3 py-2">
                  <div className="text-xs font-semibold text-slate-800 dark:text-zinc-200">{skill.name}</div>
                  <div className="mt-0.5 text-[10px] leading-4 text-slate-500 dark:text-zinc-400">{skill.description}</div>
                </div>
              ))}
              {enabledSkills.length === 0 && <div className="text-xs text-slate-400">هیچ Skill فعالی وجود ندارد.</div>}
            </div>
            </div>
          </details>

          <details className="vfx-agent-accordion rounded-xl border border-slate-200 bg-white dark:border-white/10 dark:bg-[#11101A]">
            <summary><span>ابزارهای در دسترس</span><span className="vfx-accordion-count">{AGENT_TOOL_CATALOG.length}</span></summary>
            <div className="p-3">
            <p className="mt-1 text-[11px] text-slate-500 dark:text-zinc-400">{AGENT_TOOL_CATALOG.length} ابزار متصل به منطق واقعی برنامه</p>
            <div className="mt-3 flex flex-wrap gap-1.5">
              {['پروژه و تنظیمات', 'رفرنس و تحلیل', 'دوربین و Pro Camera', '۳۴ تکنیک تصویری', 'شات‌پلنر', 'پرامپت و Variation', 'نسخه‌ها و خروجی', 'API Routing'].map((label) => (
                <span key={label} className="rounded-md border border-slate-200 px-2 py-1 text-[10px] text-slate-600 dark:border-white/10 dark:text-zinc-400">{label}</span>
              ))}
            </div>
            </div>
          </details>

          <details className="vfx-agent-accordion rounded-xl border border-slate-200 bg-white dark:border-white/10 dark:bg-[#11101A]">
            <summary><span>وضعیت پروژه</span><span className="vfx-accordion-count">{project.assets.length + project.shots.length}</span></summary>
            <div className="p-3">
            <div className="mt-3 space-y-2 text-xs">
              <StatusRow label="رفرنس‌ها" value={String(project.assets.length)} />
              <StatusRow label="شات‌ها" value={String(project.shots.length)} />
              <StatusRow label="تحلیل" value={project.analysis.status === 'succeeded' ? 'آماده' : project.analysis.status} />
              <StatusRow label="پرامپت نهایی" value={project.activePromptDraft.finalPrompt ? 'آماده' : 'ساخته نشده'} />
              <StatusRow label="نسخه‌های ذخیره‌شده" value={String(project.promptVersions.length)} />
            </div>
            </div>
          </details>

          {skillsOpen && (
            <details className="vfx-agent-accordion rounded-xl border border-violet-500/25 bg-white dark:bg-[#11101A]" open>
              <summary><span>مدیریت Skillها</span><span className="vfx-accordion-count">{skills.length}</span></summary>
              <div className="p-3">
              <div className="flex items-center justify-end gap-2">
                <button type="button" onClick={() => setSkillFormOpen((value) => !value)} className="inline-flex items-center gap-1 rounded-md bg-violet-600 px-2.5 py-1.5 text-[10px] font-semibold text-white">
                  <Plus className="h-3 w-3" /> Skill جدید
                </button>
              </div>
              {skillFormOpen && (
                <form onSubmit={handleCreateSkill} className="mt-3 space-y-2 border-b border-slate-200 pb-3 dark:border-white/10">
                  <input value={skillName} onChange={(event) => setSkillName(event.target.value)} placeholder="نام Skill" className="w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs dark:border-white/10 dark:bg-black/30 dark:text-zinc-100" />
                  <input value={skillDescription} onChange={(event) => setSkillDescription(event.target.value)} placeholder="توضیح کوتاه" className="w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs dark:border-white/10 dark:bg-black/30 dark:text-zinc-100" />
                  <textarea value={skillInstructions} onChange={(event) => setSkillInstructions(event.target.value)} rows={4} placeholder="دستورالعمل‌های دقیق این مهارت..." className="w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs leading-5 dark:border-white/10 dark:bg-black/30 dark:text-zinc-100" />
                  <div className="max-h-32 space-y-1 overflow-y-auto rounded-lg border border-slate-200 p-2 dark:border-white/10">
                    {AGENT_TOOL_CATALOG.map((tool) => (
                      <label key={tool.id} className="flex items-start gap-2 py-0.5 text-[10px] text-slate-600 dark:text-zinc-400">
                        <input type="checkbox" checked={skillToolIds.includes(tool.id)} onChange={(event) => setSkillToolIds((current) => event.target.checked ? [...current, tool.id] : current.filter((id) => id !== tool.id))} className="mt-0.5 accent-violet-600" />
                        <span>{tool.label}</span>
                      </label>
                    ))}
                  </div>
                  <div className="flex gap-2">
                    <button type="submit" disabled={!skillName.trim() || !skillInstructions.trim()} className="flex-1 rounded-lg bg-violet-600 px-3 py-2 text-[11px] font-semibold text-white disabled:opacity-40">ذخیره Skill</button>
                    <button type="button" onClick={() => setSkillFormOpen(false)} className="rounded-lg border border-slate-200 px-3 py-2 text-[11px] dark:border-white/10">لغو</button>
                  </div>
                </form>
              )}
              <div className="mt-3 space-y-2">
                {skills.map((skill) => (
                  <div key={skill.id} className="flex items-start gap-2 rounded-lg border border-slate-200 p-2 dark:border-white/10">
                    <input type="checkbox" checked={skill.enabled} onChange={(event) => void handleToggleSkill(skill.id, event.target.checked)} className="mt-1 accent-violet-600" aria-label={'فعال‌سازی ' + skill.name} />
                    <div className="min-w-0 flex-1">
                      <div className="text-[11px] font-semibold text-slate-800 dark:text-zinc-200">{skill.name}</div>
                      <div className="mt-0.5 text-[10px] leading-4 text-slate-500 dark:text-zinc-400">{skill.description}</div>
                    </div>
                    {!skill.builtIn && (
                      <button type="button" onClick={() => void handleRemoveSkill(skill.id)} aria-label="حذف Skill" className="rounded-md p-1 text-rose-500 hover:bg-rose-500/10"><Trash2 className="h-3.5 w-3.5" /></button>
                    )}
                  </div>
                ))}
              </div>
              </div>
            </details>
          )}
        </aside>
      </div>
    </div>
  );
}

function PROVIDER_LABELS_LOCAL(provider: NativeAiProvider): string {
  return provider === 'gemini' ? 'Gemini' : provider === 'openai' ? 'OpenAI' : 'Anthropic';
}

function StatusRow({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex items-center justify-between gap-2">
      <span className="text-slate-500 dark:text-zinc-400">{label}</span>
      <span className="text-[11px] font-semibold text-slate-700 dark:text-zinc-200">{value}</span>
    </div>
  );
}
