import type { UiLanguage } from '../types/studio';

export interface Translations {
  brandTitle: string;
  brandSubtitle: string;
  navNewProject: string;
  navMyProjects: string;
  navTemplates: string;
  navApiHub: string;
  navSettings: string;
  navAbout: string;
  loadDemo: string;
  saveProject: string;
  saved: string;
  saving: string;
  localModeLabel: string;
  stepDetails: string;
  stepAssets: string;
  stepAnalysis: string;
  stepCamera: string;
  stepOutput: string;
  nextStep: string;
  prevStep: string;
  analyzeWithAi: string;
  generatePromptAndShots: string;
  cancel: string;
  retry: string;
  copy: string;
  copied: string;
  exportJson: string;
  exportCsv: string;
  saveVersion: string;
  demoTag: string;
}

const EN: Translations = {
  brandTitle: 'FARAZ_VFX AI',
  brandSubtitle: 'Music Video Prompt Studio',
  navNewProject: 'New Project',
  navMyProjects: 'My Projects',
  navTemplates: 'Templates',
  navApiHub: 'API Hub',
  navSettings: 'Settings',
  navAbout: 'About / Help',
  loadDemo: 'Load Demo Project',
  saveProject: 'Save Project',
  saved: 'Saved locally',
  saving: 'Saving...',
  localModeLabel: 'Browser Local Storage (IndexedDB)',
  stepDetails: 'Project Details',
  stepAssets: 'Upload Assets',
  stepAnalysis: 'Analysis Workspace',
  stepCamera: 'Camera & Direction',
  stepOutput: 'Shot Plan & Prompt Output',
  nextStep: 'Continue',
  prevStep: 'Back',
  analyzeWithAi: 'Run AI Analysis',
  generatePromptAndShots: 'Generate Shot Plan & Prompts',
  cancel: 'Cancel',
  retry: 'Retry',
  copy: 'Copy',
  copied: 'Copied',
  exportJson: 'Export JSON',
  exportCsv: 'Export CSV',
  saveVersion: 'Save Version',
  demoTag: 'Demo Data',
};

const FA: Translations = {
  brandTitle: 'FARAZ_VFX AI',
  brandSubtitle: 'استودیو پرامپت موزیک‌ویدئو',
  navNewProject: 'پروژه جدید',
  navMyProjects: 'پروژه‌های من',
  navTemplates: 'قالب‌های آماده',
  navApiHub: 'مرکز API',
  navSettings: 'تنظیمات',
  navAbout: 'درباره / راهنما',
  loadDemo: 'بارگذاری پروژه دمو',
  saveProject: 'ذخیره پروژه',
  saved: 'ذخیره محلی انجام شد',
  saving: 'در حال ذخیره...',
  localModeLabel: 'ذخیره‌سازی محلی مرورگر (IndexedDB)',
  stepDetails: 'جزئیات پروژه',
  stepAssets: 'آپلود فایل‌ها',
  stepAnalysis: 'فضای تحلیل',
  stepCamera: 'کارگردانی دوربین',
  stepOutput: 'برنامه نما و پرامپت',
  nextStep: 'مرحله بعد',
  prevStep: 'مرحله قبل',
  analyzeWithAi: 'اجرای تحلیل هوش مصنوعی',
  generatePromptAndShots: 'تولید شات‌پلن و پرامپت',
  cancel: 'لغو',
  retry: 'تلاش مجدد',
  copy: 'کپی',
  copied: 'کپی شد',
  exportJson: 'خروجی JSON',
  exportCsv: 'خروجی CSV',
  saveVersion: 'ذخیره نسخه',
  demoTag: 'داده دمو',
};

export function getTranslations(lang: UiLanguage): Translations {
  return lang === 'fa' ? FA : EN;
}
