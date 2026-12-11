import {
  ArrowRight,
  Bot,
  Camera,
  Clapperboard,
  FolderKanban,
  ImagePlus,
  MessageSquareText,
  Sparkles,
  Wand2,
} from 'lucide-react';
import type { Project } from '../../types/studio';

interface StartPageProps {
  projects: Project[];
  activeProject: Project;
  providerCount: number;
  onOpenStudio: () => void;
  onOpenAgent: () => void;
  onOpenProjects: () => void;
  onContinueProject: (project: Project) => void;
  onCreateProject: () => void;
}

export function StartPage({
  projects,
  activeProject,
  providerCount,
  onOpenStudio,
  onOpenAgent,
  onOpenProjects,
  onContinueProject,
  onCreateProject,
}: StartPageProps) {
  const recentProjects = projects.filter((project) => project.status !== 'Archived').slice(0, 3);
  const lastProject = projects.find((project) => project.id === activeProject.id) ?? projects[0];

  return (
    <div className="mx-auto flex h-full min-h-0 w-full max-w-6xl flex-col gap-3 overflow-y-auto py-1">
      <section className="relative shrink-0 overflow-hidden rounded-[22px] border border-violet-500/20 bg-[#100C1C] p-5 sm:p-6 lg:p-7">
        <div aria-hidden="true" className="pointer-events-none absolute -right-20 -top-24 h-80 w-80 rounded-full bg-violet-600/20 blur-3xl" />
        <div aria-hidden="true" className="pointer-events-none absolute -bottom-32 left-1/4 h-72 w-72 rounded-full bg-indigo-600/10 blur-3xl" />
        <div className="relative z-10 max-w-3xl">
          <div className="inline-flex items-center gap-2 rounded-full border border-violet-400/25 bg-violet-400/10 px-3 py-1.5 text-[11px] font-semibold tracking-wide text-violet-200">
            <Sparkles className="h-3.5 w-3.5" />
            VFX CREATIVE WORKSPACE
          </div>
          <h1 className="mt-4 text-2xl font-semibold tracking-tight text-white sm:text-3xl lg:text-4xl">
            ایده‌ات را به یک موزیک‌ویدیوی دقیق تبدیل کن.
          </h1>
          <p className="mt-3 max-w-2xl text-xs leading-6 text-zinc-300 sm:text-sm">
            از رفرنس و کارگردانی دوربین تا شات‌لیست و پرامپت نهایی؛ همه‌چیز در یک فضای کاری.
            می‌توانی دستی کار کنی یا تمام مسیر را به AI Agent بسپاری.
          </p>
          <div className="mt-5 flex flex-wrap gap-2">
            <button
              type="button"
              onClick={onOpenAgent}
              className="inline-flex items-center gap-2 rounded-xl bg-violet-600 px-5 py-3 text-sm font-semibold text-white shadow-lg shadow-violet-950/30 transition-colors hover:bg-violet-500"
            >
              <Bot className="h-4 w-4" />
              شروع با AI Agent
              <ArrowRight className="h-4 w-4" />
            </button>
            <button
              type="button"
              onClick={onOpenStudio}
              className="inline-flex items-center gap-2 rounded-xl border border-white/15 bg-white/5 px-5 py-3 text-sm font-semibold text-zinc-100 transition-colors hover:bg-white/10"
            >
              <Clapperboard className="h-4 w-4" />
              ورود به استودیو
            </button>
          </div>
          <div className="mt-4 flex flex-wrap items-center gap-x-4 gap-y-1 text-[10px] text-zinc-400">
            <span className="inline-flex items-center gap-2"><span className="h-1.5 w-1.5 rounded-full bg-emerald-400" /> ذخیره‌سازی محلی پروژه‌ها</span>
            <span>{providerCount} ارائه‌دهنده AI آماده</span>
            <span>{projects.length} پروژه در این دستگاه</span>
          </div>
        </div>
        <div aria-hidden="true" className="pointer-events-none absolute bottom-5 right-6 hidden h-40 w-40 items-center justify-center rounded-full border border-violet-300/15 xl:flex">
          <div className="absolute h-40 w-40 rounded-full border border-violet-300/20" />
          <div className="absolute h-24 w-24 rounded-full border border-violet-300/25" />
          <div className="absolute h-3 w-3 rounded-full bg-violet-300 shadow-[0_0_35px_10px_rgba(167,139,250,.35)]" />
          <div className="absolute inset-x-7 top-1/2 h-px bg-violet-300/15" />
          <div className="absolute inset-y-7 left-1/2 w-px bg-violet-300/15" />
          <div className="absolute right-0 top-9 rounded-full border border-violet-300/20 bg-[#1B1430] p-3 text-violet-200"><Camera className="h-5 w-5" /></div>
          <div className="absolute bottom-5 left-2 rounded-full border border-violet-300/20 bg-[#1B1430] p-3 text-violet-200"><Wand2 className="h-5 w-5" /></div>
        </div>
      </section>

      <section className="grid shrink-0 gap-3 md:grid-cols-3">
        <button type="button" onClick={onOpenAgent} className="group rounded-xl border border-violet-500/20 bg-white p-4 text-right transition-colors hover:border-violet-500/50 dark:bg-[#11101A]">
          <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-violet-500/10 text-violet-500"><MessageSquareText className="h-5 w-5" /></div>
          <h2 className="mt-3 text-xs font-semibold text-slate-900 dark:text-zinc-100">همه‌چیز با یک گفت‌وگو</h2>
          <p className="mt-1.5 text-[11px] leading-5 text-slate-500 dark:text-zinc-400">پروژه بساز، رفرنس اضافه کن، دوربین را تنظیم کن و پرامپت بگیر؛ بدون رفت‌وآمد بین بخش‌ها.</p>
          <span className="mt-3 inline-flex items-center gap-1 text-[11px] font-semibold text-violet-600 dark:text-violet-300">باز کردن Agent <ArrowRight className="h-3.5 w-3.5" /></span>
        </button>
        <button type="button" onClick={onOpenStudio} className="group rounded-xl border border-slate-200 bg-white p-4 text-right transition-colors hover:border-violet-500/40 dark:border-white/10 dark:bg-[#11101A]">
          <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-indigo-500/10 text-indigo-500"><Camera className="h-5 w-5" /></div>
          <h2 className="mt-3 text-xs font-semibold text-slate-900 dark:text-zinc-100">کنترل دقیق و دستی</h2>
          <p className="mt-1.5 text-[11px] leading-5 text-slate-500 dark:text-zinc-400">به ابزارهای حرفه‌ای دوربین، Pro Camera، کتابخانه‌ی ۳۴ تکنیک تصویری و شات‌پلنر دسترسی داشته باش.</p>
          <span className="mt-3 inline-flex items-center gap-1 text-[11px] font-semibold text-violet-600 dark:text-violet-300">ورود به استودیو <ArrowRight className="h-3.5 w-3.5" /></span>
        </button>
        <button type="button" onClick={onOpenProjects} className="group rounded-xl border border-slate-200 bg-white p-4 text-right transition-colors hover:border-violet-500/40 dark:border-white/10 dark:bg-[#11101A]">
          <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-cyan-500/10 text-cyan-500"><FolderKanban className="h-5 w-5" /></div>
          <h2 className="mt-3 text-xs font-semibold text-slate-900 dark:text-zinc-100">پروژه‌ها و خروجی‌ها</h2>
          <p className="mt-1.5 text-[11px] leading-5 text-slate-500 dark:text-zinc-400">پروژه‌های قبلی را ادامه بده، کپی بگیر یا خروجی‌های ذخیره‌شده را مدیریت کن.</p>
          <span className="mt-3 inline-flex items-center gap-1 text-[11px] font-semibold text-violet-600 dark:text-violet-300">مشاهده پروژه‌ها <ArrowRight className="h-3.5 w-3.5" /></span>
        </button>
      </section>

      <section className="min-h-0 flex-1 overflow-y-auto rounded-xl border border-slate-200 bg-white p-4 dark:border-white/10 dark:bg-[#11101A]">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-semibold text-slate-900 dark:text-zinc-100">ادامه‌ی کار</h2>
            <p className="mt-1 text-xs text-slate-500 dark:text-zinc-400">پروژه‌های ذخیره‌شده روی همین دستگاه.</p>
          </div>
          <button type="button" onClick={onOpenProjects} className="text-xs font-semibold text-violet-600 hover:text-violet-500 dark:text-violet-300">همه‌ی پروژه‌ها</button>
        </div>
        {recentProjects.length > 0 ? (
          <div className="mt-3 grid gap-2 md:grid-cols-3">
            {recentProjects.map((project) => (
              <button key={project.id} type="button" onClick={() => onContinueProject(project)} className="rounded-xl border border-slate-200 bg-slate-50 p-4 text-right transition-colors hover:border-violet-500/40 dark:border-white/10 dark:bg-black/20">
                <div className="flex items-center justify-between gap-2">
                  <span className="truncate text-sm font-semibold text-slate-900 dark:text-zinc-100">{project.name}</span>
                  <span className="shrink-0 rounded-md border border-violet-500/20 bg-violet-500/10 px-2 py-1 text-[10px] text-violet-600 dark:text-violet-300">{project.status}</span>
                </div>
                <div className="mt-3 flex flex-wrap gap-3 text-[11px] text-slate-500 dark:text-zinc-400">
                  <span>{project.assets.length} رفرنس</span>
                  <span>{project.shots.length} شات</span>
                  <span>{project.activePromptDraft.finalPrompt ? 'پرامپت آماده' : 'پیش‌نویس'}</span>
                </div>
              </button>
            ))}
          </div>
        ) : (
          <div className="mt-5 flex flex-col items-start gap-3 rounded-xl border border-dashed border-slate-300 p-5 dark:border-white/15">
            <div className="text-sm font-medium text-slate-800 dark:text-zinc-200">هنوز پروژه‌ای نساخته‌ای.</div>
            <p className="text-xs text-slate-500 dark:text-zinc-400">می‌توانی از استودیو شروع کنی یا از Agent بخواهی پروژه را با چند جمله برایت بسازد.</p>
            <button type="button" onClick={onCreateProject} className="inline-flex items-center gap-2 rounded-lg bg-violet-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-violet-500">
              <ImagePlus className="h-3.5 w-3.5" /> ساخت پروژه‌ی اول
            </button>
          </div>
        )}
        {lastProject && projects.length > 0 && (
          <p className="mt-4 text-[10px] text-slate-400">آخرین پروژه‌ی انتخاب‌شده: {lastProject.name}</p>
        )}
      </section>
    </div>
  );
}
