import { boardStage, progressStages, reportedOverall, type RemKind } from "../../convex/remProgressContract";
import type { LVCCItem, REMAnalyzer } from "../hooks/useConvexData";
import { csvCell } from "./partMetadata";

export type BoardUnit = REMAnalyzer | LVCCItem;
export type SortKey = "serial" | "type" | "stage" | "progress" | "updated" | "engineer" | "order";
export type Sort = { key: SortKey; descending: boolean };
export type BoardFilter = "all" | "active" | "complete" | "quiet" | "notes";

/** An active unit with no recorded change for this many days is called out as quiet. It is not an SLA. */
export const QUIET_DAYS = 7;
const DAY = 86_400_000;

export const unitType = (unit: BoardUnit) => ("analyzerType" in unit ? unit.analyzerType : unit.itemType ?? "LVCC");
export const unitStage = (unit: BoardUnit, kind: RemKind) => boardStage(unit.currentStage, !!unit.isComplete, kind);
export const unitOverall = (unit: BoardUnit, kind: RemKind) => reportedOverall(kind, unit.stageProgress ?? {});
export const unitNotes = (unit: BoardUnit) => (unit.pendingNotes ?? []).filter((note) => note.count > 0);
export const unitNoteCount = (unit: BoardUnit) => unitNotes(unit).reduce((sum, note) => sum + note.count, 0);

/** Production order for analyzers, batch for LVCC. Null when neither was recorded. */
export function unitOrder(unit: BoardUnit): string | null {
  const value = "analyzerType" in unit ? unit.productionOrder : unit.batchNumber;
  return value === undefined || value === null || value === "" ? null : String(value);
}

function updatedTime(unit: BoardUnit): number | null {
  const at = unit.progressUpdatedAt ? Date.parse(unit.progressUpdatedAt) : NaN;
  return Number.isNaN(at) ? null : at;
}

/** Units with no recorded update are not counted: how long they have waited is unknown. */
export function isQuiet(unit: BoardUnit, now = Date.now()): boolean {
  const at = updatedTime(unit);
  return !unit.isComplete && at !== null && now - at >= QUIET_DAYS * DAY;
}

export function relativeAge(iso: string | null | undefined, now = Date.now()): string | null {
  const at = iso ? Date.parse(iso) : NaN;
  if (Number.isNaN(at)) return null;
  const minutes = Math.floor(Math.max(0, now - at) / 60_000);
  if (minutes < 1) return "just now";
  if (minutes < 60) return `${minutes} min ago`;
  if (minutes < 1440) return `${Math.floor(minutes / 60)} h ago`;
  return `${Math.floor(minutes / 1440)} d ago`;
}

export function matchesFilter(unit: BoardUnit, filter: BoardFilter, now = Date.now()): boolean {
  switch (filter) {
    case "active": return !unit.isComplete;
    case "complete": return !!unit.isComplete;
    case "quiet": return isQuiet(unit, now);
    case "notes": return unitNoteCount(unit) > 0;
    default: return true;
  }
}

export function sortUnits<T extends BoardUnit>(units: T[], sort: Sort, kind: RemKind): T[] {
  const stages = [...progressStages(kind).map((stage) => stage.label), "Complete"];
  const value = (unit: T): string | number | null => {
    switch (sort.key) {
      case "type": return unitType(unit);
      case "stage": { const index = stages.indexOf(unitStage(unit, kind)); return index < 0 ? null : index; }
      case "progress": return unitOverall(unit, kind);
      case "updated": return updatedTime(unit);
      case "engineer": return unit.progressEngineerName || null;
      case "order": return unitOrder(unit);
      default: return unit.serialNumber;
    }
  };
  const bySerial = (a: T, b: T) => a.serialNumber.localeCompare(b.serialNumber, undefined, { numeric: true });
  return [...units].sort((a, b) => {
    const left = value(a);
    const right = value(b);
    // Missing values stay at the end in both directions so they never pose as the lowest or highest.
    if (left === null || right === null) return left === right ? bySerial(a, b) : left === null ? 1 : -1;
    const order = typeof left === "number" && typeof right === "number"
      ? left - right
      : String(left).localeCompare(String(right), undefined, { numeric: true });
    return (sort.descending ? -order : order) || bySerial(a, b);
  });
}

/** The active units that have gone longest without a recorded change. */
export function longestQuiet<T extends BoardUnit>(units: T[], kind: RemKind, limit: number): T[] {
  return sortUnits(units.filter((unit) => !unit.isComplete && updatedTime(unit) !== null), { key: "updated", descending: false }, kind).slice(0, limit);
}

export function boardCsv(units: BoardUnit[], kind: RemKind): string {
  const stages = progressStages(kind);
  const headers = ["Serial", "Type", kind === "lvcc" ? "Batch" : "Production order", "Stage", "Overall %", ...stages.map((stage) => `${stage.label} %`), "Last updated (UTC)", "Last engineer", "Open notes"];
  const rows = units.map((unit) => [
    unit.serialNumber, unitType(unit), unitOrder(unit), unitStage(unit, kind), unitOverall(unit, kind),
    ...stages.map((stage) => unit.stageProgress?.[stage.key] ?? null),
    unit.progressUpdatedAt ?? null, unit.progressEngineerName ?? null, unitNoteCount(unit),
  ]);
  return [headers, ...rows].map((row) => row.map(csvCell).join(",")).join("\r\n");
}
