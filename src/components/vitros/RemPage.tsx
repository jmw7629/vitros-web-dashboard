import { Printer } from 'lucide-react';
import type { ReactNode } from 'react';
import type { RemKind } from '../../../convex/remProgressContract';
import { isQuiet, longestQuiet, unitStage, unitType, type BoardUnit } from '../../lib/remBoard';
import { latestUpdate, RemAge, remStamp } from './RemTimestamp';
import { theme } from './SharedComponents';

/** Shared REM page heading: title, when the records last changed, and print. */
export function RemPageHeader({ title, description, units, children }: { title: string; description?: ReactNode; units: BoardUnit[]; children?: ReactNode }) {
  const latest = latestUpdate(units);
  return <div className="flex flex-wrap items-start justify-between gap-3">
    <div className="min-w-0"><h2 className="text-2xl font-semibold tracking-tight" style={{ color: theme.textPrimary }}>{title}</h2>
      {description && <p className="rw-sub text-sm mt-0.5">{description}</p>}
      {latest && <p className="rw-sub text-xs mt-1">Latest update: <time dateTime={latest}>{remStamp(latest)}</time></p>}</div>
    <div className="flex items-center gap-1 print:hidden" style={{ color: theme.textPrimary }}>{children}<button type="button" className="rw-btn" onClick={() => window.print()}><Printer aria-hidden />Print</button></div>
  </div>;
}

/** Active units ordered by how long ago their record last changed. */
export function RemQuietList({ units, onOpen, limit = 6 }: { units: BoardUnit[]; onOpen: (unit: BoardUnit) => void; limit?: number }) {
  const kindOf = (unit: BoardUnit): RemKind => !('analyzerType' in unit) ? 'lvcc' : unit.analyzerType === 'VISION' ? 'vision' : 'analyzer';
  const list = longestQuiet(units, 'analyzer', limit);
  return <section style={{ color: theme.textPrimary }}><h3 className="text-sm font-semibold mb-1">Longest since last update</h3>
    {list.length === 0 ? <p className="rw-sub text-sm py-3">No active unit has a recorded update yet.</p>
      : <ul>{list.map(unit => <li key={unit._id} className="rw-rule border-t"><button type="button" onClick={() => onOpen(unit)} className="rw-row w-full min-h-11 py-2 grid grid-cols-[1fr_auto] sm:grid-cols-[1fr_1fr_auto] items-center gap-x-4 text-left text-sm"><span><span className="font-semibold">{unit.serialNumber}</span> <span className="rw-sub">{unitType(unit)}</span></span><span className="rw-sub hidden sm:block">{unitStage(unit, kindOf(unit))}</span><span className="text-right text-xs"><RemAge updatedAt={unit.progressUpdatedAt} quiet={isQuiet(unit)} /><span className="rw-sub block">{remStamp(unit.progressUpdatedAt!)}</span></span></button></li>)}</ul>}
  </section>;
}
