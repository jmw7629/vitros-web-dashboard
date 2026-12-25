import { progressStages, reportedOverall, type RemKind } from '../../../convex/remProgressContract';

/** One segment per stage, filled to its recorded percentage. An outlined segment has not been reported. */
export function RemStageTrack({ kind, progress, large = false }: { kind: RemKind; progress?: Record<string, number | null>; large?: boolean }) {
  return <span className="flex gap-0.5" aria-hidden="true">{progressStages(kind).map(stage => <RemStageSegment key={stage.key} value={progress?.[stage.key] ?? null} large={large} />)}</span>;
}

export function RemStageSegment({ value, large = false }: { value: number | null; large?: boolean }) {
  return <span className={`rw-segment ${large ? 'h-2' : 'h-1.5'}`} data-reported={value !== null} data-done={value === 100}><span style={{ width: `${value ?? 0}%` }} /></span>;
}

export function overallText(kind: RemKind, progress?: Record<string, number | null>): string {
  const overall = reportedOverall(kind, progress ?? {});
  if (overall !== null) return `${Math.round(overall)}%`;
  const stages = progressStages(kind);
  return `${stages.filter(stage => typeof progress?.[stage.key] === 'number').length} of ${stages.length} reported`;
}
