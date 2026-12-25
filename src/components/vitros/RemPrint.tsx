import { useCallback, useEffect, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { progressStages, type RemKind } from '../../../convex/remProgressContract';
import { unitNoteCount, unitNotes, unitOrder, unitStage, unitType, type BoardUnit } from '../../lib/remBoard';
import { overallText, RemStageSegment } from './RemStageTrack';
import { remStamp } from './RemTimestamp';

/** Prints one document on its own, without the app around it. */
export function usePrintDocument() {
  const [job, setJob] = useState<{ content: ReactNode } | null>(null);
  useEffect(() => {
    if (!job) return;
    const root = document.documentElement;
    const done = () => setJob(null);
    root.classList.add('rem-printing');
    window.addEventListener('afterprint', done);
    // One frame so the document is laid out before the print dialog takes over.
    const frame = requestAnimationFrame(() => window.print());
    return () => { cancelAnimationFrame(frame); window.removeEventListener('afterprint', done); root.classList.remove('rem-printing'); };
  }, [job]);
  const print = useCallback((content: ReactNode) => setJob({ content }), []);
  return { print, printDocument: job && createPortal(<div className="rem-print">{job.content}</div>, document.body) };
}

const updated = (unit: BoardUnit) => (unit.progressUpdatedAt && remStamp(unit.progressUpdatedAt)) || 'No updates recorded';
const PrintedAt = () => <p className="rem-print-foot">Printed {remStamp(new Date().toISOString())}</p>;

export function RemPrintList({ title, units, kind }: { title: string; units: BoardUnit[]; kind: RemKind }) {
  return <section><h1>{title}</h1><p>{units.length} unit{units.length === 1 ? '' : 's'}</p>
    <table><thead><tr>{['Serial', 'Type', kind === 'lvcc' ? 'Batch' : 'Order', 'Stage', 'Progress', 'Last updated', 'Last engineer', 'Notes'].map(h => <th key={h}>{h}</th>)}</tr></thead>
      <tbody>{units.map(u => <tr key={u._id}><td><strong>{u.serialNumber}</strong></td><td>{unitType(u)}</td><td>{unitOrder(u)}</td><td>{unitStage(u, kind)}</td><td>{overallText(kind, u.stageProgress)}</td><td>{updated(u)}</td><td>{u.progressEngineerName}</td><td>{unitNoteCount(u) || ''}</td></tr>)}</tbody></table>
    <PrintedAt /></section>;
}

export function RemPrintSheets({ units, kind }: { units: BoardUnit[]; kind: RemKind }) {
  return <>{units.map(u => <section key={u._id} className="rem-print-sheet"><h1>{u.serialNumber}</h1>
    <p>{unitType(u)}, {unitStage(u, kind)}, {overallText(kind, u.stageProgress)}</p>
    <dl><dt>{kind === 'lvcc' ? 'Batch' : 'Production order'}</dt><dd>{unitOrder(u) ?? 'Not recorded'}</dd><dt>Last updated</dt><dd>{updated(u)}</dd><dt>Last engineer</dt><dd>{u.progressEngineerName ?? 'Not recorded'}</dd></dl>
    <table><thead><tr><th>Stage</th><th>Recorded progress</th><th aria-label="Progress bar" /><th>Open notes</th></tr></thead><tbody>{progressStages(kind).map(s => { const value = u.stageProgress?.[s.key] ?? null; return <tr key={s.key}><td>{s.label}</td><td>{value === null ? 'Not reported' : `${value}%`}</td><td className="rem-print-bar"><RemStageSegment value={value} large /></td><td>{unitNotes(u).find(n => n.stage === s.label)?.count ?? ''}</td></tr>; })}</tbody></table>
    <PrintedAt /></section>)}</>;
}
