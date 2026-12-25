import { useAction } from 'convex/react';
import { ChevronLeft, ChevronRight, Pencil, Printer } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { api } from '../../../convex/_generated/api';
import { progressStages, type RemKind } from '../../../convex/remProgressContract';
import { isQuiet, unitNotes, unitOrder, unitStage, unitType, type BoardUnit } from '../../lib/remBoard';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '../ui/dialog';
import { overallText, RemStageSegment } from './RemStageTrack';
import { RemAge, remStamp } from './RemTimestamp';
import { theme } from './SharedComponents';

type HistoryEvent = { id: string; engineerName: string; createdAt: string; stage: string; notes: string };

/** Read-only preview of one unit. Space or Escape closes it; the arrow keys move through the board. */
export function RemQuickLook({ kind, unit, position, onStep, onEdit, onPrint, onNotes, onClose }: {
  kind: RemKind; unit: BoardUnit; position: string; onStep: (by: 1 | -1) => void; onEdit: () => void; onPrint: () => void; onNotes: (stage: string) => void; onClose: () => void;
}) {
  const getDetail = useAction(api.remProgressActions.getDetail);
  const content = useRef<HTMLDivElement>(null);
  const [history, setHistory] = useState<{ id: string; events: HistoryEvent[] | null } | null>(null);
  useEffect(() => {
    let alive = true;
    // Held arrow keys pass over units; only the one that stays open is read.
    const timer = setTimeout(() => {
      getDetail({ kind, recordId: unit._id }).then(
        detail => { if (alive) setHistory({ id: unit._id, events: detail.history }); },
        () => { if (alive) setHistory({ id: unit._id, events: null }); },
      );
    }, 150);
    return () => { alive = false; clearTimeout(timer); };
  }, [getDetail, kind, unit._id, unit.progressUpdatedAt]);
  const current = history?.id === unit._id ? history : null;
  const facts = [
    { label: 'Type', value: unitType(unit) },
    { label: 'Stage', value: unitStage(unit, kind) },
    { label: 'Overall', value: overallText(kind, unit.stageProgress) },
    { label: kind === 'lvcc' ? 'Batch' : 'Production order', value: unitOrder(unit) ?? 'Not recorded' },
  ];
  return <Dialog open onOpenChange={o => { if (!o) onClose(); }}>
    <DialogContent ref={content} className="rw sm:max-w-xl max-h-[88dvh] overflow-y-auto outline-none border-0" style={{ backgroundColor: theme.pageBg, color: theme.textPrimary }}
      onOpenAutoFocus={e => { e.preventDefault(); content.current?.focus(); }}
      onCloseAutoFocus={e => { e.preventDefault(); document.querySelector<HTMLElement>(`[data-unit="${CSS.escape(unit._id)}"]`)?.focus(); }}
      onKeyDown={e => {
        if (e.key === ' ' && e.target === content.current) { e.preventDefault(); onClose(); }
        else if (e.key === 'ArrowRight' || e.key === 'ArrowDown') { e.preventDefault(); onStep(1); }
        else if (e.key === 'ArrowLeft' || e.key === 'ArrowUp') { e.preventDefault(); onStep(-1); }
      }}>
      <DialogHeader className="text-left"><DialogTitle className="text-2xl tracking-tight">{unit.serialNumber}</DialogTitle>
        <DialogDescription className="rw-sub">{unit.progressUpdatedAt ? <>Updated {remStamp(unit.progressUpdatedAt)}, <RemAge updatedAt={unit.progressUpdatedAt} quiet={isQuiet(unit)} />{unit.progressEngineerName && <>. Last engineer: {unit.progressEngineerName}</>}</> : 'No updates recorded yet'}</DialogDescription></DialogHeader>
      <div className="flex items-center gap-1 -mx-2">
        <button type="button" className="rw-btn" onClick={onEdit}><Pencil aria-hidden />Edit progress</button>
        <button type="button" className="rw-btn" onClick={onPrint}><Printer aria-hidden />Print</button>
        <span className="rw-sub ml-auto text-xs tabular-nums">{position}</span>
        <button type="button" className="rw-btn" aria-label="Previous unit" onClick={() => onStep(-1)}><ChevronLeft aria-hidden /></button>
        <button type="button" className="rw-btn" aria-label="Next unit" onClick={() => onStep(1)}><ChevronRight aria-hidden /></button>
      </div>
      <dl className="grid grid-cols-2 sm:grid-cols-4 gap-x-4 gap-y-3 text-sm">{facts.map(f => <div key={f.label}><dt className="rw-sub text-xs">{f.label}</dt><dd className="font-semibold">{f.value}</dd></div>)}</dl>
      <ul className="text-sm">{progressStages(kind).map(s => { const value = unit.stageProgress?.[s.key] ?? null; const notes = unitNotes(unit).find(n => n.stage === s.label)?.count ?? 0; return <li key={s.key} className="grid grid-cols-[8rem_1fr_6rem] items-center gap-3 min-h-9"><span className={unitStage(unit, kind) === s.label ? 'font-semibold' : 'rw-sub'}>{s.label}</span><RemStageSegment value={value} large /><span className="text-right tabular-nums">{value === null ? <span className="rw-sub">Unreported</span> : `${value}%`}</span>{notes > 0 && <button type="button" className="rw-note col-start-2 col-span-2 justify-self-start" onClick={() => onNotes(s.label)}>{notes} open note{notes === 1 ? '' : 's'}</button>}</li>; })}</ul>
      <section className="rw-rule border-t pt-3"><h3 className="text-sm font-semibold mb-1">Recent updates</h3>
        {!current ? <p role="status" className="rw-sub text-sm">Loading updates…</p>
          : current.events === null ? <p className="rw-sub text-sm">Updates could not be loaded. Close and reopen to try again.</p>
          : current.events.length === 0 ? <p className="rw-sub text-sm">No engineer updates recorded yet.</p>
          : <ul className="text-sm space-y-2">{current.events.slice(0, 5).map(e => <li key={e.id}><div className="flex flex-wrap justify-between gap-x-3"><span>{e.stage}, {e.engineerName}</span><time className="rw-sub" dateTime={e.createdAt}>{remStamp(e.createdAt)}</time></div>{e.notes && <p className="rw-sub line-clamp-2">{e.notes}</p>}</li>)}</ul>}
      </section>
    </DialogContent></Dialog>;
}
