import { useMemo, useState } from 'react';
import { Aperture, Camera, Film, Focus, Info, Move, Search, Sparkles, Sun, X } from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import type { CinematicLookCategoryId, CinematicLookConfig } from '../../types/studio';
import { CINEMATIC_LOOK_CATALOG, CINEMATIC_LOOK_CATEGORIES } from '../../lib/cinematic-look-catalog';
import { useUiLanguage, translateUiText } from '../../lib/i18n';

interface Props { value?: CinematicLookConfig; onChange: (value: CinematicLookConfig) => void; }
const icons: Record<CinematicLookCategoryId, LucideIcon> = { lighting: Sun, lenses: Camera, diffusion: Focus, refraction: Sparkles, motion: Move, film: Film };

export function CinematicLookLibrary({ value, onChange }: Props) {
  const lang = useUiLanguage();
  const tx = (text: string) => translateUiText(lang, text);
  const [category, setCategory] = useState<'all' | CinematicLookCategoryId>('all');
  const [query, setQuery] = useState('');
  const [detailId, setDetailId] = useState<string | null>(null);
  const selectedIds = Array.isArray(value?.selectedItemIds)
    ? [...new Set(value.selectedItemIds.filter((id) => CINEMATIC_LOOK_CATALOG.some((item) => item.id === id)))]
    : [];
  const selected = useMemo(() => new Set(selectedIds), [selectedIds]);
  const selectedItems = CINEMATIC_LOOK_CATALOG.filter((item) => selected.has(item.id));
  const needle = query.trim().toLocaleLowerCase();
  const items = useMemo(() => CINEMATIC_LOOK_CATALOG.filter((item) =>
    (category === 'all' || item.category === category) &&
    (!needle || [item.name,item.descriptionFa,item.useCaseFa,item.descriptionEn,item.useCaseEn].join(' ').toLocaleLowerCase().includes(needle))
  ), [category, needle]);
  const detail = CINEMATIC_LOOK_CATALOG.find((item) => item.id === detailId);
  const update = (ids: string[]) => onChange({ version: 1, selectedItemIds: [...new Set(ids)] });
  const toggle = (id: string) => update(selected.has(id) ? selectedIds.filter((x) => x !== id) : [...selectedIds,id]);
  const count = (id: CinematicLookCategoryId) => selectedItems.filter((item) => item.category === id).length;
  const selectCategory = () => update([...selectedIds,...CINEMATIC_LOOK_CATALOG.filter((item) => item.category === category).map((item) => item.id)]);
  const clearCategory = () => { const ids = new Set(CINEMATIC_LOOK_CATALOG.filter((item) => item.category === category).map((item) => item.id)); update(selectedIds.filter((id) => !ids.has(id))); };

  return <section className="rounded-xl border border-violet-300/70 dark:border-violet-400/25 bg-white dark:bg-[#11131B] p-5 space-y-5">
    <header className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-200 dark:border-white/10 pb-4">
      <div className="flex gap-3"><div className="rounded-xl bg-violet-500/10 p-2.5 text-violet-500"><Aperture className="h-5 w-5"/></div><div>
        <h2 className="text-base font-semibold text-slate-900 dark:text-zinc-100">{tx('Cinematic Look Library')}</h2>
        <p className="mt-1 max-w-2xl text-xs leading-5 text-slate-500 dark:text-zinc-400">{tx('Choose cinematic lighting, lens, diffusion, optical, motion, and film techniques for this project.')}</p>
      </div></div>
      <span className="rounded-lg bg-violet-500/10 px-3 py-2 text-xs font-semibold text-violet-700 dark:text-violet-300">{selectedIds.length} / 34 {tx('selected')}</span>
    </header>

    <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3">
      <button type="button" onClick={() => setCategory('all')} className={`rounded-lg border p-3 text-left ${category==='all'?'border-violet-500 bg-violet-500/10':'border-slate-200 dark:border-white/10'}`}>
        <div className="flex justify-between text-xs font-semibold"><span>{tx('All techniques')}</span><span>{selectedIds.length} / 34</span></div><p className="mt-1 text-[11px] text-slate-500">{tx('Browse the complete library')}</p>
      </button>
      {CINEMATIC_LOOK_CATEGORIES.map((item) => { const Icon=icons[item.id]; const total=CINEMATIC_LOOK_CATALOG.filter((x)=>x.category===item.id).length; return <button key={item.id} type="button" onClick={()=>setCategory(item.id)} className={`rounded-lg border p-3 text-left ${category===item.id?'border-violet-500 bg-violet-500/10':'border-slate-200 dark:border-white/10'}`}>
        <div className="flex items-center justify-between gap-2"><span className="flex items-center gap-2 text-xs font-semibold"><Icon className="h-4 w-4 text-violet-500"/>{lang==='fa'?item.labelFa:item.label}</span><span className="text-[11px] text-slate-500">{count(item.id)} / {total}</span></div><p className="mt-1 text-[11px] text-slate-500 dark:text-zinc-400">{lang==='fa'?item.descriptionFa:item.descriptionEn}</p>
      </button>; })}
    </div>

    <div className="flex flex-col gap-2 sm:flex-row">
      <label className="flex min-w-0 flex-1 items-center gap-2 rounded-lg border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-black/20 px-3"><Search className="h-4 w-4 text-slate-400"/>
        <input type="search" value={query} onChange={(e)=>setQuery(e.target.value)} placeholder={tx('Search by technique or description...')} className="w-full bg-transparent py-2.5 text-xs outline-none"/>
        {query && <button type="button" onClick={()=>setQuery('')} aria-label={tx('Clear search')}><X className="h-4 w-4"/></button>}
      </label>
      <div className="flex flex-wrap gap-2">
        {category==='all' ? <button type="button" onClick={()=>update(CINEMATIC_LOOK_CATALOG.map(x=>x.id))} className="rounded-lg border border-violet-500/40 px-3 py-2 text-xs text-violet-700 dark:text-violet-300">{tx('Select all 34')}</button> : <>
          <button type="button" onClick={selectCategory} className="rounded-lg border border-violet-500/40 px-3 py-2 text-xs text-violet-700 dark:text-violet-300">{tx('Select category')}</button>
          <button type="button" onClick={clearCategory} className="rounded-lg border border-slate-200 dark:border-white/10 px-3 py-2 text-xs">{tx('Clear category')}</button>
        </>}
        <button type="button" onClick={()=>update([])} disabled={!selectedIds.length} className="rounded-lg border border-slate-200 dark:border-white/10 px-3 py-2 text-xs disabled:opacity-40">{tx('Clear all')}</button>
      </div>
    </div>

    <div className="flex items-center justify-between gap-2"><h3 className="text-sm font-semibold">{category==='all'?tx('All techniques'):(lang==='fa'?CINEMATIC_LOOK_CATEGORIES.find(x=>x.id===category)?.labelFa:CINEMATIC_LOOK_CATEGORIES.find(x=>x.id===category)?.label)}</h3><span className="text-[11px] text-slate-500">{items.length} {tx('techniques shown')}</span></div>
    {items.length ? <div className="grid grid-cols-1 gap-3 md:grid-cols-2">{items.map(item=>{const active=selected.has(item.id);return <article key={item.id} className={`rounded-lg border p-3 ${active?'border-violet-500/70 bg-violet-500/5':'border-slate-200 dark:border-white/10 bg-slate-50/60 dark:bg-[#161923]'}`}>
      <div className="flex items-start gap-3"><input type="checkbox" checked={active} onChange={()=>toggle(item.id)} aria-label={tx('Select')+' '+item.name} className="mt-1 h-4 w-4 rounded border-slate-300 text-violet-600"/>
        <div className="min-w-0 flex-1"><div className="flex flex-wrap items-center justify-between gap-2"><h4 className="text-xs font-semibold text-slate-900 dark:text-zinc-100">{item.name}</h4><button type="button" onClick={()=>setDetailId(item.id)} className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-[11px] text-violet-700 dark:text-violet-300"><Info className="h-3.5 w-3.5"/>{tx('Details')}</button></div>
          <p className="mt-1 text-[11px] leading-5 text-slate-600 dark:text-zinc-300">{lang==='fa'?item.descriptionFa:item.descriptionEn}</p><p className="mt-1 text-[10px] leading-4 text-slate-500 dark:text-zinc-400">{lang==='fa'?item.useCaseFa:item.useCaseEn}</p>
        </div></div>
    </article>;})}</div> : <div className="rounded-lg border border-dashed p-8 text-center text-xs text-slate-500">{tx('No techniques match this search.')}</div>}

    {!!selectedItems.length && <div className="rounded-lg border border-slate-200 dark:border-white/10 p-3 space-y-2"><div className="flex justify-between"><h3 className="text-xs font-semibold">{tx('Selected techniques')}</h3><span className="text-[11px] text-slate-500">{selectedItems.length} / 34</span></div><div className="flex flex-wrap gap-1.5">{selectedItems.map(item=><button key={item.id} type="button" onClick={()=>toggle(item.id)} className="inline-flex items-center gap-1 rounded-full border border-violet-500/30 bg-violet-500/10 px-2.5 py-1 text-[10px] text-violet-800 dark:text-violet-200">{item.name}<X className="h-3 w-3"/></button>)}</div></div>}
    <p className="rounded-lg bg-slate-100/80 p-3 text-[11px] leading-5 text-slate-600 dark:bg-white/5 dark:text-zinc-400">{tx('Selections define the project look palette. AI distributes techniques across suitable shots; it does not force every selected effect into every frame. Selected lenses are alternatives for different shots, not simultaneous lenses.')}</p>

    {detail && <div className="fixed inset-0 z-[100] flex items-center justify-center bg-black/70 p-4" role="presentation" onMouseDown={e=>{if(e.target===e.currentTarget)setDetailId(null);}}>
      <div role="dialog" aria-modal="true" aria-labelledby="look-detail-title" className="w-full max-w-xl rounded-2xl border border-slate-200 bg-white p-5 shadow-2xl dark:border-white/10 dark:bg-[#151823]">
        <div className="flex justify-between gap-3"><div><p className="text-[10px] font-semibold uppercase tracking-wider text-violet-600">{lang==='fa'?CINEMATIC_LOOK_CATEGORIES.find(x=>x.id===detail.category)?.labelFa:CINEMATIC_LOOK_CATEGORIES.find(x=>x.id===detail.category)?.label}</p><h3 id="look-detail-title" className="mt-1 text-base font-semibold">{detail.name}</h3></div><button type="button" onClick={()=>setDetailId(null)} aria-label={tx('Close details')}><X className="h-5 w-5"/></button></div>
        <div className="mt-4 space-y-3"><div><h4 className="text-xs font-semibold">{tx('What it does')}</h4><p className="mt-1 text-sm leading-7 text-slate-600 dark:text-zinc-300">{lang==='fa'?detail.descriptionFa:detail.descriptionEn}</p></div><div className="rounded-lg bg-violet-500/5 p-3"><h4 className="text-xs font-semibold">{tx('Typical use')}</h4><p className="mt-1 text-sm leading-6 text-slate-600 dark:text-zinc-300">{lang==='fa'?detail.useCaseFa:detail.useCaseEn}</p></div></div>
        <div className="mt-5 flex justify-end gap-2"><button type="button" onClick={()=>setDetailId(null)} className="rounded-lg border border-slate-200 dark:border-white/10 px-3 py-2 text-xs">{tx('Close')}</button><button type="button" onClick={()=>toggle(detail.id)} className="rounded-lg bg-violet-600 px-4 py-2 text-xs font-semibold text-white">{selected.has(detail.id)?tx('Remove from project'):tx('Add to project')}</button></div>
      </div>
    </div>}
  </section>;
}
