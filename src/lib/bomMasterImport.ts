import { effectiveModels } from "./partMetadata";
import * as XLSX from "xlsx";
import type { Part } from "../hooks/useConvexData";

/**
 * Integrated BOM master workbook → Stock Summary part-master proposals.
 *
 * Rules (kept out of presentation code):
 * - "Integrated BOM" sheet is the source for description, module, Dry/Wet side,
 *   supported models (Qty 5600/7600/3600 > 0), on-plan (Required/Optional) and
 *   the stocking plan: RP → Min, RP + RQ → Max. "Order Manually"/blank RP leaves
 *   Min/Max untouched.
 * - "Spares Tool" (SAP plant extract) supplies reference figures only: SAP usable
 *   stock, APO safety stock, open orders. They are never written to on-hand:
 *   on-hand changes go through the inventory ledger, not this import.
 * - Every applied change goes through the audited, versioned part-master action.
 */

export type BomRow = {
  partNumber: string;
  description: string;
  module: string;
  side: string;
  models: string[];
  onPlan: boolean;
  reorderPoint: number | null;
  reorderQty: number | null;
  strategy: string;
  sheetRow: number;
};

export type SapRef = {
  usableStock: number | null;
  safetyStock: number | null;
  openOrders: number | null;
  description: string;
};

export type FieldChange = { field: "description" | "module" | "system_side" | "supported_models" | "on_plan" | "min_qty" | "max_qty"; label: string; from: string; to: string; value: unknown };

export type BomProposal = {
  partNumber: string;
  part: Part | null;
  bom: BomRow;
  sap: SapRef | null;
  changes: FieldChange[];
  onHandDifference: number | null;
};

export type BomImportPreview = {
  proposals: BomProposal[];
  missingParts: BomProposal[];
  notOnBom: Part[];
  duplicates: string[];
  warnings: string[];
};

export function canonicalPart(value: unknown): string {
  return String(value ?? "").trim().toUpperCase().replace(/\s+/g, "");
}

const num = (value: unknown): number | null => {
  if (value === null || value === undefined || value === "") return null;
  const n = typeof value === "number" ? value : Number(String(value).replace(/,/g, "").trim());
  return Number.isFinite(n) ? n : null;
};
const text = (value: unknown) => String(value ?? "").replace(/\s+/g, " ").trim();
const SIDES: Record<string, string> = { WET: "Wet", DRY: "Dry", BOTH: "Both", SHARED: "Shared" };

function headerIndex(header: unknown[], name: string): number {
  const wanted = name.toLowerCase();
  return header.findIndex(h => text(h).toLowerCase() === wanted);
}

const bomSheetName = (sheetNames: string[]) => sheetNames.find(name => text(name).toLowerCase() === "integrated bom");

/** True when a workbook is the Integrated BOM master rather than the REM production plan. */
export function isIntegratedBom(sheetNames: string[]): boolean {
  return bomSheetName(sheetNames) !== undefined;
}

export function parseBomWorkbook(buffer: ArrayBuffer): { bom: BomRow[]; sap: Map<string, SapRef>; duplicates: string[]; warnings: string[] } {
  const wb = XLSX.read(buffer, { type: "array", cellDates: true });
  const warnings: string[] = [];
  const sheet = wb.Sheets[bomSheetName(wb.SheetNames) ?? ""];
  if (!sheet) throw new Error('Sheet "Integrated BOM" was not found in this workbook.');
  const rows = XLSX.utils.sheet_to_json<unknown[]>(sheet, { header: 1, raw: true, defval: null });
  const header = rows[0] ?? [];
  const col = (n: string) => { const i = headerIndex(header, n); if (i < 0) throw new Error(`Integrated BOM is missing the "${n}" column.`); return i; };
  const c = { part: col("Part"), desc: col("Description"), q56: col("Qty 5600"), q76: col("Qty 7600"), q36: col("Qty 3600"), type: col("Type"), module: col("Module"), side: col("Side"), rp: col("RP"), rq: col("RQ"), strat: col("Resupply Strategy") };
  const bom: BomRow[] = [];
  const seen = new Map<string, number>(); // part → index in bom
  const duplicates: string[] = [];
  rows.slice(1).forEach((r, i) => {
    const partNumber = canonicalPart(r[c.part]);
    if (!partNumber) return;
    const sheetRow = i + 2;
    const existing = seen.has(partNumber) ? bom[seen.get(partNumber) as number] : null;
    const type = text(r[c.type]).toLowerCase();
    const models = ([["5600", c.q56], ["7600", c.q76], ["3600", c.q36]] as const).filter(([, idx]) => (num(r[idx]) ?? 0) > 0).map(([m]) => m);
    const rp = num(r[c.rp]); const rq = num(r[c.rq]);
    if (r[c.rp] !== null && rp === null && text(r[c.rp]).toLowerCase() !== "order manually") warnings.push(`Row ${sheetRow} ${partNumber}: RP "${text(r[c.rp])}" is not a number; Min/Max left unchanged.`);
    const row: BomRow = {
      partNumber, description: text(r[c.desc]), module: text(r[c.module]) === "None" ? "" : text(r[c.module]),
      side: SIDES[text(r[c.side]).toUpperCase()] ?? "", models,
      onPlan: type === "required" || type === "optional",
      reorderPoint: rp !== null && Number.isInteger(rp) && rp >= 0 ? rp : null,
      reorderQty: rq !== null && Number.isInteger(rq) && rq >= 0 ? rq : null,
      strategy: text(r[c.strat]), sheetRow,
    };
    if (!existing) { seen.set(partNumber, bom.length); bom.push(row); return; }
    // Same part listed in several modules: union models/on-plan, keep the first row's other fields.
    existing.models = [...new Set([...existing.models, ...row.models])];
    existing.onPlan = existing.onPlan || row.onPlan;
    if (row.reorderPoint !== null && existing.reorderPoint !== null && (row.reorderPoint !== existing.reorderPoint || row.reorderQty !== existing.reorderQty)) {
      duplicates.push(`${partNumber}: rows ${existing.sheetRow} and ${sheetRow} give different RP/RQ; row ${existing.sheetRow} used.`);
    } else if (existing.reorderPoint === null && row.reorderPoint !== null) { existing.reorderPoint = row.reorderPoint; existing.reorderQty = row.reorderQty; }
    if (row.module && existing.module !== row.module) duplicates.push(`${partNumber}: also listed under ${row.module} (row ${sheetRow}); module kept as ${existing.module || "—"}.`);
  });

  const sap = new Map<string, SapRef>();
  const spares = wb.Sheets["Spares Tool"];
  if (spares) {
    const srows = XLSX.utils.sheet_to_json<unknown[]>(spares, { header: 1, raw: true, defval: null });
    const h = srows[0] ?? [];
    const i = { plant: headerIndex(h, "Plant"), mat: headerIndex(h, "Material"), desc: headerIndex(h, "Description"), usable: headerIndex(h, "Total Useable Inv"), ss: headerIndex(h, "Safety Stock (APO)"), open: headerIndex(h, "Open Orders") };
    if (i.mat >= 0) for (const r of srows.slice(1)) {
      const p = canonicalPart(r[i.mat]);
      if (!p || (i.plant >= 0 && text(r[i.plant]) && text(r[i.plant]) !== "US36") || sap.has(p)) continue;
      sap.set(p, { usableStock: i.usable >= 0 ? num(r[i.usable]) : null, safetyStock: i.ss >= 0 ? num(r[i.ss]) : null, openOrders: i.open >= 0 ? num(r[i.open]) : null, description: i.desc >= 0 ? text(r[i.desc]) : "" });
    }
  } else warnings.push('Sheet "Spares Tool" not found; SAP reference figures are omitted.');
  const squash = (v: string) => v.toUpperCase().replace(/[^A-Z0-9]/g, "");
  for (const b of bom) {
    const ref = sap.get(b.partNumber);
    if (!ref) warnings.push(`${b.partNumber}: not found in SAP Spares Tool (plant US36) — check the part number.`);
    else if (b.description && ref.description && squash(b.description) !== squash(ref.description)) warnings.push(`${b.partNumber}: BOM description "${b.description}" differs from SAP "${ref.description}".`);
  }
  return { bom, sap, duplicates, warnings };
}

const show = (v: unknown) => Array.isArray(v) ? (v.length ? v.join(", ") : "—") : v === "" || v === null || v === undefined ? "—" : String(v);

export function buildBomPreview(parsed: ReturnType<typeof parseBomWorkbook>, parts: Part[]): BomImportPreview {
  const byNumber = new Map(parts.map(p => [canonicalPart(p.partNumber), p]));
  const proposals: BomProposal[] = []; const missingParts: BomProposal[] = [];
  for (const bom of parsed.bom) {
    const part = byNumber.get(bom.partNumber) ?? null;
    const sap = parsed.sap.get(bom.partNumber) ?? null;
    const changes: FieldChange[] = [];
    const add = (field: FieldChange["field"], label: string, from: unknown, to: unknown) => {
      if (JSON.stringify(from) !== JSON.stringify(to)) changes.push({ field, label, from: show(from), to: show(to), value: to });
    };
    if (part) {
      if (bom.description) add("description", "Description", part.description, bom.description);
      if (bom.module) add("module", "Module", part.module || "", bom.module);
      if (bom.side) add("system_side", "Dry/Wet", part.systemSide || "Not mapped", bom.side);
      // No model quantity on the BOM means 5600; compared with the stored value so blanks are filled in.
      add("supported_models", "Models", [...(part.supportedModels ?? [])].sort(), effectiveModels(bom.models).sort());
      add("on_plan", "On plan", part.onPlan, bom.onPlan);
      if (bom.reorderPoint !== null) {
        add("min_qty", "Min (RP)", part.minQty, bom.reorderPoint);
        if (bom.reorderQty !== null) add("max_qty", "Max (RP+RQ)", part.maxQty, bom.reorderPoint + bom.reorderQty);
      }
    }
    const proposal = { partNumber: bom.partNumber, part, bom, sap, changes, onHandDifference: part && sap?.usableStock != null ? sap.usableStock - part.qoh : null };
    (part ? proposals : missingParts).push(proposal);
  }
  const onBom = new Set(parsed.bom.map(b => b.partNumber));
  const notOnBom = parts.filter(p => !onBom.has(canonicalPart(p.partNumber)));
  return { proposals, missingParts, notOnBom, duplicates: parsed.duplicates, warnings: parsed.warnings };
}

/** Updates payload for the audited part-master action; min/max are kept consistent. */
export function proposalUpdates(p: BomProposal): Record<string, unknown> {
  const updates = Object.fromEntries(p.changes.map(c => [c.field, c.value]));
  const min = (updates.min_qty as number | undefined) ?? p.part?.minQty ?? 0;
  const max = (updates.max_qty as number | undefined) ?? p.part?.maxQty ?? 0;
  if (max < min) updates.max_qty = min;
  return updates;
}

/* ── Kits: "<model> Required" sheets ─────────────────────────────────────── */

export type KitSheetLine = { partNumber: string; description: string; qtyRequired: number; module: string; sourceLine: string };
export type KitSheet = { sheet: string; model: string; lines: KitSheetLine[]; warnings: string[] };

/**
 * Each "3600 Required" / "5600 Required" / "7600 Required Parts" sheet lists
 * sections (Wet Parts, Shared Parts, Dry Parts, Final Line Prep…), each with a
 * "Part | Description | Quantity Required" header. A part may appear in more
 * than one section; each section stays its own kit line so demand totals add up.
 */
export function parseKitSheets(buffer: ArrayBuffer): KitSheet[] {
  const wb = XLSX.read(buffer, { type: "array" });
  const out: KitSheet[] = [];
  for (const name of wb.SheetNames) {
    const model = /^(\d{4})\s+Required/i.exec(name.trim())?.[1];
    if (!model) continue;
    const rows = XLSX.utils.sheet_to_json<unknown[]>(wb.Sheets[name], { header: 1, raw: true, defval: null });
    const lines: KitSheetLine[] = []; const warnings: string[] = [];
    let side = ""; let section = ""; let inTable = false;
    rows.forEach((r, i) => {
      const a = text(r[0]); const b = text(r[1]); const qtyRaw = r[2];
      if (!a && !b) return;
      if (/required parts(\s*\(continued\))?$/i.test(a)) { const s = a.replace(/\s*required parts(\s*\(continued\))?$/i, "").replace(/\s*side$/i, "").trim(); if (!/\(continued\)/i.test(a)) { side = s; section = ""; inTable = false; } return; }
      if (/^part$/i.test(a) && /description/i.test(b)) { inTable = true; return; }
      // Section headings ("Dry Parts") can sit inside a running table with no new header row.
      if (a && !b && qtyRaw == null) { section = a; return; }
      if (!inTable) return;
      const partNumber = canonicalPart(r[0]);
      const qty = num(qtyRaw);
      if (!partNumber) return;
      if (qty === null || !Number.isInteger(qty) || qty <= 0) { warnings.push(`${name} row ${i + 1} ${partNumber}: quantity "${text(qtyRaw)}" is not a positive whole number; line skipped.`); return; }
      const module = (side && section && !section.toLowerCase().startsWith(side.toLowerCase()) ? `${side} · ${section}` : section || side) || "Kit";
      lines.push({ partNumber, description: b, qtyRequired: qty, module, sourceLine: `${name}!A${i + 1}` });
    });
    out.push({ sheet: name, model, lines, warnings });
  }
  return out;
}

export type KitLineDiff = { partNumber: string; module: string; from: number | null; to: number | null; description: string };

/** Compare a kit's current lines with a sheet, keyed by part + section. */
export function diffKit(current: { partNumber: string; module?: string; qtyRequired: number; description: string }[], sheet: KitSheet): KitLineDiff[] {
  const key = (p: string, m?: string) => `${canonicalPart(p)}|${(m ?? "").toLowerCase()}`;
  const before = new Map<string, { qty: number; description: string; module: string }>();
  for (const c of current) {
    const k = key(c.partNumber, c.module);
    const prev = before.get(k);
    before.set(k, { qty: (prev?.qty ?? 0) + c.qtyRequired, description: c.description, module: c.module ?? "" });
  }
  const after = new Map(sheet.lines.map(l => [key(l.partNumber, l.module), l]));
  const diffs: KitLineDiff[] = [];
  for (const [k, l] of after) { const b = before.get(k); if (!b || b.qty !== l.qtyRequired) diffs.push({ partNumber: l.partNumber, module: l.module, from: b?.qty ?? null, to: l.qtyRequired, description: l.description }); }
  for (const [k, b] of before) if (!after.has(k)) diffs.push({ partNumber: k.split("|")[0], module: b.module, from: b.qty, to: null, description: b.description });
  return diffs;
}

export function nextKitRevision(revision: string): string {
  const r = revision.trim() || "1";
  return /^\d+$/.test(r) ? String(Number(r) + 1) : `${r}.1`;
}
