import { useEffect, useMemo, useState } from 'react';
import {
  Bot,
  FolderKanban,
  HelpCircle,
  Home,
  LayoutTemplate,
  Menu,
  Network,
  PlusCircle,
  Save,
  Settings as SettingsIcon,
  Sparkles,
  X,
} from 'lucide-react';
import type {
  ApiConnectionMetadata,
  AppSettings,
  OutputLanguageOption,
  Project,
  ProviderModel,
  TaskRoutingRule,
  NativeAiProvider,
  Template,
} from './types/studio';
import {
  DEFAULT_APP_SETTINGS,
  DEFAULT_CONNECTIONS,
  DEFAULT_PROVIDER_MODELS,
  DEFAULT_TASK_ROUTING,
} from './lib/presets';
import { createBlankProject, createDemoProject } from './lib/demo-data';
import { getTranslations, UiLanguageContext, translateUiText } from './lib/i18n';
import {
  clearAllLocalStudioData,
  deleteLocalProject,
  listLocalProjects,
  loadApiConnections,
  loadAppSettings,
  loadTaskRouting,
  saveApiConnections,
  saveAppSettings,
  saveLocalProject,
  saveTaskRouting,
} from './lib/indexeddb';
import { fetchServerHealth } from './services/studioApi';
import { reassignAssetRefTags } from './lib/studio-logic';
import { AssetUploaderStep } from './features/assets/AssetUploaderStep';
import { AnalysisWorkspaceStep } from './features/analysis/AnalysisWorkspaceStep';
import { CameraAndSettingsStep } from './features/camera-studio/CameraAndSettingsStep';
import { PromptOutputStep } from './features/prompt-output/PromptOutputStep';
import { MyProjectsPage } from './features/projects/MyProjectsPage';
import { TemplatesPage } from './features/templates/TemplatesPage';
import { ApiHubPage } from './features/api-hub/ApiHubPage';
import { SettingsPage } from './features/settings/SettingsPage';
import { AboutPage } from './features/about/AboutPage';
import { StartPage } from './features/home/StartPage';
import { AgentWorkspace } from './features/agent/AgentWorkspace';

type MainPage = 'home' | 'agent' | 'studio' | 'projects' | 'templates' | 'api-hub' | 'settings' | 'about';
type StudioStep = 'details' | 'assets' | 'analysis' | 'camera' | 'output';

export default function App() {
  const [activePage, setActivePage] = useState<MainPage>('home');
  const [studioStep, setStudioStep] = useState<StudioStep>('details');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const [projects, setProjects] = useState<Project[]>([]);
  const [activeProject, setActiveProject] = useState<Project>(() => createBlankProject());
  const [saveState, setSaveState] = useState<'saved' | 'saving' | 'local'>('local');
  const [hydrated, setHydrated] = useState(false);
  const [projectStarted, setProjectStarted] = useState(false);

  const [appSettings, setAppSettings] = useState<AppSettings>(DEFAULT_APP_SETTINGS);
  const [connections, setConnections] = useState<ApiConnectionMetadata[]>(DEFAULT_CONNECTIONS);
  const [models, setModels] = useState<ProviderModel[]>(DEFAULT_PROVIDER_MODELS);
  const [routing, setRouting] = useState<TaskRoutingRule[]>(DEFAULT_TASK_ROUTING);
  const [providerAvailability, setProviderAvailability] = useState<Record<NativeAiProvider, boolean>>({
    gemini: false, openai: false, anthropic: false,
  });

  const t = useMemo(() => getTranslations(appSettings.uiLanguage), [appSettings.uiLanguage]);
  const tx = (value: string) => translateUiText(appSettings.uiLanguage, value);

  // Initial load from IndexedDB + server health
  useEffect(() => {
    let mounted = true;
    (async () => {
      const [storedProjects, storedSettings, storedConns, storedRouting] = await Promise.all([
        listLocalProjects(),
        loadAppSettings(),
        loadApiConnections(),
        loadTaskRouting(),
      ]);

      if (!mounted) return;
      setAppSettings(storedSettings);
      setConnections(storedConns);
      setRouting(storedRouting);

      if (storedProjects.length > 0) {
        const normalizedProjects = storedProjects.map((stored) => ({
          ...stored,
          assets: reassignAssetRefTags(stored.assets ?? []),
        }));
        setProjects(normalizedProjects);
        setActiveProject(normalizedProjects[0]);
        setProjectStarted(true);
      } else {
        setProjectStarted(false);
        const starter = createBlankProject();
        starter.settings.durationPreset = storedSettings.defaultDurationPreset;
        starter.settings.aspectRatio = storedSettings.defaultAspectRatio;
        starter.settings.detailLevel = storedSettings.defaultDetailLevel;
        starter.settings.lipSyncPriority = storedSettings.defaultLipSyncPriority;
        starter.settings.outputLanguage = storedSettings.defaultOutputLanguage;
        setActiveProject(starter);
      }

      setHydrated(true);

      try {
        const health = await fetchServerHealth();
        if (mounted) setProviderAvailability(health.providerAvailability ?? {
          gemini: health.geminiConfigured, openai: false, anthropic: false,
        });
      } catch {
        if (mounted) setProviderAvailability({ gemini: false, openai: false, anthropic: false });
      }
    })();

    return () => {
      mounted = false;
    };
  }, []);

  // Theme & RTL/LTR synchronization on <html>
  useEffect(() => {
    const root = document.documentElement;
    root.dir = appSettings.uiLanguage === 'fa' ? 'rtl' : 'ltr';
    root.lang = appSettings.uiLanguage;

    const applyTheme = (dark: boolean) => {
      if (dark) root.classList.add('dark');
      else root.classList.remove('dark');
    };

    if (appSettings.theme === 'dark') applyTheme(true);
    else if (appSettings.theme === 'light') applyTheme(false);
    else {
      const mq = window.matchMedia('(prefers-color-scheme: dark)');
      applyTheme(mq.matches);
      const listener = (e: MediaQueryListEvent) => applyTheme(e.matches);
      mq.addEventListener('change', listener);
      return () => mq.removeEventListener('change', listener);
    }
  }, [appSettings.theme, appSettings.uiLanguage]);

  // Debounced autosave to local IndexedDB
  useEffect(() => {
    if (!hydrated || !projectStarted) return;
    setSaveState('saving');
    const timer = setTimeout(async () => {
      try {
        await saveLocalProject(activeProject);
        setProjects((prev) => {
          const exists = prev.some((p) => p.id === activeProject.id);
          const next = exists
            ? prev.map((p) => (p.id === activeProject.id ? activeProject : p))
            : [activeProject, ...prev];
          return next.sort((a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime());
        });
        setSaveState('saved');
      } catch {
        setSaveState('local');
      }
    }, 350);
    return () => clearTimeout(timer);
  }, [activeProject, hydrated, projectStarted]);

  const updateActiveProject = (patch: Partial<Project>) => {
    setProjectStarted(true);
    setActiveProject((prev) => ({
      ...prev,
      ...patch,
      updatedAt: new Date().toISOString(),
    }));
  };

  const handleCreateNewProject = () => {
    const fresh = createBlankProject();
    fresh.settings.durationPreset = appSettings.defaultDurationPreset;
    fresh.settings.aspectRatio = appSettings.defaultAspectRatio;
    fresh.settings.detailLevel = appSettings.defaultDetailLevel;
    fresh.settings.lipSyncPriority = appSettings.defaultLipSyncPriority;
    fresh.settings.outputLanguage = appSettings.defaultOutputLanguage;
    setActiveProject(fresh);
    setProjectStarted(true);
    setStudioStep('details');
    setActivePage('studio');
    setMobileMenuOpen(false);
  };

  // Agent project actions keep the user inside the chat while changing the active project.
  const handleAgentCreateProject = (name?: string, description?: string, musicGenreStyle?: string): Project => {
    const fresh = createBlankProject();
    fresh.settings.durationPreset = appSettings.defaultDurationPreset;
    fresh.settings.aspectRatio = appSettings.defaultAspectRatio;
    fresh.settings.detailLevel = appSettings.defaultDetailLevel;
    fresh.settings.lipSyncPriority = appSettings.defaultLipSyncPriority;
    fresh.settings.outputLanguage = appSettings.defaultOutputLanguage;
    if (name?.trim()) fresh.name = name.trim().slice(0, 120);
    if (description?.trim()) fresh.description = description.trim().slice(0, 4000);
    if (musicGenreStyle?.trim()) fresh.musicGenreStyle = musicGenreStyle.trim().slice(0, 120);
    setActiveProject(fresh);
    setProjectStarted(true);
    setStudioStep('details');
    return fresh;
  };

  const handleAgentSwitchProject = (projectId: string): Project | null => {
    const target = projects.find((item) => item.id === projectId);
    if (target) {
      setActiveProject(target);
      setProjectStarted(true);
    }
    return target ?? null;
  };

  const handleAgentRenameProject = async (projectId: string, name: string) => {
    if (activeProject.id === projectId) {
      updateActiveProject({ name });
      return;
    }
    await handleRenameProject(projectId, name);
  };

  const handleAgentDuplicateProject = async (projectId: string): Promise<Project | null> => {
    const target = activeProject.id === projectId ? activeProject : projects.find((item) => item.id === projectId);
    if (!target) return null;
    const now = new Date().toISOString();
    const copy: Project = {
      ...target,
      id: 'proj-' + Date.now().toString(36),
      name: target.name + ' (Copy)',
      createdAt: now,
      updatedAt: now,
    };
    await saveLocalProject(copy);
    setProjects((prev) => [copy, ...prev.filter((item) => item.id !== copy.id)]);
    return copy;
  };

  const handleAgentToggleArchiveProject = async (projectId: string): Promise<Project | null> => {
    const target = activeProject.id === projectId ? activeProject : projects.find((item) => item.id === projectId);
    if (!target) return null;
    const updated: Project = {
      ...target,
      status: target.status === 'Archived' ? 'Draft' : 'Archived',
      updatedAt: new Date().toISOString(),
    };
    await saveLocalProject(updated);
    setProjects((prev) => prev.some((item) => item.id === projectId)
      ? prev.map((item) => item.id === projectId ? updated : item)
      : [updated, ...prev]);
    if (activeProject.id === projectId) setActiveProject(updated);
    return updated;
  };

  const handleAgentNavigateToStudioStep = (step: StudioStep) => {
    setStudioStep(step);
    setActivePage('studio');
  };

  const handleLoadDemo = () => {
    const demo = createDemoProject();
    demo.assets = reassignAssetRefTags(demo.assets);
    setActiveProject(demo);
    setProjectStarted(true);
    setStudioStep('assets');
    setActivePage('studio');
    setMobileMenuOpen(false);
  };

  const handleApplyTemplate = (tpl: Template) => {
    const fresh = createBlankProject();
    fresh.name = `${tpl.name} Project`;
    fresh.description = tpl.creativeDirectives;
    fresh.musicGenreStyle = tpl.musicGenreStyle;
    fresh.settings = { ...fresh.settings, ...tpl.settingsPatch };
    fresh.cameraDirection = { ...fresh.cameraDirection, ...tpl.cameraPatch };
    fresh.performanceDirection = { ...fresh.performanceDirection, ...tpl.performancePatch };
    setActiveProject(fresh);
    setProjectStarted(true);
    setStudioStep('assets');
    setActivePage('studio');
  };

  const handleDuplicateProject = async (proj: Project) => {
    const now = new Date().toISOString();
    const copy: Project = {
      ...proj,
      id: `proj-${Date.now().toString(36)}`,
      name: `${proj.name} (Copy)`,
      createdAt: now,
      updatedAt: now,
    };
    await saveLocalProject(copy);
    setProjects((prev) => [copy, ...prev]);
  };

  const handleRenameProject = async (projectId: string, nextName: string) => {
    const target = projects.find((p) => p.id === projectId);
    if (!target) return;
    const updated = { ...target, name: nextName, updatedAt: new Date().toISOString() };
    await saveLocalProject(updated);
    setProjects((prev) => prev.map((p) => (p.id === projectId ? updated : p)));
    if (activeProject.id === projectId) {
      setActiveProject(updated);
    }
  };

  const handleToggleArchive = async (projectId: string) => {
    const target = projects.find((p) => p.id === projectId);
    if (!target) return;
    const nextStatus: Project['status'] = target.status === 'Archived' ? 'Draft' : 'Archived';
    const updated: Project = { ...target, status: nextStatus, updatedAt: new Date().toISOString() };
    await saveLocalProject(updated);
    setProjects((prev) => prev.map((p) => (p.id === projectId ? updated : p)));
    if (activeProject.id === projectId) {
      setActiveProject(updated);
    }
  };

  const handleDeleteProject = async (proj: Project) => {
    const mediaKeys = appSettings.autoDeleteLocalMediaOnProjectDelete
      ? proj.assets.map((a) => a.audioBlobKey).filter((k): k is string => Boolean(k))
      : [];
    await deleteLocalProject(proj.id, mediaKeys);
    const remaining = projects.filter((p) => p.id !== proj.id);
    setProjects(remaining);
    if (activeProject.id === proj.id) {
      setActiveProject(remaining[0] ?? createBlankProject());
      setProjectStarted(remaining.length > 0);
    }
  };

  const handleUpdateAppSettings = async (next: AppSettings) => {
    setAppSettings(next);
    await saveAppSettings(next);
  };

  const handleUpdateConnections = async (next: ApiConnectionMetadata[]) => {
    setConnections(next);
    await saveApiConnections(next);
  };

  const handleUpdateRouting = async (next: TaskRoutingRule[]) => {
    setRouting(next);
    await saveTaskRouting(next);
  };

  const handleClearLocalData = async () => {
    await clearAllLocalStudioData();
    const fresh = createBlankProject();
    setProjects([]);
    setActiveProject(fresh);
    setProjectStarted(false);
    setConnections(DEFAULT_CONNECTIONS);
    setRouting(DEFAULT_TASK_ROUTING);
    setAppSettings(DEFAULT_APP_SETTINGS);
  };

  const navItems: Array<{ id: MainPage; label: string; icon: React.ReactNode }> = [
    { id: 'home', label: tx('Home'), icon: <Home className="h-4 w-4" /> },
    { id: 'agent', label: tx('AI Agent'), icon: <Bot className="h-4 w-4" /> },
    { id: 'studio', label: t.navNewProject, icon: <PlusCircle className="h-4 w-4" /> },
    { id: 'projects', label: t.navMyProjects, icon: <FolderKanban className="h-4 w-4" /> },
    { id: 'templates', label: t.navTemplates, icon: <LayoutTemplate className="h-4 w-4" /> },
    { id: 'api-hub', label: t.navApiHub, icon: <Network className="h-4 w-4" /> },
    { id: 'settings', label: t.navSettings, icon: <SettingsIcon className="h-4 w-4" /> },
    { id: 'about', label: t.navAbout, icon: <HelpCircle className="h-4 w-4" /> },
  ];

  const studioSteps: Array<{ id: StudioStep; num: string; label: string }> = [
    { id: 'details', num: '01', label: t.stepDetails },
    { id: 'assets', num: '02', label: t.stepAssets },
    { id: 'analysis', num: '03', label: t.stepAnalysis },
    { id: 'camera', num: '04', label: t.stepCamera },
    { id: 'output', num: '05', label: t.stepOutput },
  ];

  const currentStepIdx = studioSteps.findIndex((s) => s.id === studioStep);

  const getRoutedConnection = (taskType: TaskRoutingRule['taskType']) => {
    const rule = routing.find((item) => item.taskType === taskType);
    const connection = connections.find((item) => item.id === rule?.primaryConnectionId);
    if (connection && ['gemini', 'openai', 'anthropic'].includes(connection.providerKey)) return connection;
    return connections.find((item) => item.providerKey === 'gemini') ?? DEFAULT_CONNECTIONS[0];
  };
  const analysisConnection = getRoutedConnection('image_analysis');
  const promptConnection = getRoutedConnection('prompt_generation');
  const analysisProviderKey = analysisConnection.providerKey as NativeAiProvider;
  const promptProviderKey = promptConnection.providerKey as NativeAiProvider;
  const analysisProviderConfigured = providerAvailability[analysisProviderKey];
  const promptProviderConfigured = providerAvailability[promptProviderKey];

  const pageTitleMap: Record<MainPage, string> = {
    home: 'VFX Studio',
    agent: 'AI Agent',
    studio: activeProject.name || t.navNewProject,
    projects: t.navMyProjects,
    templates: t.navTemplates,
    'api-hub': t.navApiHub,
    settings: t.navSettings,
    about: t.navAbout,
  };

  return (
    <UiLanguageContext.Provider value={appSettings.uiLanguage}>
    <div className="vfx-shell h-dvh min-h-[560px] w-full overflow-hidden flex bg-slate-50 text-slate-900 dark:bg-[#090A0F] dark:text-zinc-100">
      {/* Desktop Sidebar */}
      <aside className="vfx-sidebar hidden lg:flex lg:w-56 lg:flex-col h-full min-h-0 border-r border-slate-200 dark:border-white/10 bg-white dark:bg-[#0D0E14] shrink-0">
        <div className="px-5 py-4 border-b border-slate-200 dark:border-white/10 flex flex-col items-start gap-1">
          <img src="/vfx-logo.webp" alt="VFX" className="h-[66px] w-[88px] object-contain" />
          <div className="text-[11px] text-slate-500 dark:text-zinc-400 truncate">
            {t.brandSubtitle}
          </div>
        </div>

        <nav aria-label={tx("Primary Sidebar Navigation")} className="vfx-nav flex-1 min-h-0 overflow-y-auto p-3 space-y-2">
          <details className="vfx-nav-group" open>
            <summary>شروع و دستیار</summary>
            {[navItems[0], navItems[1]].map((item) => (
              <button key={item.id} type="button" onClick={() => setActivePage(item.id)} className={`vfx-nav-link ${activePage === item.id ? 'is-active' : ''}`}>
                {item.icon}<span>{item.label}</span>
              </button>
            ))}
          </details>
          <details className="vfx-nav-group" open={activePage === 'studio'}>
            <summary>استودیو و تولید</summary>
            <button type="button" onClick={() => setActivePage('studio')} className={`vfx-nav-link ${activePage === 'studio' ? 'is-active' : ''}`}>
              {navItems[2].icon}<span>{navItems[2].label}</span>
            </button>
            <details className="vfx-nav-subgroup">
              <summary>مراحل استودیو</summary>
              {studioSteps.map((step) => (
                <button key={step.id} type="button" onClick={() => { setActivePage('studio'); setStudioStep(step.id); }} className={`vfx-nav-link vfx-nav-nested ${activePage === 'studio' && studioStep === step.id ? 'is-active' : ''}`}>
                  <span className="vfx-nav-step">{step.num}</span><span>{step.label}</span>
                </button>
              ))}
            </details>
          </details>
          <details className="vfx-nav-group" open={activePage === 'projects' || activePage === 'templates'}>
            <summary>کتابخانه و پروژه‌ها</summary>
            {[navItems[3], navItems[4]].map((item) => (
              <button key={item.id} type="button" onClick={() => setActivePage(item.id)} className={`vfx-nav-link ${activePage === item.id ? 'is-active' : ''}`}>
                {item.icon}<span>{item.label}</span>
              </button>
            ))}
          </details>
          <details className="vfx-nav-group" open={activePage === 'api-hub' || activePage === 'settings' || activePage === 'about'}>
            <summary>تنظیمات و اتصال‌ها</summary>
            {[navItems[5], navItems[6], navItems[7]].map((item) => (
              <button key={item.id} type="button" onClick={() => setActivePage(item.id)} className={`vfx-nav-link ${activePage === item.id ? 'is-active' : ''}`}>
                {item.icon}<span>{item.label}</span>
              </button>
            ))}
          </details>
        </nav>

        <div className="p-4 border-t border-slate-200 dark:border-white/10 space-y-2.5">
          <button
            type="button"
            onClick={handleLoadDemo}
            className="w-full inline-flex items-center justify-center gap-2 px-3 py-2 rounded-lg border border-violet-500/30 bg-violet-500/10 hover:bg-violet-500/20 text-xs font-medium text-violet-700 dark:text-violet-300 transition-colors whitespace-nowrap"
          >
            <Sparkles className="h-3.5 w-3.5" />
            {t.loadDemo}
          </button>
          <div className="text-[11px] text-slate-500 dark:text-zinc-500 leading-snug">
            {t.localModeLabel}
          </div>
        </div>
      </aside>

      {/* Mobile Drawer */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div
            className="fixed inset-0 bg-black/70"
            onClick={() => setMobileMenuOpen(false)}
          />
          <aside className="vfx-sidebar relative z-10 w-64 max-w-[80vw] bg-white dark:bg-[#0D0E14] border-r border-slate-200 dark:border-white/10 flex flex-col">
            <div className="px-4 py-4 border-b border-slate-200 dark:border-white/10 flex items-center justify-between">
              <div className="flex items-center gap-2 min-w-0">
                <img src="/vfx-logo.webp" alt="VFX" className="h-12 w-16 object-contain shrink-0" />
                <span className="text-[11px] text-slate-500 dark:text-zinc-400 truncate">{t.brandSubtitle}</span>
              </div>
              <button
                type="button"
                aria-label={tx("Close navigation menu")}
                onClick={() => setMobileMenuOpen(false)}
                className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-100 dark:hover:bg-white/5"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <nav aria-label={tx("Mobile Navigation")} className="vfx-nav flex-1 min-h-0 overflow-y-auto p-3 space-y-2">
              <details className="vfx-nav-group" open>
                <summary>شروع و دستیار</summary>
                {[navItems[0], navItems[1]].map((item) => (
                  <button key={item.id} type="button" onClick={() => { setActivePage(item.id); setMobileMenuOpen(false); }} className={`vfx-nav-link ${activePage === item.id ? 'is-active' : ''}`}>
                    {item.icon}<span>{item.label}</span>
                  </button>
                ))}
              </details>
              <details className="vfx-nav-group">
                <summary>استودیو و تولید</summary>
                <button type="button" onClick={() => { setActivePage('studio'); setMobileMenuOpen(false); }} className="vfx-nav-link">{navItems[2].icon}<span>{navItems[2].label}</span></button>
                <details className="vfx-nav-subgroup">
                  <summary>مراحل استودیو</summary>
                  {studioSteps.map((step) => (
                    <button key={step.id} type="button" onClick={() => { setActivePage('studio'); setStudioStep(step.id); setMobileMenuOpen(false); }} className="vfx-nav-link vfx-nav-nested">
                      <span className="vfx-nav-step">{step.num}</span><span>{step.label}</span>
                    </button>
                  ))}
                </details>
              </details>
              <details className="vfx-nav-group">
                <summary>کتابخانه و پروژه‌ها</summary>
                {[navItems[3], navItems[4]].map((item) => (
                  <button key={item.id} type="button" onClick={() => { setActivePage(item.id); setMobileMenuOpen(false); }} className="vfx-nav-link">
                    {item.icon}<span>{item.label}</span>
                  </button>
                ))}
              </details>
              <details className="vfx-nav-group">
                <summary>تنظیمات و اتصال‌ها</summary>
                {[navItems[5], navItems[6], navItems[7]].map((item) => (
                  <button key={item.id} type="button" onClick={() => { setActivePage(item.id); setMobileMenuOpen(false); }} className="vfx-nav-link">
                    {item.icon}<span>{item.label}</span>
                  </button>
                ))}
              </details>
            </nav>
            <div className="p-3 border-t border-slate-200 dark:border-white/10">
              <button
                type="button"
                onClick={handleLoadDemo}
                className="w-full inline-flex items-center justify-center gap-2 px-3 py-2 rounded-lg bg-violet-600 text-white text-xs font-medium"
              >
                <Sparkles className="h-3.5 w-3.5" />
                {t.loadDemo}
              </button>
            </div>
          </aside>
        </div>
      )}

      {/* Main Content Area */}
      <div className="flex-1 flex flex-col min-w-0 min-h-0 overflow-hidden">
        {/* Top Bar */}
        <header className="vfx-topbar h-14 shrink-0 border-b border-slate-200 dark:border-white/10 bg-white/80 dark:bg-[#0D0E14]/90 px-4 sm:px-6 flex items-center justify-between gap-4 z-30">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              aria-label={tx("Open navigation menu")}
              onClick={() => setMobileMenuOpen(true)}
              className="lg:hidden p-2 rounded-lg border border-slate-200 dark:border-white/10 text-slate-700 dark:text-zinc-200"
            >
              <Menu className="h-4 w-4" />
            </button>
            <div className="flex items-center gap-2 text-xs min-w-0">
              <span className="text-slate-500 dark:text-zinc-400 hidden sm:inline">{tx("Workspace")}</span>
              <span className="text-slate-400 hidden sm:inline" aria-hidden="true">/</span>
              <span className="font-semibold text-slate-900 dark:text-zinc-100 truncate">
                {pageTitleMap[activePage]}
              </span>
              {activePage === 'studio' && activeProject.isDemo && (
                <>
                  <span aria-hidden="true" className="text-slate-400">·</span>
                  <span className="text-amber-600 dark:text-amber-400 font-medium whitespace-nowrap shrink-0">
                    {t.demoTag}
                  </span>
                </>
              )}
            </div>
          </div>

          <div className="flex items-center gap-3 shrink-0">
            <span className="hidden sm:inline text-xs font-mono-tabular text-slate-500 dark:text-zinc-400">
              {saveState === 'saving' ? t.saving : t.saved}
            </span>
            <button
              type="button"
              onClick={handleCreateNewProject}
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-violet-600 hover:bg-violet-700 text-white text-xs font-medium transition-colors whitespace-nowrap shrink-0"
            >
              <PlusCircle className="h-3.5 w-3.5" />
              {t.navNewProject}
            </button>
          </div>
        </header>

        {/* Viewport Body */}
        <main className="vfx-main flex-1 min-h-0 p-3 sm:p-4 lg:p-4 max-w-none w-full mx-auto space-y-4 overflow-y-auto overflow-x-hidden">
          {activePage === 'home' && (
            <StartPage
              projects={projects}
              activeProject={activeProject}
              providerCount={Object.values(providerAvailability).filter(Boolean).length}
              onOpenStudio={() => setActivePage('studio')}
              onOpenAgent={() => setActivePage('agent')}
              onOpenProjects={() => setActivePage('projects')}
              onContinueProject={(project) => {
                setActiveProject(project);
                setProjectStarted(true);
                setStudioStep('assets');
                setActivePage('studio');
              }}
              onCreateProject={handleCreateNewProject}
            />
          )}

          {activePage === 'agent' && (
            <AgentWorkspace
              project={activeProject}
              projects={projects}
              models={models}
              connections={connections}
              routing={routing}
              providerKey={promptProviderKey}
              providerName={promptConnection.name}
              modelName={promptConnection.modelName}
              providerAvailability={providerAvailability}
              onUpdateProject={updateActiveProject}
              onCreateProject={handleAgentCreateProject}
              onSwitchProject={handleAgentSwitchProject}
              onRenameProject={handleAgentRenameProject}
              onDuplicateProject={handleAgentDuplicateProject}
              onToggleArchiveProject={handleAgentToggleArchiveProject}
              onUpdateRouting={handleUpdateRouting}
              onNavigateToStudioStep={handleAgentNavigateToStudioStep}
              onOpenApiHub={() => setActivePage('api-hub')}
            />
          )}

          {activePage === 'studio' && (
            <div className="vfx-studio-workspace h-full min-h-0 flex flex-col gap-3 overflow-hidden">
              {/* Studio Header & Stepper */}
              <div className="flex shrink-0 flex-wrap items-center justify-between gap-3">
                <div>
                  <h1 className="text-lg font-semibold text-slate-900 dark:text-zinc-100">
                    {activeProject.name || 'Untitled Music Video'}
                  </h1>
                  <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-slate-500 dark:text-zinc-400 font-mono-tabular">
                    <span>ID: {activeProject.id}</span>
                    <span aria-hidden="true">·</span>
                    <span>{activeProject.assets.length} asset(s)</span>
                    <span aria-hidden="true">·</span>
                    <span>{activeProject.shots.length} shot(s)</span>
                    <span aria-hidden="true">·</span>
                    <span>
                      {tx("AI Providers")}: {Object.values(providerAvailability).filter(Boolean).length}/3
                    </span>
                  </div>
                </div>

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={handleLoadDemo}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 dark:border-white/10 text-xs font-medium text-slate-700 dark:text-zinc-200 hover:bg-slate-100 dark:hover:bg-white/5 whitespace-nowrap shrink-0"
                  >
                    <Sparkles className="h-3.5 w-3.5 text-violet-500" />
                    {t.loadDemo}
                  </button>
                  <button
                    type="button"
                    onClick={() => saveLocalProject(activeProject).then(() => setSaveState('saved'))}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 dark:border-white/10 text-xs font-medium text-slate-700 dark:text-zinc-200 hover:bg-slate-100 dark:hover:bg-white/5 whitespace-nowrap shrink-0"
                  >
                    <Save className="h-3.5 w-3.5" />
                    {t.saveProject}
                  </button>
                </div>
              </div>

              <div className="vfx-stepper shrink-0 flex items-center justify-between gap-3">
                <details className="vfx-step-dropdown">
                  <summary>
                    <span className="vfx-step-count">{String(currentStepIdx + 1).padStart(2, '0')} / 05</span>
                    <span className="min-w-0 truncate">{studioSteps[currentStepIdx]?.label}</span>
                    <span className="vfx-chevron">⌄</span>
                  </summary>
                  <div className="vfx-step-menu">
                    {studioSteps.map((step) => (
                      <button key={step.id} type="button" aria-current={studioStep === step.id ? 'step' : undefined} onClick={() => setStudioStep(step.id)}>
                        <span>{step.num}</span><span>{step.label}</span>
                      </button>
                    ))}
                  </div>
                </details>
                <div className="vfx-step-progress" aria-label={`مرحله ${currentStepIdx + 1} از ۵`}>
                  <div style={{ width: `${((currentStepIdx + 1) / studioSteps.length) * 100}%` }} />
                </div>
                <span className="vfx-step-total">۵ مرحله</span>
              </div>

              <div className="vfx-studio-stage flex-1 min-h-0 overflow-y-auto overscroll-contain pr-1">
              {/* Step A: Project Details */}
              {studioStep === 'details' && (
                <section className="vfx-panel rounded-xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#11131B] p-6 space-y-5">
                  <div className="border-b border-slate-200 dark:border-white/10 pb-3">
                    <h2 className="text-base font-semibold text-slate-900 dark:text-zinc-100">
                      {tx("Step 1 — Project Details")}
                    </h2>
                    <p className="text-xs text-slate-500 dark:text-zinc-400">
                      {tx("Define your music video concept, target prompt language, and genre baseline.")}
                    </p>
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    <label className="block">
                      <span className="text-xs font-medium text-slate-700 dark:text-zinc-300">{tx("Project Name")}</span>
                      <input
                        type="text"
                        value={activeProject.name}
                        onChange={(e) => updateActiveProject({ name: e.target.value })}
                        placeholder={tx("e.g., Neon Echoes — Official Music Video")}
                        className="mt-1 w-full rounded-lg border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-black/30 px-3 py-2 text-sm text-slate-900 dark:text-zinc-100 focus:outline-none focus:border-violet-500"
                      />
                    </label>

                    <label className="block">
                      <span className="text-xs font-medium text-slate-700 dark:text-zinc-300">
                        {tx("Music Genre / Video Style")}
                      </span>
                      <input
                        type="text"
                        value={activeProject.musicGenreStyle}
                        onChange={(e) => updateActiveProject({ musicGenreStyle: e.target.value })}
                        placeholder={tx("e.g., Dark Synth Pop, Acoustic Ballad, Drill")}
                        className="mt-1 w-full rounded-lg border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-black/30 px-3 py-2 text-sm text-slate-900 dark:text-zinc-100 focus:outline-none focus:border-violet-500"
                      />
                    </label>

                    <div className="block">
<span className="text-xs font-medium text-slate-700 dark:text-zinc-300">{tx('Prompt Output Language')}</span>
<div className="mt-1 rounded-lg border border-slate-200 dark:border-white/10 bg-slate-100 dark:bg-black/40 px-3 py-2 text-sm font-semibold text-slate-700 dark:text-zinc-200">English</div>
<p className="mt-1 text-[11px] text-slate-500 dark:text-zinc-400">{tx('Prompt language is fixed to English. The interface language does not change generated prompts.')}</p>
</div>

                    <div className="block">
                      <span className="text-xs font-medium text-slate-700 dark:text-zinc-300">
                        {tx("Created Timestamp & Project ID")}
                      </span>
                      <div className="mt-1 rounded-lg border border-slate-200 dark:border-white/10 bg-slate-100 dark:bg-black/40 px-3 py-2 text-xs font-mono-tabular text-slate-600 dark:text-zinc-400">
                        {activeProject.id} · {new Date(activeProject.createdAt).toLocaleString()}
                      </div>
                    </div>
                  </div>

                  <label className="block">
                    <span className="text-xs font-medium text-slate-700 dark:text-zinc-300">
                      {tx("Director Treatment / Optional Notes")}
                    </span>
                    <textarea
                      rows={3}
                      value={activeProject.description}
                      onChange={(e) => updateActiveProject({ description: e.target.value })}
                      placeholder={tx("Describe narrative arc, mood shifts, or lyrical themes...")}
                      className="mt-1 w-full rounded-lg border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-black/30 px-3 py-2 text-sm text-slate-900 dark:text-zinc-100 focus:outline-none focus:border-violet-500"
                    />
                  </label>
                </section>
              )}

              {/* Step B: Upload Assets */}
              {studioStep === 'assets' && (
                <AssetUploaderStep
                  project={activeProject}
                  onUpdateAssets={(assets) => updateActiveProject({ assets })}
                />
              )}

              {/* Step C: Analysis Workspace */}
              {studioStep === 'analysis' && (
                <AnalysisWorkspaceStep
                  project={activeProject}
                  providerKey={analysisProviderKey}
                  providerName={analysisConnection.name}
                  modelName={analysisConnection.modelName}
                  providerConfigured={analysisProviderConfigured}
                  onUpdateAnalysis={(analysis) => updateActiveProject({ analysis })}
                />
              )}

              {/* Step D: Camera & Direction Studio */}
              {studioStep === 'camera' && (
                <CameraAndSettingsStep
                  project={activeProject}
                  models={models}
                  onUpdateCamera={(cameraDirection) => updateActiveProject({ cameraDirection })}
                  onUpdateCameraScene={(cameraScene) => updateActiveProject({ cameraScene })}
                  onUpdateProCamera={(proCamera) => updateActiveProject({ proCamera })}
                  onUpdateCinematicLook={(cinematicLook) => updateActiveProject({ cinematicLook })}
                  onUpdatePerformance={(performanceDirection) => updateActiveProject({ performanceDirection })}
                  onUpdateSettings={(settings) => updateActiveProject({ settings })}
                />
              )}

              {/* Step E: Shot Planner & Prompt Output */}
              {studioStep === 'output' && (
                <PromptOutputStep
                  project={activeProject}
                  models={models}
                  providerKey={promptProviderKey}
                  providerName={promptConnection.name}
                  modelName={promptConnection.modelName}
                  providerConfigured={promptProviderConfigured}
                  onUpdateProject={updateActiveProject}
                />
              )}

              {/* Bottom Step Footer */}
              <div className="flex items-center justify-between pt-2 border-t border-slate-200 dark:border-white/10">
                <button
                  type="button"
                  disabled={currentStepIdx <= 0}
                  onClick={() => setStudioStep(studioSteps[currentStepIdx - 1].id)}
                  className="px-4 py-2 rounded-lg border border-slate-200 dark:border-white/10 text-xs font-medium text-slate-700 dark:text-zinc-200 hover:bg-slate-100 dark:hover:bg-white/5 disabled:opacity-40 whitespace-nowrap shrink-0"
                >
                  {t.prevStep}
                </button>
                <button
                  type="button"
                  disabled={currentStepIdx >= studioSteps.length - 1}
                  onClick={() => setStudioStep(studioSteps[currentStepIdx + 1].id)}
                  className="px-4 py-2 rounded-lg bg-violet-600 hover:bg-violet-700 disabled:opacity-40 text-white text-xs font-medium whitespace-nowrap shrink-0"
                >
                  {t.nextStep}
                </button>
              </div>
              </div>
            </div>
          )}

          {activePage === 'projects' && (
            <MyProjectsPage
              projects={projects}
              activeProjectId={activeProject.id}
              onOpenProject={(proj) => {
                setActiveProject(proj);
                setProjectStarted(true);
                setStudioStep('assets');
                setActivePage('studio');
              }}
              onCreateNew={handleCreateNewProject}
              onDuplicateProject={handleDuplicateProject}
              onRenameProject={handleRenameProject}
              onToggleArchiveProject={handleToggleArchive}
              onDeleteProject={handleDeleteProject}
            />
          )}

          {activePage === 'templates' && (
            <TemplatesPage uiLanguage={appSettings.uiLanguage} onApplyTemplate={handleApplyTemplate} />
          )}

          {activePage === 'api-hub' && (
            <ApiHubPage
              role={appSettings.activeRolePreview}
              connections={connections}
              models={models}
              routing={routing}
              onUpdateConnections={handleUpdateConnections}
              onUpdateModels={setModels}
              onUpdateRouting={handleUpdateRouting}
            />
          )}

          {activePage === 'settings' && (
            <SettingsPage
              settings={appSettings}
              onUpdateSettings={handleUpdateAppSettings}
              onClearLocalData={handleClearLocalData}
            />
          )}

          {activePage === 'about' && <AboutPage />}
        </main>
      </div>
    </div>
    </UiLanguageContext.Provider>
  );
}
