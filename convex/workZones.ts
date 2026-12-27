import { progressStages, type RemKind } from "./remProgressContract";

/** A work zone: one stage of one product's REM Kanban. Shared by the Whiteboard and employee duties. */
export type Zone = { key: string; product: string; kind: RemKind; stage: string };

export const ZONE_PRODUCTS: { kind: RemKind; product: string }[] = [
  { kind: "analyzer", product: "VITROS" },
  { kind: "vision", product: "VISION" },
  { kind: "lvcc", product: "LVCC" },
];

export const zoneKey = (product: string, stage: string) => `${product} · ${stage}`;

export const ZONES: Zone[] = ZONE_PRODUCTS.flatMap(({ kind, product }) =>
  progressStages(kind).map((s) => ({ key: zoneKey(product, s.label), product, kind, stage: s.label })),
);

export const ZONE_KEYS: ReadonlySet<string> = new Set(ZONES.map((z) => z.key));
