import { useMemo, useState } from 'react';
import {
  Archive,
  Copy,
  Edit3,
  FolderOpen,
  Plus,
  Search,
  Trash2,
  Check,
  X,
} from 'lucide-react';
import type { Project, ProjectStatus } from '../../types/studio';
import { ConfirmDialog } from '../../components/ConfirmDialog';

import { useUiLanguage, translateUiText } from '../../lib/i18n';

interface MyProjectsPageProps {
  projects: Project[];
  activeProjectId: string;
  onOpenProject: (project: Project) => void;
  onCreateNew: () => void;
  onDuplicateProject: (project: Project) => void;
  onRenameProject: (projectId: string, nextName: string) => void;
  onToggleArchiveProject: (projectId: string) => void;
  onDeleteProject: (project: Project) => void;
}

export function MyProjectsPage({
  projects,
  activeProjectId,
  onOpenProject,
  onCreateNew,
  onDuplicateProject,
  onRenameProject,
  onToggleArchiveProject,
  onDeleteProject,
}: MyProjectsPageProps) {
  const uiLanguage = useUiLanguage();
  const tx = (value: string) => translateUiText(uiLanguage, value);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'All' | ProjectStatus>('All');
  const [sortBy, setSortBy] = useState<'updated' | 'name'>('updated');
  const [renamingId, setRenamingId] = useState<string | null>(null);
  const [renameValue, setRenameValue] = useState('');
  const [pendingDelete, setPendingDelete] = useState<Project | null>(null);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return projects
      .filter((p) => (statusFilter === 'All' ? true : p.status === statusFilter))
      .filter(
        (p) =>
          !q ||
          p.name.toLowerCase().includes(q) ||
          p.musicGenreStyle.toLowerCase().includes(q) ||
          p.createdAt.toLowerCase().includes(q),
      )
      .sort((a, b) => {
        if (sortBy === 'name') return a.name.localeCompare(b.name);
        return new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime();
      });
  }, [projects, search, statusFilter, sortBy]);

  const startRename = (p: Project) => {
    setRenamingId(p.id);
    setRenameValue(p.name);
  };

  const commitRename = (projectId: string) => {
    const trimmed = renameValue.trim();
    if (trimmed) {
      onRenameProject(projectId, trimmed);
    }
    setRenamingId(null);
  };

  return (
    <div className="vfx-page vfx-page-projects space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold text-slate-900 dark:text-zinc-100">{tx("My Projects")}</h1>
          <p className="mt-1 text-xs text-slate-500 dark:text-zinc-400">
            {tx("Stored locally in this browser (IndexedDB). Cloud sync is disabled unless Firebase Auth & Firestore are provisioned.")}
          </p>
        </div>
        <button
          type="button"
          onClick={onCreateNew}
          className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-violet-600 hover:bg-violet-700 text-white text-xs font-medium transition-colors whitespace-nowrap shrink-0"
        >
          <Plus className="h-4 w-4" />
          {tx("New Project")}
        </button>
      </div>

      {/* Filters & Search */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#11131B] p-3">
        <div className="relative flex-1 min-w-[220px]">
          <Search className="h-4 w-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="search"
            aria-label={tx("Search projects")}
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder={tx("Search by project name, genre, or date...")}
            className="w-full rounded-lg border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-black/30 pl-9 pr-3 py-2 text-xs text-slate-900 dark:text-zinc-100 focus:outline-none focus:border-violet-500"
          />
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-1 p-1 rounded-lg bg-slate-100 dark:bg-black/40 border border-slate-200 dark:border-white/10">
            {(['All', 'Draft', 'Analyzing', 'Ready', 'Error', 'Archived'] as const).map((st) => (
              <button
                key={st}
                type="button"
                onClick={() => setStatusFilter(st)}
                className={`px-2.5 py-1 rounded-md text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                  statusFilter === st
                    ? 'bg-white dark:bg-violet-600 text-slate-900 dark:text-white'
                    : 'text-slate-600 dark:text-zinc-400 hover:text-slate-900 dark:hover:text-zinc-100'
                }`}
              >
                {st}
              </button>
            ))}
          </div>

          <select
            aria-label={tx("Sort projects")}
            value={sortBy}
            onChange={(e) => setSortBy(e.target.value as 'updated' | 'name')}
            className="rounded-lg border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-black/30 px-3 py-2 text-xs text-slate-900 dark:text-zinc-100"
          >
            <option value="updated">{tx("Sort: Last Updated")}</option>
            <option value="name">{tx("Sort: Name (A–Z)")}</option>
          </select>
        </div>
      </div>

      {/* Project List */}
      {filtered.length === 0 ? (
        <div className="rounded-xl border border-dashed border-slate-300 dark:border-white/15 p-10 text-center space-y-3">
          <p className="text-sm font-medium text-slate-700 dark:text-zinc-200">
            {projects.length === 0 ? 'No saved projects in local browser storage yet' : 'No projects match your current filter'}
          </p>
          <p className="text-xs text-slate-500 dark:text-zinc-400">
            Create a new project or load the Demo Project in Studio to explore reference mapping and shot planning.
          </p>
          <button
            type="button"
            onClick={onCreateNew}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-violet-600 hover:bg-violet-700 text-white text-xs font-medium"
          >
            <Plus className="h-4 w-4" />
            {tx("Create First Project")}
          </button>
        </div>
      ) : (
        <div className="divide-y divide-slate-200 dark:divide-white/10 rounded-xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#11131B] overflow-hidden">
          {filtered.map((proj) => {
            const isActive = proj.id === activeProjectId;
            return (
              <div
                key={proj.id}
                className="p-4 flex flex-wrap items-center justify-between gap-4 hover:bg-slate-50 dark:hover:bg-white/[0.02] transition-colors"
              >
                <div className="min-w-0 flex-1 space-y-1">
                  {renamingId === proj.id ? (
                    <div className="flex items-center gap-2 max-w-md">
                      <input
                        type="text"
                        aria-label={tx("New project name")}
                        value={renameValue}
                        onChange={(e) => setRenameValue(e.target.value)}
                        onKeyDown={(e) => e.key === 'Enter' && commitRename(proj.id)}
                        className="flex-1 rounded-md border border-violet-500 bg-slate-50 dark:bg-black/40 px-2.5 py-1 text-sm text-slate-900 dark:text-zinc-100"
                      />
                      <button
                        type="button"
                        aria-label={`Save rename for ${proj.name}`}
                        onClick={() => commitRename(proj.id)}
                        className="p-1.5 rounded-md bg-violet-600 text-white"
                      >
                        <Check className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        aria-label={tx("Cancel rename")}
                        onClick={() => setRenamingId(null)}
                        className="p-1.5 rounded-md border border-slate-200 dark:border-white/10"
                      >
                        <X className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  ) : (
                    <div className="flex flex-wrap items-center gap-2">
                      <h3 className="text-sm font-semibold text-slate-900 dark:text-zinc-100 truncate">
                        {proj.name}
                      </h3>
                      {isActive && (
                        <span className="text-[11px] font-medium text-violet-600 dark:text-violet-400">
                          · Active in Studio
                        </span>
                      )}
                      {proj.isDemo && (
                        <span className="text-[11px] font-medium text-amber-600 dark:text-amber-400">
                          · Demo Data
                        </span>
                      )}
                    </div>
                  )}

                  <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 dark:text-zinc-400 font-mono-tabular">
                    <span>{proj.status}</span>
                    <span aria-hidden="true">·</span>
                    <span>{proj.musicGenreStyle || 'Unspecified style'}</span>
                    <span aria-hidden="true">·</span>
                    <span>{proj.assets.length} asset(s)</span>
                    <span aria-hidden="true">·</span>
                    <span>{proj.shots.length} shot(s)</span>
                    <span aria-hidden="true">·</span>
                    <span>{proj.promptVersions.length} version(s)</span>
                    <span aria-hidden="true">·</span>
                    <span>Updated {new Date(proj.updatedAt).toLocaleDateString()}</span>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => onOpenProject(proj)}
                    aria-label={`Open ${proj.name}`}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-violet-600 hover:bg-violet-700 text-white text-xs font-medium whitespace-nowrap shrink-0"
                  >
                    <FolderOpen className="h-3.5 w-3.5" />
                    {tx("Open")}
                  </button>
                  <button
                    type="button"
                    onClick={() => startRename(proj)}
                    aria-label={`Rename ${proj.name}`}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-white/10 text-xs text-slate-700 dark:text-zinc-200 hover:bg-slate-100 dark:hover:bg-white/5 whitespace-nowrap shrink-0"
                  >
                    <Edit3 className="h-3.5 w-3.5" />
                    {tx("Rename")}
                  </button>
                  <button
                    type="button"
                    onClick={() => onDuplicateProject(proj)}
                    aria-label={`Duplicate ${proj.name}`}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-white/10 text-xs text-slate-700 dark:text-zinc-200 hover:bg-slate-100 dark:hover:bg-white/5 whitespace-nowrap shrink-0"
                  >
                    <Copy className="h-3.5 w-3.5" />
                    {tx("Duplicate")}
                  </button>
                  <button
                    type="button"
                    onClick={() => onToggleArchiveProject(proj.id)}
                    aria-label={proj.status === 'Archived' ? `Unarchive ${proj.name}` : `Archive ${proj.name}`}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-white/10 text-xs text-slate-700 dark:text-zinc-200 hover:bg-slate-100 dark:hover:bg-white/5 whitespace-nowrap shrink-0"
                  >
                    <Archive className="h-3.5 w-3.5" />
                    {proj.status === 'Archived' ? 'Restore' : 'Archive'}
                  </button>
                  <button
                    type="button"
                    onClick={() => setPendingDelete(proj)}
                    aria-label={`Delete ${proj.name}`}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-red-500/20 text-xs text-red-500 hover:bg-red-500/10 whitespace-nowrap shrink-0"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                    {tx("Delete")}
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}

      <ConfirmDialog
        open={Boolean(pendingDelete)}
        title={tx("Delete Project Permanently?")}
        description={
          pendingDelete
            ? `This will permanently remove "${pendingDelete.name}", its prompt versions, and any local media files stored in IndexedDB.`
            : ''
        }
        confirmLabel="Delete Project"
        onConfirm={() => {
          if (pendingDelete) {
            onDeleteProject(pendingDelete);
            setPendingDelete(null);
          }
        }}
        onCancel={() => setPendingDelete(null)}
      />
    </div>
  );
}
