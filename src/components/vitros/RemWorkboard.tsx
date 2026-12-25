import { saveAs } from 'file-saver';
import { useAction } from 'convex/react';
import { ArrowDown, ArrowUp, Columns3, Eye, List, type LucideIcon, Pencil, Plus, Printer, Rows3, Search } from 'lucide-react';
import { useEffect, useRef, useState, type ElementType, type MouseEvent } from 'react';
import { api } from '../../../convex/_generated/api';
import { analyzerKind, LVCC_TYPES, progressStages, type RemKind } from '../../../convex/remProgressContract';
import { useRemCoreData } from '../../hooks/useRemCoreData';
import { boardCsv, isQuiet, matchesFilter, QUIET_DAYS, sortUnits, unitNoteCount, unitNotes, unitOrder, unitStage, unitType, type BoardFilter, type BoardUnit, type Sort, type SortKey } from '../../lib/remBoard';
import { ContextMenu, ContextMenuContent, ContextMenuItem, ContextMenuSeparator, ContextMenuShortcut, ContextMenuSub, ContextMenuSubContent, ContextMenuSubTrigger, ContextMenuTrigger } from '../ui/context-menu';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '../ui/dialog';
import { Menubar, MenubarCheckboxItem, MenubarContent, MenubarItem, MenubarMenu, MenubarRadioGroup, MenubarRadioItem, MenubarSeparator, MenubarShortcut, MenubarSub, MenubarSubContent, MenubarSubTrigger, MenubarTrigger } from '../ui/menubar';
import { CreateAnalyzerDialog } from './CreateAnalyzerDialog';
import { RemOperationalRecords } from './RemOperationalRecords';
import { RemPrintList, RemPrintSheets, usePrintDocument } from './RemPrint';
import { RemProgressDialog, remInputStyle } from './RemProgressDialog';
import { RemQuickLook } from './RemQuickLook';
import { overallText, RemStageSegment, RemStageTrack } from './RemStageTrack';
import { RemTaskNotes } from './RemTaskNotes';
import { latestUpdate, RemAge, RemTimestamp, remStamp } from './RemTimestamp';
import { theme } from './SharedComponents';

type View = 'tracker' | 'kanban' | 'list';
type Command = { label: string; keys?: string; disabled?: boolean; run: () => void };

const PRODUCTS: { value: RemKind; label: string }[] = [
  { value: 'analyzer', label: 'VITROS' },
  { value: 'vision', label: 'VISION' },
  { value: 'lvcc', label: 'LVCC / 450' },
];
const VIEWS: { value: View; label: string; icon: LucideIcon }[] = [
  { value: 'tracker', label: 'Tracker', icon: Rows3 },
  { value: 'kanban', label: 'Kanban', icon: Columns3 },
  { value: 'list', label: 'List', icon: List },
];
const FILTERS: { value: BoardFilter; label: string }[] = [
  { value: 'all', label: 'All' },
  { value: 'active', label: 'Active' },
  { value: 'complete', label: 'Complete' },
  { value: 'quiet', label: `No update in ${QUIET_DAYS} days` },
  { value: 'notes', label: 'Open notes' },
];
const SORTS: { value: string; label: string; sort: Sort }[] = [
  { value: 'serial', label: 'Serial number', sort: { key: 'serial', descending: false } },
  { value: 'oldest', label: 'Longest since update', sort: { key: 'updated', descending: false } },
  { value: 'newest', label: 'Most recently updated', sort: { key: 'updated', descending: true } },
  { value: 'progress', label: 'Most progress', sort: { key: 'progress', descending: true } },
  { value: 'order', label: 'Production order', sort: { key: 'order', descending: false } },
];
const COLUMNS: { key: SortKey; label: string; className: string }[] = [
  { key: 'serial', label: 'Serial', className: '' },
  { key: 'type', label: 'Type', className: 'hidden sm:table-cell' },
  { key: 'stage', label: 'Stage', className: '' },
  { key: 'progress', label: 'Progress', className: 'hidden md:table-cell' },
  { key: 'updated', label: 'Last updated', className: '' },
  { key: 'engineer', label: 'Last engineer', className: 'hidden lg:table-cell' },
  { key: 'order', label: 'Order', className: 'hidden lg:table-cell' },
];

const isMac = typeof navigator !== 'undefined' && /Mac|iPhone|iPad/.test(navigator.platform);
const mod = (key: string) => isMac ? `\u2318${key}` : `Ctrl+${key}`;
const coarse = () => window.matchMedia('(pointer: coarse)').matches;
const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`;

function SegmentedControl<T extends string>({ label, options, value, onChange }: { label: string; options: { value: T; label: string; icon?: LucideIcon }[]; value: T; onChange: (value: T) => void }) {
  return <div role="group" aria-label={label} className="rw-seg w-full sm:w-auto">{options.map(o => <button key={o.value} type="button" aria-pressed={value === o.value} className="rw-btn" onClick={() => onChange(o.value)}>{o.icon && <o.icon aria-hidden />}{o.label}</button>)}</div>;
}

function MenuCommand({ as: Item, shortcut: Shortcut, command }: { as: ElementType; shortcut: ElementType; command: Command }) {
  return <Item disabled={command.disabled} onSelect={command.run}>{command.label}{command.keys && <Shortcut>{command.keys}</Shortcut>}</Item>;
}

export function RemWorkboard({ initialKind = 'analyzer', initialView = 'tracker', kiosk = false, lvccOnly = false }: { initialKind?: RemKind; initialView?: View; kiosk?: boolean; lvccOnly?: boolean }) {
  const data = useRemCoreData();
  const { print, printDocument } = usePrintDocument();
  const [kind, setKind] = useState<RemKind>(initialKind);
  const [view, setView] = useState<View>(initialView);
  const [search, setSearch] = useState('');
  const [model, setModel] = useState('');
  const [filter, setFilter] = useState<BoardFilter>(kiosk ? 'active' : 'all');
  const [sort, setSort] = useState<Sort>(SORTS[0].sort);
  const [picked, setPicked] = useState<ReadonlySet<string>>(new Set());
  const [quickLookId, setQuickLookId] = useState<string | null>(null);
  const [dropStage, setDropStage] = useState<string | null>(null);
  const [selected, setSelected] = useState<{ id: string; title: string; noteStage?: string; moveTo?: string } | null>(null);
  const [noteSelection, setNoteSelection] = useState<{ id: string; title: string; stage: string } | null>(null);
  const [roster, setRoster] = useState<{ title: string; ids: string[] } | null>(null);
  const [createLvcc, setCreateLvcc] = useState(false);
  const [createAnalyzer, setCreateAnalyzer] = useState<'VITROS' | 'VISION' | null>(null);
  const anchor = useRef<string | null>(null);
  const dragging = useRef<BoardUnit | null>(null);
  const searchField = useRef<HTMLInputElement>(null);

  const stages = progressStages(kind);
  const all: BoardUnit[] = kind === 'lvcc' ? data.lvccItems : data.analyzers.filter(r => analyzerKind(r.analyzerType) === kind);
  const stageOf = (r: BoardUnit) => unitStage(r, kind);
  const found = all.filter(r => (!model || unitType(r) === model) && `${r.serialNumber} ${unitType(r)} ${unitOrder(r) ?? ''} ${r.progressEngineerName ?? ''}`.toLowerCase().includes(search.trim().toLowerCase()));
  const rows = sortUnits(found.filter(r => matchesFilter(r, filter)), sort, kind);
  const known = [...stages.map(s => s.label), 'Complete'];
  const columns = [...known, ...new Set(rows.map(stageOf).filter(s => !known.includes(s)))];
  // The order the arrow keys follow, one list per column.
  const lanes = view === 'kanban' ? columns.map(s => rows.filter(r => stageOf(r) === s)) : [rows];
  const chosen = rows.filter(r => picked.has(r._id));
  const quickLook = quickLookId ? all.find(r => r._id === quickLookId) ?? null : null;
  const latest = latestUpdate(all);
  const productLabel = PRODUCTS.find(p => p.value === kind)!.label;
  const registerLabel = kind === 'lvcc' ? 'Register LVCC unit' : kind === 'vision' ? 'Register VISION analyzer' : 'Register VITROS analyzer';
  const emptyLabel = kind === 'lvcc' ? 'LVCC units' : kind === 'vision' ? 'VISION analyzers' : 'VITROS analyzers';

  const pick = (ids: string[]) => { setPicked(new Set(ids)); anchor.current = ids[0] ?? null; };
  const switchProduct = (next: RemKind) => { setKind(next); setNoteSelection(null); setRoster(null); setSelected(null); setQuickLookId(null); setSearch(''); setModel(''); pick([]); };
  const open = (r: BoardUnit, noteStage?: string, moveTo?: string) => { setRoster(null); setQuickLookId(null); setSelected({ id: r._id, title: r.serialNumber, noteStage: noteStage ?? stageOf(r), moveTo }); };
  const openNotes = (r: BoardUnit, stage: string) => { setRoster(null); setQuickLookId(null); setNoteSelection({ id: r._id, title: r.serialNumber, stage }); };
  const show = (title: string, list: BoardUnit[]) => setRoster({ title, ids: list.map(r => r._id) });
  const register = () => { if (kind === 'lvcc') setCreateLvcc(true); else setCreateAnalyzer(kind === 'vision' ? 'VISION' : 'VITROS'); };
  const look = (r: BoardUnit) => { setRoster(null); pick([r._id]); setQuickLookId(r._id); };
  const step = (by: 1 | -1) => { const order = lanes.flat(); const next = order[order.findIndex(r => r._id === quickLookId) + by]; if (next) look(next); };
  const printSheets = (units: BoardUnit[]) => print(<RemPrintSheets units={units} kind={kind} />);
  const printList = () => print(<RemPrintList title={`REM ${productLabel}`} units={rows} kind={kind} />);

  /** Mouse: click selects, double-click edits. Touch: tap previews. Kiosk, Enter key and assistive tech: open directly. */
  const press = (event: MouseEvent, r: BoardUnit) => {
    if (kiosk || event.detail === 0) return open(r);
    if (coarse()) return look(r);
    if (event.shiftKey && anchor.current) {
      const order = lanes.flat().map(x => x._id);
      const [from, to] = [order.indexOf(anchor.current), order.indexOf(r._id)].sort((a, b) => a - b);
      if (from >= 0) return setPicked(new Set(order.slice(from, to + 1)));
    }
    if (event.metaKey || event.ctrlKey) {
      const next = new Set(picked);
      if (!next.delete(r._id)) next.add(r._id);
      anchor.current = r._id;
      return setPicked(next);
    }
    pick([r._id]);
  };

  const one = chosen.length === 1 ? chosen[0] : null;
  const commands = {
    look: { label: 'Quick Look', keys: 'Space', disabled: !one, run: () => { if (one) look(one); } },
    edit: { label: 'Edit progress\u2026', keys: isMac ? '\u21a9' : 'Enter', disabled: !one, run: () => { if (one) open(one); } },
    register: { label: `${registerLabel}\u2026`, run: register },
    printUnits: { label: chosen.length > 1 ? `Print ${chosen.length} unit sheets\u2026` : 'Print unit sheet\u2026', keys: chosen.length ? mod('P') : undefined, disabled: !chosen.length, run: () => printSheets(chosen) },
    printList: { label: 'Print list\u2026', keys: chosen.length ? undefined : mod('P'), disabled: !rows.length, run: printList },
    exportCsv: { label: chosen.length ? `Export ${chosen.length} selected as CSV` : 'Export list as CSV', disabled: !rows.length, run: () => saveAs(new Blob(['\ufeff', boardCsv(chosen.length ? chosen : rows, kind)], { type: 'text/csv;charset=utf-8' }), `rem-${kind}-${new Date().toISOString().slice(0, 10)}.csv`) },
    copy: { label: chosen.length > 1 ? 'Copy serial numbers' : 'Copy serial number', keys: mod('C'), disabled: !chosen.length, run: () => { void navigator.clipboard?.writeText(chosen.map(r => r.serialNumber).join('\n')).catch(() => undefined); } },
    selectAll: { label: 'Select all', keys: mod('A'), disabled: !rows.length, run: () => pick(rows.map(r => r._id)) },
    deselect: { label: 'Deselect all', keys: 'Esc', disabled: !chosen.length, run: () => pick([]) },
    refresh: { label: 'Refresh', run: () => void data.refresh() },
  } satisfies Record<string, Command>;

  const onKey = (event: KeyboardEvent) => {
    const target = event.target as HTMLElement;
    if (event.defaultPrevented || document.querySelector('[role="dialog"],[role="menu"],[role="alertdialog"]')) return;
    const command = (event.metaKey || event.ctrlKey) && !event.altKey && !event.shiftKey;
    const key = event.key.toLowerCase();
    const run = (action: () => void) => { event.preventDefault(); action(); };
    if (command && key === 'p') return run(chosen.length ? commands.printUnits.run : commands.printList.run);
    if (command && key === 'f') return run(() => { searchField.current?.focus(); searchField.current?.select(); });
    if (target.closest('input,select,textarea,[contenteditable="true"]')) return;
    if (command && key === 'a') return run(commands.selectAll.run);
    if (command && key === 'c') { if (chosen.length && !window.getSelection()?.toString()) run(commands.copy.run); return; }
    if (command || event.altKey) return;
    if (key === 'escape') { if (chosen.length) run(commands.deselect.run); return; }
    // Space and arrows belong to any other focused control.
    if (target !== document.body && !target.closest('[data-unit]')) return;
    if (key === ' ') { if (one) run(commands.look.run); return; }
    if (key === 'enter' && target === document.body) { if (one) run(commands.edit.run); return; }
    if (!key.startsWith('arrow')) return;
    const lane = lanes.findIndex(l => l.some(r => r._id === (one?._id ?? anchor.current)));
    const row = lane < 0 ? -1 : lanes[lane].findIndex(r => r._id === (one?._id ?? anchor.current));
    let next: BoardUnit | undefined;
    if (lane < 0) next = lanes.flat()[0];
    else if (key === 'arrowdown') next = lanes[lane][row + 1];
    else if (key === 'arrowup') next = lanes[lane][row - 1];
    else {
      const beside = key === 'arrowright' ? lanes.slice(lane + 1).find(l => l.length) : lanes.slice(0, lane).reverse().find(l => l.length);
      next = beside?.[Math.min(row, beside.length - 1)];
    }
    if (next) { const id = next._id; run(() => { pick([id]); document.querySelector<HTMLElement>(`[data-unit="${CSS.escape(id)}"]`)?.focus(); }); }
  };
  const keyHandler = useRef(onKey);
  useEffect(() => { keyHandler.current = onKey; });
  useEffect(() => {
    if (kiosk) return;
    const down = (event: KeyboardEvent) => keyHandler.current(event);
    // Firefox activates a focused button when Space is released, not when it is pressed.
    const up = (event: KeyboardEvent) => { if (event.key === ' ' && (event.target as HTMLElement).closest?.('[data-unit]')) event.preventDefault(); };
    document.addEventListener('keydown', down);
    document.addEventListener('keyup', up);
    return () => { document.removeEventListener('keydown', down); document.removeEventListener('keyup', up); };
  }, [kiosk]);

  const noteButtons = (r: BoardUnit) => unitNotes(r).length > 0 && <div className="flex flex-wrap gap-1.5">{unitNotes(r).map(n => <button key={n.stage} type="button" onClick={() => openNotes(r, n.stage)} className="rw-note">{plural(n.count, 'note')} · {n.stage}</button>)}</div>;
  const unitButton = (r: BoardUnit, direct: boolean, showTrack: boolean) => <button type="button" data-unit={direct ? undefined : r._id} onClick={e => direct ? open(r) : press(e, r)} onDoubleClick={() => { if (!direct && !coarse()) open(r); }} className="rw-unit w-full text-left">
    <span className="flex items-baseline justify-between gap-2"><span className="font-semibold tracking-tight">{r.serialNumber}</span><span className="rw-sub text-xs tabular-nums whitespace-nowrap">{overallText(kind, r.stageProgress)}</span></span>
    <span className="rw-sub block text-xs leading-5">{unitType(r)}{(direct || view !== 'kanban') && `, ${stageOf(r)}`}{unitOrder(r) && `, ${kind === 'lvcc' ? 'batch' : 'order'} ${unitOrder(r)}`}</span>
    {showTrack && <span className="block my-1.5"><RemStageTrack kind={kind} progress={r.stageProgress} /></span>}
    <RemTimestamp updatedAt={r.progressUpdatedAt} engineer={r.progressEngineerName} quiet={isQuiet(r)} />
    <span className="sr-only">Open progress & history{picked.has(r._id) && ', selected'}</span></button>;
  const unitProps = (r: BoardUnit) => ({ 'data-row': r._id, 'data-selected': picked.has(r._id) });
  const card = (r: BoardUnit, direct = false) => <div key={r._id} {...(direct ? {} : unitProps(r))} className="rw-card p-3 space-y-1.5"
    draggable={!direct && !kiosk} onDragStart={e => { dragging.current = r; e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('text/plain', r.serialNumber); }} onDragEnd={() => { dragging.current = null; setDropStage(null); }}>{unitButton(r, direct, true)}{noteButtons(r)}</div>;

  const empty = <p className="rw-sub py-12 text-center text-sm">{all.length ? `No ${emptyLabel} match. Change the filter or search.` : `No ${emptyLabel} yet. Register an actual unit to start tracking.`}</p>;

  const lvccWhiteboard = kind === 'lvcc' && <section className="grid md:grid-cols-2 gap-x-10 gap-y-5" aria-label="LVCC whiteboard"><h3 className="sr-only">LVCC whiteboard</h3>{['Electrometer', 'IR Wash'].map(group => { const units = rows.filter(r => unitType(r).toLowerCase().includes(group.toLowerCase())); return <div key={group}>
    <div className="flex items-center gap-1 -ml-2.5"><button type="button" className="rw-btn !text-base !font-semibold" onClick={() => show(group, units)}>{group}</button>{group === 'IR Wash' && ['Pump', 'Module'].map(sub => <button type="button" key={sub} className="rw-btn rw-sub" onClick={() => show(`IR Wash · ${sub}`, units.filter(r => unitType(r).includes(sub)))}>{sub} {units.filter(r => unitType(r).includes(sub)).length}</button>)}</div>
    <div className="rw-rule border-t grid grid-cols-5 mt-1">{stages.map(s => <button type="button" key={s.key} className="rw-stage rounded-md py-2 text-left" onClick={() => show(`${group} · ${s.label}`, units.filter(r => stageOf(r) === s.label))}><span className="block text-xl font-semibold tabular-nums">{units.filter(r => stageOf(r) === s.label).length}</span><span className="rw-sub block text-xs">{s.label.replace('Packaging', 'Pack').replace('SAP Release', 'SAP').replace('QA Release', 'QA')}</span></button>)}</div></div>; })}</section>;

  const kanban = <div className="overflow-x-auto -mx-4 px-4 pb-3 snap-x sm:snap-none"><div className="flex gap-2 min-w-max">{columns.map((s, i) => { const list = lanes[i] ?? []; const quiet = list.filter(r => isQuiet(r)).length; const canDrop = known.includes(s); return <section key={s} aria-label={s} className={`rw-column w-[78vw] snap-start rounded-lg p-1.5 ${list.length ? 'sm:w-60 xl:flex-1' : 'sm:w-32'}`} data-drop={dropStage === s}
    onDragOver={e => { if (canDrop && dragging.current && stageOf(dragging.current) !== s) { e.preventDefault(); if (dropStage !== s) setDropStage(s); } }} onDragLeave={e => { if (!e.currentTarget.contains(e.relatedTarget as Node)) setDropStage(null); }}
    onDrop={e => { e.preventDefault(); const r = dragging.current; dragging.current = null; setDropStage(null); if (r) { pick([r._id]); open(r, undefined, s); } }}>
    <h3 className="rw-rule border-b flex items-baseline justify-between gap-2 px-1.5 pb-1.5 mb-2 text-sm font-semibold"><span>{s}</span><span className="rw-sub font-normal tabular-nums">{quiet > 0 && <span className="rw-warn text-xs mr-2">{quiet} quiet</span>}{list.length}</span></h3>
    <div className="space-y-2 min-h-24">{list.map(r => card(r))}</div></section>; })}</div></div>;

  const tracker = rows.length === 0 ? empty : <div>{rows.map(r => <div key={r._id} {...unitProps(r)} className="rw-row rw-rule border-b px-2 -mx-2 py-3 grid lg:grid-cols-[17rem_1fr] gap-x-8 gap-y-2">
    <div className="space-y-1.5">{unitButton(r, false, false)}{noteButtons(r)}</div>
    <div className={`grid grid-cols-4 gap-x-1 gap-y-1 ${kind === 'lvcc' ? 'sm:grid-cols-5' : kind === 'vision' ? 'sm:grid-cols-6' : 'sm:grid-cols-8'}`}>{stages.map(s => { const value = r.stageProgress?.[s.key] ?? null; const notes = r.pendingNotes?.find(n => n.stage === s.label)?.count ?? 0; return <button key={s.key} type="button" onClick={() => open(r, s.label)} className="rw-stage rounded-md px-1.5 py-1.5 text-left self-start"><span className={`block truncate text-xs mb-1 ${stageOf(r) === s.label ? 'font-semibold' : 'rw-sub'}`}>{s.label}</span><RemStageSegment value={value} /><span className="block text-xs mt-1 tabular-nums">{value === null ? 'Unreported' : `${value}%`}</span>{notes > 0 && <span className="rw-warn block text-xs font-semibold">{plural(notes, 'note')}</span>}</button>; })}</div></div>)}</div>;

  const listView = rows.length === 0 ? empty : <table className="w-full text-sm"><thead><tr className="rw-rule border-b">{COLUMNS.map(c => { const on = sort.key === c.key; return <th key={c.key} scope="col" aria-sort={on ? sort.descending ? 'descending' : 'ascending' : undefined} className={`text-left font-medium ${c.className}`}><button type="button" className={`rw-head rounded inline-flex items-center gap-1 min-h-9 px-2 text-xs ${on ? '' : 'rw-sub'}`} onClick={() => setSort({ key: c.key, descending: on && !sort.descending })}>{c.key === 'order' && kind === 'lvcc' ? 'Batch' : c.label}{on && (sort.descending ? <ArrowDown className="size-3" aria-hidden /> : <ArrowUp className="size-3" aria-hidden />)}</button></th>; })}</tr></thead>
    <tbody>{rows.map(r => <tr key={r._id} {...unitProps(r)} className="rw-row rw-rule border-b select-none cursor-default" onClick={e => { if (!(e.target as HTMLElement).closest('button')) press(e, r); }} onDoubleClick={e => { if (!coarse() && !(e.target as HTMLElement).closest('button')) open(r); }}>
      <td className="p-2"><button type="button" data-unit={r._id} className="rw-unit font-semibold text-left" onClick={e => press(e, r)} onDoubleClick={() => { if (!coarse()) open(r); }}>{r.serialNumber}<span className="rw-sub block sm:hidden text-xs font-normal">{unitType(r)}</span></button>{unitNoteCount(r) > 0 && <span className="rw-warn text-xs ml-2">{plural(unitNoteCount(r), 'note')}</span>}</td>
      <td className="p-2 hidden sm:table-cell">{unitType(r)}</td>
      <td className="p-2">{stageOf(r)}</td>
      <td className="p-2 hidden md:table-cell"><span className="flex items-center gap-3"><span className="w-28"><RemStageTrack kind={kind} progress={r.stageProgress} /></span><span className="rw-sub text-xs tabular-nums whitespace-nowrap">{overallText(kind, r.stageProgress)}</span></span></td>
      <td className="p-2 text-xs sm:text-sm">{r.progressUpdatedAt ? <><time dateTime={r.progressUpdatedAt}>{remStamp(r.progressUpdatedAt)}</time> <span className="text-xs sm:ml-1"><RemAge updatedAt={r.progressUpdatedAt} quiet={isQuiet(r)} /></span></> : <span className="rw-sub">No updates recorded yet</span>}</td>
      <td className="p-2 hidden lg:table-cell">{r.progressEngineerName ?? <span className="rw-sub">Not recorded</span>}</td>
      <td className="p-2 hidden lg:table-cell tabular-nums">{unitOrder(r)}</td></tr>)}</tbody></table>;

  const views = kiosk ? VIEWS.filter(v => v.value !== 'list') : VIEWS;
  const menuStyle = { backgroundColor: theme.cardBg, color: theme.textPrimary, borderColor: theme.cardBorder };
  const barItem = (c: Command) => <MenuCommand as={MenubarItem} shortcut={MenubarShortcut} command={c} />;
  const popItem = (c: Command) => <MenuCommand as={ContextMenuItem} shortcut={ContextMenuShortcut} command={c} />;
  const moveItems = (Item: ElementType) => known.filter(s => !one || stageOf(one) !== s).map(s => <Item key={s} onSelect={() => { if (one) open(one, undefined, s); }}>{s}</Item>);
  const menus = <Menubar className="h-8 border-0 bg-transparent p-0 shadow-none gap-0 -ml-2" aria-label="Board menu">
    <MenubarMenu><MenubarTrigger className="rw-btn">File</MenubarTrigger><MenubarContent style={menuStyle}>{barItem(commands.register)}<MenubarSeparator />{barItem(commands.printList)}{barItem(commands.printUnits)}{barItem(commands.exportCsv)}</MenubarContent></MenubarMenu>
    <MenubarMenu><MenubarTrigger className="rw-btn">Edit</MenubarTrigger><MenubarContent style={menuStyle}>{barItem(commands.edit)}<MenubarSub><MenubarSubTrigger disabled={!one} className="data-[disabled]:opacity-50">Move to stage</MenubarSubTrigger><MenubarSubContent style={menuStyle}>{moveItems(MenubarItem)}</MenubarSubContent></MenubarSub><MenubarSeparator />{barItem(commands.copy)}{barItem(commands.selectAll)}{barItem(commands.deselect)}</MenubarContent></MenubarMenu>
    <MenubarMenu><MenubarTrigger className="rw-btn">View</MenubarTrigger><MenubarContent style={menuStyle}>{barItem(commands.look)}<MenubarSeparator /><MenubarRadioGroup value={view} onValueChange={v => setView(v as View)}>{views.map(v => <MenubarRadioItem key={v.value} value={v.value}>as {v.label}</MenubarRadioItem>)}</MenubarRadioGroup><MenubarSeparator /><MenubarSub><MenubarSubTrigger>Sort by</MenubarSubTrigger><MenubarSubContent style={menuStyle}>{SORTS.map(s => <MenubarCheckboxItem key={s.value} checked={sort.key === s.sort.key && sort.descending === s.sort.descending} onCheckedChange={() => setSort(s.sort)}>{s.label}</MenubarCheckboxItem>)}</MenubarSubContent></MenubarSub><MenubarSeparator />{barItem(commands.refresh)}</MenubarContent></MenubarMenu>
  </Menubar>;

  const board = view === 'kanban' ? kanban : view === 'list' ? listView : tracker;

  return <div className="rw space-y-4" style={{ color: theme.textPrimary }}>
    <div className="flex flex-wrap items-end justify-between gap-x-4 gap-y-2"><div><h2 className="text-2xl font-semibold tracking-tight">{kiosk ? 'Engineer Kiosk' : lvccOnly ? 'LVCC / 450' : `REM ${VIEWS.find(v => v.value === view)!.label}`}</h2>{latest && <p className="rw-sub text-xs mt-0.5">Latest update: <time dateTime={latest}>{remStamp(latest)}</time></p>}</div>
      <button type="button" className="rw-btn bg-indigo-600 text-white hover:!bg-indigo-500" onClick={register}><Plus aria-hidden />{registerLabel}</button></div>
    <div className="rw-rule border-y py-1.5 space-y-1.5">
      {!kiosk && <div className="flex items-center gap-1">{menus}<span className="flex-1" />
        <button type="button" className="rw-btn [@media(pointer:coarse)]:!hidden" disabled={commands.look.disabled} onClick={commands.look.run} title="Quick Look (Space)"><Eye aria-hidden /><span className="hidden sm:inline">Quick Look</span></button>
        <button type="button" className="rw-btn [@media(pointer:coarse)]:!hidden" disabled={commands.edit.disabled} onClick={commands.edit.run} title="Edit progress (Enter)"><Pencil aria-hidden /><span className="hidden sm:inline">Edit</span></button>
        <button type="button" className="rw-btn" disabled={!rows.length} onClick={chosen.length ? commands.printUnits.run : commands.printList.run} title={`Print (${mod('P')})`}><Printer aria-hidden />{chosen.length ? `Print ${plural(chosen.length, 'unit')}` : 'Print list'}</button></div>}
      <div className="flex flex-col sm:flex-row sm:flex-wrap sm:items-center gap-2">{!lvccOnly && <SegmentedControl label="Product" options={PRODUCTS} value={kind} onChange={switchProduct} />}<SegmentedControl label="View" options={views} value={view} onChange={setView} />
        <div className="flex gap-2 sm:ml-auto w-full sm:w-auto"><label className="relative flex-1 sm:w-64"><Search className="rw-sub absolute left-2.5 top-1/2 -translate-y-1/2 size-3.5" aria-hidden /><input ref={searchField} type="search" aria-label="Search units" className="rw-field w-full !pl-8" value={search} onChange={e => setSearch(e.target.value)} placeholder="Serial, type, order, engineer" /></label>{kind === 'analyzer' && <select aria-label="Filter model" value={model} onChange={e => setModel(e.target.value)} className="rw-field"><option value="">All models</option>{['3600', '5600', '7600'].map(m => <option key={m} value={m}>{m}</option>)}</select>}</div></div>
    </div>
    {data.error && <div role="alert" className="text-sm"><span style={{ color: theme.statusOut }}>Progress data unavailable.</span> {data.error}<button type="button" onClick={() => void data.refresh()} className="ml-3 underline">Retry</button></div>}
    {data.isLoading ? <p role="status" className="rw-sub text-sm">Loading production records…</p> : data.error ? null : <>
      <div role="group" aria-label="Filter units" className="flex gap-1 overflow-x-auto -mx-2.5 px-0.5">{FILTERS.map(f => <button key={f.value} type="button" aria-pressed={filter === f.value} className="rw-btn" onClick={() => { setFilter(f.value); pick([]); }}>{f.label} <span className={f.value === 'quiet' || f.value === 'notes' ? 'rw-warn tabular-nums' : 'rw-sub tabular-nums'}>{found.filter(r => matchesFilter(r, f.value)).length}</span></button>)}</div>
      {lvccWhiteboard}
      {kiosk ? board : <ContextMenu><ContextMenuTrigger asChild><div className="min-h-40" onContextMenu={e => { const id = (e.target as HTMLElement).closest<HTMLElement>('[data-row]')?.dataset.row; if (id && !picked.has(id)) pick([id]); }} onClick={e => { if (!(e.target as HTMLElement).closest('[data-row],button')) pick([]); }}>{board}</div></ContextMenuTrigger>
        <ContextMenuContent style={menuStyle}>{popItem(commands.look)}{popItem(commands.edit)}<ContextMenuSub><ContextMenuSubTrigger disabled={!one} className="data-[disabled]:opacity-50">Move to stage</ContextMenuSubTrigger><ContextMenuSubContent style={menuStyle}>{moveItems(ContextMenuItem)}</ContextMenuSubContent></ContextMenuSub><ContextMenuSeparator />{popItem(commands.copy)}{popItem(commands.printUnits)}{popItem(commands.exportCsv)}</ContextMenuContent></ContextMenu>}
      <p className="rw-sub text-xs flex flex-wrap justify-between gap-x-4" role="status"><span>{chosen.length ? `${chosen.length} of ${plural(rows.length, 'unit')} selected` : plural(rows.length, 'unit')}</span>{!kiosk && <span className="[@media(pointer:coarse)]:hidden">Double-click to edit. Space for Quick Look. Drag a Kanban card to move it.</span>}</p></>}
    {lvccOnly && <RemOperationalRecords dataset="lvcc_reviews" title="LVCC DHR Reviews" />}
    {printDocument}
    {quickLook && !selected && !noteSelection && <RemQuickLook kind={kind} unit={quickLook} position={`${lanes.flat().findIndex(r => r._id === quickLook._id) + 1} of ${rows.length}`} onStep={step} onEdit={() => open(quickLook)} onPrint={() => printSheets([quickLook])} onNotes={s => openNotes(quickLook, s)} onClose={() => setQuickLookId(null)} />}
    {roster && <Dialog open onOpenChange={o => { if (!o) setRoster(null); }}><DialogContent className="max-h-[85dvh] overflow-y-auto" style={{ backgroundColor: theme.pageBg, color: theme.textPrimary }}><DialogHeader><DialogTitle>{roster.title}</DialogTitle><DialogDescription>{plural(roster.ids.length, 'record')}. Select a unit for percentages and update history.</DialogDescription></DialogHeader><div className="space-y-2">{all.filter(r => roster.ids.includes(r._id)).map(r => card(r, true))}{roster.ids.length === 0 && <p>No units recorded for this selection.</p>}</div></DialogContent></Dialog>}
    {noteSelection && <Dialog open onOpenChange={o => { if (!o) setNoteSelection(null); }}><DialogContent className="sm:max-w-2xl max-h-[90dvh] overflow-y-auto" style={{ backgroundColor: theme.pageBg, color: theme.textPrimary }}><DialogHeader><DialogTitle>{noteSelection.title} · {noteSelection.stage} notes</DialogTitle><DialogDescription>Select the engineer acknowledging a note. Other pending notes stay flagged.</DialogDescription></DialogHeader><RemTaskNotes key={`${kind}:${noteSelection.id}`} kind={kind} recordId={noteSelection.id} initialStage={noteSelection.stage} onChanged={() => void data.refresh()} /></DialogContent></Dialog>}
    {selected && <RemProgressDialog key={`${kind}:${selected.id}`} kind={kind} recordId={selected.id} title={selected.title} initialNoteStage={selected.noteStage} moveTo={selected.moveTo} onClose={() => setSelected(null)} onSaved={() => void data.refresh()} />}
    {createLvcc && <CreateLvccDialog onClose={() => setCreateLvcc(false)} onSaved={r => { setCreateLvcc(false); void data.refresh(); setSelected(r); }} />}
    {createAnalyzer && <CreateAnalyzerDialog family={createAnalyzer} onClose={() => setCreateAnalyzer(null)} onSaved={r => { setCreateAnalyzer(null); void data.refresh(); setSelected(r); }} />}
  </div>;
}

function CreateLvccDialog({ onClose, onSaved }: { onClose: () => void; onSaved: (r: { id: string; title: string }) => void }) {
  const directory = useAction(api.remProgressActions.listEngineers); const create = useAction(api.remProgressActions.createLvcc);
  const [engineers, setEngineers] = useState<{ id: string; name: string; initials: string }[]>([]); const [engineerId, setEngineer] = useState(''); const [serialNumber, setSerial] = useState(''); const [itemType, setType] = useState<string>(LVCC_TYPES[0]); const [batchNumber, setBatch] = useState(''); const [notes, setNotes] = useState(''); const [error, setError] = useState(''); const [busy, setBusy] = useState(false); const pending = useRef<Parameters<typeof create>[0] | null>(null); const saving = useRef(false);
  useEffect(() => { let alive = true; void directory().then(r => { if (alive) setEngineers(r); }).catch(() => { if (alive) setError('Unable to load active engineers'); }); return () => { alive = false; }; }, [directory]);
  async function save() { if (saving.current) return; saving.current = true; setBusy(true); setError(''); try { pending.current ??= { serialNumber: serialNumber.trim(), itemType, batchNumber: batchNumber.trim(), notes, engineerId, correlationId: `lvcc-create:${crypto.randomUUID()}` }; const result = await create(pending.current); onSaved({ id: result.record.id, title: result.record.serialNumber }); } catch (e) { setError(e instanceof Error ? e.message : 'Unable to register unit'); } finally { saving.current = false; setBusy(false); } }
  return <Dialog open onOpenChange={o => { if (!o && !busy) onClose(); }}><DialogContent style={{ backgroundColor: theme.pageBg, color: theme.textPrimary }}><DialogHeader><DialogTitle>Register LVCC unit</DialogTitle><DialogDescription>One record per actual serial or unique unit identifier. No quantities are imported from the photos.</DialogDescription></DialogHeader><fieldset disabled={busy || !!pending.current} className="space-y-3">{[{ label: 'Serial / unit identifier', value: serialNumber, set: setSerial }, { label: 'Batch (optional)', value: batchNumber, set: setBatch }].map(f => <label key={f.label} className="block text-sm">{f.label}<input maxLength={120} value={f.value} onChange={e => f.set(e.target.value)} className="block p-2 w-full rounded-lg mt-1" style={remInputStyle} /></label>)}<label className="block text-sm">Type<select value={itemType} onChange={e => setType(e.target.value)} className="block p-2 w-full rounded-lg mt-1" style={remInputStyle}>{LVCC_TYPES.map(t => <option key={t}>{t}</option>)}</select></label><label className="block text-sm">Engineer (required)<select aria-label="Engineer" value={engineerId} onChange={e => setEngineer(e.target.value)} className="block p-2 w-full rounded-lg mt-1" style={remInputStyle}><option value="">Select engineer…</option>{engineers.map(e => <option key={e.id} value={e.id}>{e.name}</option>)}</select></label><label className="block text-sm">Notes<textarea maxLength={4000} value={notes} onChange={e => setNotes(e.target.value)} className="block p-2 w-full rounded-lg mt-1" style={remInputStyle} /></label></fieldset>{error && <div role="alert">{error}<button className="block underline" onClick={() => { pending.current = null; setError(''); }}>Edit request</button></div>}<button className="rounded-lg bg-indigo-600 text-white p-3 disabled:opacity-40" disabled={busy || !serialNumber.trim() || !engineerId} onClick={() => void save()}>{busy ? 'Registering…' : pending.current ? 'Retry registration' : 'Register unit'}</button></DialogContent></Dialog>;
}
