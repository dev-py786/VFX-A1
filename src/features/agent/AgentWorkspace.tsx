import { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  ArrowUp,
  Paperclip,
  SlidersHorizontal,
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
  const [agentSelectionTouched, setAgentSelectionTouched] = useState(false);
  const [attachmentsOpen, setAttachmentsOpen] = useState(false);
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
    setAgentProvider(providerKey);
    setAgentModel(modelName);
    setAgentSelectionTouched(false);
  }, [providerKey, modelName]);

  useEffect(() => {
    if (!providerAvailability[agentProvider] && providerAvailability[providerKey]) {
      setAgentProvider(providerKey);
      setAgentModel(modelName);
      setAgentSelectionTouched(false);
    }
  }, [providerAvailability, providerKey, modelName, agentProvider]);

  const enabledSkills = useMemo(() => skills.filter((skill) => skill.enabled), [skills]);
  const availableAgentModels = useMemo(() => {
    const activeProviderConnection = connections.find((connection) =>
      connection.providerKey === agentProvider && connection.category === 'LLM / Text Generation'
    );
    return models.filter((item) =>
      item.enabled &&
      item.providerId === activeProviderConnection?.id &&
      !['auto-universal', 'omni-video-target'].includes(item.id)
    );
  }, [models, connections, agentProvider]);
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
      const requestedAgentModel = agentModel.trim() || modelName.trim() || 'gemini-3.8-flash';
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

      if (agentProvider === 'gemini' && response.modelUsed !== requestedAgentModel) {
        finalReply += '\n\nℹ️ مدل اصلی (' + requestedAgentModel + ') در دسترس نبود؛ پاسخ با مدل جایگزین (' + response.modelUsed + ') تولید شد.';
      } else {
        finalReply += '\n\nمدل اجراشده: ' + response.modelUsed;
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
  const providerModels = availableAgentModels;
  const isFreshConversation = messages.length === 1 && messages[0]?.id === WELCOME_MESSAGE.id;
  const quickPrompts = [
    'رفرنس‌های پروژه را تحلیل کن و نکات مهم را بگو',
    'برای این موسیقی یک ایده موزیک‌ویدیوی سینمایی طراحی کن',
    'یک شات‌لیست حرفه‌ای با حرکت دوربین پیشنهاد بده',
    'پرامپت نهایی پروژه را بررسی و بهتر کن',
  ];

  return (
    <div className="vfx-agent-workspace">
      <header className="vfx-agent-topbar">
        <div className="vfx-agent-brand">
          <div className="vfx-agent-brandmark"><Bot className="h-5 w-5" /></div>
          <div className="min-w-0">
            <h1>VFX Assistant</h1>
            <p>دستیار هوشمند تولید موزیک‌ویدیو</p>
          </div>
        </div>

        <div className="vfx-agent-topbar-meta">
          <span className={providerReady ? 'vfx-agent-provider-state is-ready' : 'vfx-agent-provider-state is-warning'}>
            <span className="vfx-agent-state-dot" />
            {PROVIDER_LABELS_LOCAL(agentProvider)} · {providerReady ? 'متصل' : 'تنظیم‌نشده'}
          </span>
          <span className="vfx-agent-model-chip" title={agentModel || modelName}>
            {agentModel || modelName || 'مدل پیش‌فرض'}
          </span>
        </div>

        <div className="vfx-agent-topbar-actions">
          <button type="button" onClick={() => setSkillsOpen((value) => !value)} aria-expanded={skillsOpen}
            className={skillsOpen ? 'vfx-agent-action-button is-active' : 'vfx-agent-action-button'}>
            <SlidersHorizontal className="h-4 w-4" />
            تنظیمات
            <span className="vfx-agent-count">{enabledSkills.length}</span>
          </button>
          <button type="button" onClick={handleNewConversation} className="vfx-agent-action-button vfx-agent-new-chat">
            <MessageSquarePlus className="h-4 w-4" />
            گفت‌وگوی جدید
          </button>
        </div>
      </header>

      {skillsOpen && (
        <section className="vfx-agent-settings">
          <div className="vfx-agent-settings-heading">
            <div>
              <h2>تنظیمات دستیار</h2>
              <p>مدل، اتصال و مهارت‌هایی که Agent در این گفتگو استفاده می‌کند.</p>
            </div>
            <button type="button" onClick={() => setSkillsOpen(false)} aria-label="بستن تنظیمات" className="vfx-agent-close-button"><X className="h-4 w-4" /></button>
          </div>

          <div className="vfx-agent-settings-grid">
            <div className="vfx-agent-settings-card">
              <div className="vfx-agent-card-heading">
                <div>
                  <h3>اتصال هوش مصنوعی</h3>
                  <p>انتخاب پیش‌فرض از مسیریابی API Hub می‌آید.</p>
                </div>
                <span className={providerReady ? 'vfx-agent-mini-state is-ready' : 'vfx-agent-mini-state is-warning'}>
                  {providerReady ? 'فعال' : 'نیازمند تنظیم'}
                </span>
              </div>

              <div className="vfx-agent-select-grid">
                <label>
                  <span>ارائه‌دهنده</span>
                  <select value={agentProvider} onChange={(event) => {
                    const next = event.target.value as NativeAiProvider;
                    setAgentProvider(next);
                    setAgentModel('');
                    setAgentSelectionTouched(true);
                  }} className="vfx-agent-select">
                    {(['gemini', 'openai', 'anthropic'] as NativeAiProvider[]).map((item) => (
                      <option key={item} value={item}>{PROVIDER_LABELS_LOCAL(item)}{providerAvailability[item] ? '' : ' · تنظیم‌نشده'}</option>
                    ))}
                  </select>
                </label>

                <label>
                  <span>مدل فعال</span>
                  <select value={agentModel} onChange={(event) => {
                    setAgentModel(event.target.value);
                    setAgentSelectionTouched(true);
                  }} className="vfx-agent-select">
                    {providerModels.map((item) => <option key={item.id} value={item.modelId}>{item.displayName}</option>)}
                    {!providerModels.some((item) => item.modelId === agentModel) && agentModel && <option value={agentModel}>{agentModel}</option>}
                  </select>
                </label>
              </div>

              <div className="vfx-agent-settings-links">
                {agentSelectionTouched && (
                  <button type="button" onClick={() => {
                    setAgentSelectionTouched(false);
                    setAgentProvider(providerKey);
                    setAgentModel(modelName);
                  }}>استفاده از مسیر API Hub</button>
                )}
                <button type="button" onClick={onOpenApiHub}>مدیریت کلیدها و مسیرها</button>
              </div>

              <div className={providerReady ? 'vfx-agent-connection-note is-ready' : 'vfx-agent-connection-note is-warning'}>
                {providerReady ? 'اتصال این ارائه‌دهنده روی سرور فعال است.' : 'برای ارسال پیام، ابتدا کلید این ارائه‌دهنده را در API Hub ذخیره کن.'}
              </div>
            </div>

            <div className="vfx-agent-settings-card vfx-agent-skills-card">
              <div className="vfx-agent-card-heading">
                <div>
                  <h3>مهارت‌های Agent</h3>
                  <p>{enabledSkills.length} مهارت فعال از {skills.length} مهارت</p>
                </div>
                <button type="button" onClick={() => setSkillFormOpen((value) => !value)} className="vfx-agent-primary-small">
                  <Plus className="h-3.5 w-3.5" /> مهارت جدید
                </button>
              </div>

              {skillFormOpen && (
                <form onSubmit={handleCreateSkill} className="vfx-agent-skill-form">
                  <input value={skillName} onChange={(event) => setSkillName(event.target.value)} placeholder="نام مهارت" />
                  <input value={skillDescription} onChange={(event) => setSkillDescription(event.target.value)} placeholder="توضیح کوتاه" />
                  <textarea value={skillInstructions} onChange={(event) => setSkillInstructions(event.target.value)} rows={3} placeholder="دستورالعمل مهارت..." />
                  <div className="vfx-agent-tool-picker">
                    {AGENT_TOOL_CATALOG.map((tool) => (
                      <label key={tool.id}>
                        <input type="checkbox" checked={skillToolIds.includes(tool.id)} onChange={(event) => setSkillToolIds((current) => event.target.checked ? [...current, tool.id] : current.filter((id) => id !== tool.id))} />
                        <span>{tool.label}</span>
                      </label>
                    ))}
                  </div>
                  <div className="vfx-agent-form-actions">
                    <button type="submit" disabled={!skillName.trim() || !skillInstructions.trim()} className="vfx-agent-primary-small">ذخیره مهارت</button>
                    <button type="button" onClick={() => setSkillFormOpen(false)} className="vfx-agent-secondary-small">لغو</button>
                  </div>
                </form>
              )}

              <div className="vfx-agent-skill-list">
                {skills.map((skill) => (
                  <div key={skill.id} className="vfx-agent-skill-row">
                    <input type="checkbox" checked={skill.enabled} onChange={(event) => void handleToggleSkill(skill.id, event.target.checked)} aria-label={'فعال‌سازی ' + skill.name} />
                    <div className="min-w-0 flex-1">
                      <div className="vfx-agent-skill-name">{skill.name}</div>
                      <div className="vfx-agent-skill-description">{skill.description}</div>
                    </div>
                    {!skill.builtIn && (
                      <button type="button" onClick={() => void handleRemoveSkill(skill.id)} aria-label="حذف مهارت" className="vfx-agent-delete-skill">
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    )}
                  </div>
                ))}
              </div>
            </div>

            <div className="vfx-agent-settings-card vfx-agent-project-card">
              <div className="vfx-agent-card-heading">
                <div><h3>وضعیت پروژه</h3><p>اطلاعاتی که دستیار در اختیار دارد.</p></div>
              </div>
              <div className="vfx-agent-project-stats">
                <StatusRow label="رفرنس‌ها" value={String(project.assets.length)} />
                <StatusRow label="شات‌ها" value={String(project.shots.length)} />
                <StatusRow label="تحلیل" value={project.analysis.status === 'succeeded' ? 'آماده' : project.analysis.status} />
                <StatusRow label="پرامپت نهایی" value={project.activePromptDraft.finalPrompt ? 'آماده' : 'ساخته نشده'} />
                <StatusRow label="نسخه‌های ذخیره‌شده" value={String(project.promptVersions.length)} />
              </div>
              <div className="vfx-agent-tool-summary">
                <span>{AGENT_TOOL_CATALOG.length} ابزار در دسترس</span>
                <span>{enabledSkills.length} مهارت روشن</span>
              </div>
            </div>
          </div>
        </section>
      )}

      <section className="vfx-chat-shell">
        <div className="vfx-chat-contextbar">
          <div className="vfx-chat-context-title">
            <span className="vfx-chat-context-icon"><BookOpen className="h-4 w-4" /></span>
            <div className="min-w-0">
              <h2>گفت‌وگو</h2>
              <p>پروژه فعال · {project.assets.length} رفرنس · {project.shots.length} شات</p>
            </div>
          </div>
          <label className="vfx-chat-project-select">
            <span>پروژه</span>
            <select value={project.id} onChange={(event) => onSwitchProject(event.target.value)} aria-label="انتخاب پروژه">
              <option value={project.id}>{project.name}</option>
              {projects.filter((item) => item.id !== project.id).map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}
            </select>
          </label>
        </div>

        {!providerReady && (
          <div className="vfx-chat-provider-warning">
            <AlertCircle className="h-4 w-4 shrink-0" />
            <span>{PROVIDER_LABELS_LOCAL(agentProvider)} هنوز کلید API فعال ندارد.</span>
            <button type="button" onClick={onOpenApiHub}>تنظیم API</button>
          </div>
        )}

        <div className="vfx-chat-feed">
          <div className="vfx-chat-feed-inner">
            {loadingLocal && (
              <div className="vfx-chat-loading"><Loader2 className="h-4 w-4 animate-spin" /> بارگذاری گفت‌وگوی قبلی...</div>
            )}

            {isFreshConversation && (
              <div className="vfx-chat-welcome">
                <div className="vfx-chat-welcome-icon"><Bot className="h-7 w-7" /></div>
                <div className="vfx-chat-eyebrow">VFX STUDIO · CREATIVE ASSISTANT</div>
                <h2>از یک ایده، یک قاب سینمایی بساز.</h2>
                <p>{WELCOME_MESSAGE.content}</p>
                <div className="vfx-chat-suggestions">
                  {quickPrompts.map((prompt) => (
                    <button type="button" key={prompt} onClick={() => setMessageDraft(prompt)}>{prompt}</button>
                  ))}
                </div>
              </div>
            )}

            {messages.filter((message) => !(isFreshConversation && message.id === WELCOME_MESSAGE.id)).map((message) => (
              <div key={message.id} className={message.role === 'user' ? 'vfx-chat-message is-user' : 'vfx-chat-message is-assistant'}>
                {message.role === 'user' ? (
                  <div className="vfx-chat-user-bubble">
                    <div className="vfx-chat-message-text">{message.content}</div>
                  </div>
                ) : (
                  <>
                    <div className="vfx-chat-assistant-avatar"><Bot className="h-4 w-4" /></div>
                    <div className="vfx-chat-assistant-content">
                      <div className="vfx-chat-assistant-label">VFX AGENT</div>
                      <div className="vfx-chat-message-text">{message.content}</div>
                      {message.actions && message.actions.length > 0 && (
                        <div className="vfx-chat-action-results">
                          <div className="vfx-chat-action-heading">نتیجه‌ی اجرای ابزارها</div>
                          {message.actions.map((item, index) => {
                            const definition = AGENT_TOOL_BY_ID[item.tool];
                            return (
                              <div key={item.tool + index} className="vfx-chat-tool-result">
                                {item.success ? <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-400" /> : <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-amber-400" />}
                                <div className="min-w-0">
                                  <div className="vfx-chat-tool-name">{definition?.label ?? item.tool}</div>
                                  <div className="vfx-chat-tool-description">{item.result}</div>
                                </div>
                              </div>
                            );
                          })}
                        </div>
                      )}
                    </div>
                  </>
                )}
              </div>
            ))}

            {sending && (
              <div className="vfx-chat-message is-assistant">
                <div className="vfx-chat-assistant-avatar"><Bot className="h-4 w-4" /></div>
                <div className="vfx-chat-thinking">
                  <span className="vfx-chat-thinking-dots"><i /><i /><i /></span>
                  در حال فکر کردن و اجرای ابزارهای لازم...
                </div>
              </div>
            )}
            <div ref={messageEndRef} />
          </div>
        </div>

        <form onSubmit={handleSend} className="vfx-chat-composer">
          <input ref={fileInputRef} type="file" multiple onChange={handleAssetSelected} accept="image/png,image/jpeg,image/webp,audio/mpeg,audio/wav,video/mp4,video/webm,video/quicktime" className="hidden" />

          {attachmentsOpen && (
            <div className="vfx-chat-attachment-menu">
              <button type="button" disabled={uploading || sending} onClick={() => handlePickAsset('character')}><ImagePlus className="h-4 w-4" /> کاراکتر</button>
              <button type="button" disabled={uploading || sending} onClick={() => handlePickAsset('environment')}><ImagePlus className="h-4 w-4" /> بک‌گراند</button>
              <button type="button" disabled={uploading || sending} onClick={() => handlePickAsset('audio')}><Music2 className="h-4 w-4" /> موسیقی</button>
              <button type="button" disabled={uploading || sending} onClick={() => handlePickAsset('video')}><Video className="h-4 w-4" /> ویدیوی رفرنس</button>
              {uploading && <span><Loader2 className="h-3.5 w-3.5 animate-spin" /> در حال افزودن فایل...</span>}
            </div>
          )}

          {uploadError && <p role="alert" className="vfx-chat-upload-error">{uploadError}</p>}

          <div className="vfx-chat-composer-box">
            <div className="vfx-chat-composer-main">
              <button type="button" disabled={uploading || sending} onClick={() => setAttachmentsOpen((value) => !value)} aria-label="افزودن رفرنس"
                className={attachmentsOpen ? 'vfx-chat-attach-button is-active' : 'vfx-chat-attach-button'}>
                <Paperclip className="h-4 w-4" />
              </button>
              <textarea rows={2} value={messageDraft} onChange={(event) => setMessageDraft(event.target.value)}
                onKeyDown={(event) => {
                  if (event.key === 'Enter' && !event.shiftKey) {
                    event.preventDefault();
                    void handleSend();
                  }
                }}
                placeholder="پیامت را بنویس یا درباره پروژه از من کمک بخواه..."
                className="vfx-chat-textarea" />
              <button type="submit" disabled={!messageDraft.trim() || sending || loadingLocal || !providerReady} className="vfx-chat-send-button" aria-label="ارسال پیام">
                {sending ? <Loader2 className="h-4 w-4 animate-spin" /> : <ArrowUp className="h-5 w-5" />}
              </button>
            </div>
            <div className="vfx-chat-composer-footer">
              <span><ShieldCheck className="h-3.5 w-3.5" /> کلیدهای API امن می‌مانند؛ فایل‌ها فقط هنگام استفاده از ابزارهای مرتبط ارسال می‌شوند.</span>
              <span>Enter برای ارسال · Shift + Enter برای خط جدید</span>
            </div>
          </div>
        </form>
      </section>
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
