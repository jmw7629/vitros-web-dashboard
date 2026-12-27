import { analyzerKind, type RemKind } from "../../convex/remProgressContract";
import { type Zone, ZONE_PRODUCTS, ZONES, zoneKey } from "../../convex/workZones";
import type { LVCCItem, REMAnalyzer } from "../hooks/useConvexData";
import { type BoardUnit, unitStage } from "./remBoard";

export { type Zone, ZONES, zoneKey } from "../../convex/workZones";

export const zoneByKey = (key: string) => ZONES.find((z) => z.key === key) ?? null;

export function unitsOfKind(kind: RemKind, analyzers: REMAnalyzer[], lvccItems: LVCCItem[]): BoardUnit[] {
  return kind === "lvcc" ? lvccItems : analyzers.filter((a) => analyzerKind(a.analyzerType) === kind);
}

/** Units currently in a zone and not complete, by serial number. */
export function unitsInZone(zone: Zone, analyzers: REMAnalyzer[], lvccItems: LVCCItem[]): BoardUnit[] {
  return unitsOfKind(zone.kind, analyzers, lvccItems)
    .filter((u) => !u.isComplete && unitStage(u, zone.kind) === zone.stage)
    .sort((a, b) => a.serialNumber.localeCompare(b.serialNumber));
}

/** The zone a unit is in right now, if it is still in process. */
export function zoneOfUnit(serial: string, analyzers: REMAnalyzer[], lvccItems: LVCCItem[]): Zone | null {
  const wanted = serial.toUpperCase();
  for (const { kind, product } of ZONE_PRODUCTS) {
    const unit = unitsOfKind(kind, analyzers, lvccItems).find((u) => u.serialNumber.toUpperCase() === wanted);
    if (unit && !unit.isComplete) return zoneByKey(zoneKey(product, unitStage(unit, kind)));
  }
  return null;
}
