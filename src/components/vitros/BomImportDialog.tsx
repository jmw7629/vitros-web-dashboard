import { useAction } from "convex/react";
import { useEffect, useMemo, useRef, useState } from "react";
import { api } from "../../../convex/_generated/api";
import type { Part } from "../../hooks/useConvexData";
import { buildBomPreview, parseBomWorkbook, proposalUpdates, type BomImportPreview } from "../../lib/bomMasterImport";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "../ui/dialog";
import { theme } from "./SharedComponents";

type CreatePart = (p: { partNumber: string; description: string; type: string; qoh: number; min: number; max: number; onPlan: boolean }) => Promise<unknown>;
type Outcome = { partNumber: string; ok: boolean; detail: string };

export function BomImportDialog({ parts, defaultPartType, createPart, onDone, onClose, initialFile }: { parts: Part[]; defaultPartType: string; createPart: CreatePart; onDone: () => unknown; onClose: () => void; initialFile?: File }) {
  const updatePartMaster = useAction(api.partMasterActions.updatePartMaster);
  const [preview, setPreview] = useState<BomImportPreview | null>(null);
  const [fileName, setFileName] = useState("");
  const [error, setError] = useState("");
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [addMissing, setAddMissing] = useState(false);
  const [busy, setBusy] = useState(false);
  const [outcomes, setOutcomes] = useState<Outcome[]>([]);
  const [tab, setTab] = useState<"changes" | "new" | "sap" | "notes">("changes");
  const runId = useRef("");

  const changed = useMemo(() => preview?.proposals.filter(p => p.changes.length) ?? [], [preview]);
  const sapDiffs = useMemo(() => preview?.proposals.filter(p => p.sap && (p.onHandDifference !== 0 || p.sap.safetyStock !== null)) ?? [], [preview]);

  const load = async (file: File) => {
    setError(""); setOutcomes([]); setPreview(null);
    try {
      const parsed = parseBomWorkbook(await file.arrayBuffer());
      const next = buildBomPreview(parsed, parts);
      setPreview(next); setFileName(file.name);
      setSelected(new Set(next.proposals.filter(p => p.changes.length).map(p => p.partNumber)));
      runId.current = crypto.randomUUID();
    } catch (e) { setError(e instanceof Error ? e.message : "Unable to read workbook"); }
  };

  // A file already chosen on another screen (REM Bulk Import) is read straight away.
  const loadedInitial = useRef(false);
  useEffect(() => {
    if (!initialFile || loadedInitial.current) return;
    loadedInitial.current = true;
    void load(initialFile);
  });

  const apply = async () => {
    if (!preview || busy) return;
    setBusy(true); setError("");
    const results: Outcome[] = [];
    for (const p of changed.filter(x => selected.has(x.partNumber))) {
      if (!p.part) continue;
      try {
        await updatePartMaster({ partId: p.part._id, updates: proposalUpdates(p), expectedVersion: p.part.version ?? 1, correlationId: `bom-import:${runId.current}:${p.partNumber}`, reason: `Integrated BOM import (${fileName}, row ${p.bom.sheetRow})` });
        results.push({ partNumber: p.partNumber, ok: true, detail: p.changes.map(c => c.label).join(", ") });
      } catch (e) { results.push({ partNumber: p.partNumber, ok: false, detail: e instanceof Error ? e.message : "Update failed" }); }
    }
    if (addMissing) for (const p of preview.missingParts) {
      const min = p.bom.reorderPoint ?? 0;
      try {
        await createPart({ partNumber: p.partNumber, description: p.bom.description || p.sap?.description || p.partNumber, type: defaultPartType, qoh: 0, min, max: Math.max(min, min + (p.bom.reorderQty ?? 0)), onPlan: p.bom.onPlan });
        results.push({ partNumber: p.partNumber, ok: true, detail: "Added (on hand 0)" });
      } catch (e) { results.push({ partNumber: p.partNumber, ok: false, detail: e instanceof Error ? e.message : "Add failed" }); }
    }
    setOutcomes(results); setBusy(false);
    await onDone();
  };

  const toggle = (pn: string) => setSelected(s => { const n = new Set(s); if (n.has(pn)) n.delete(pn); else n.add(pn); return n; });
  const cell = "px-2 py-1.5 border-b border-slate-700 align-top";
  const failed = outcomes.filter(o => !o.ok);

  return <Dialog open onOpenChange={o => { if (!o && !busy) onClose(); }}>
    <DialogContent className="sm:max-w-5xl max-h-[90dvh] overflow-y-auto" style={{ backgroundColor: theme.pageBg, color: theme.textPrimary }}>
      <DialogHeader>
        <DialogTitle>Import Integrated BOM</DialogTitle>
        <DialogDescription>Updates descriptions, module, Dry/Wet, models, on-plan and stocking plan (Min = RP, Max = RP + RQ). On-hand is never overwritten — SAP figures are shown for review only. Nothing changes until you apply.</DialogDescription>
      </DialogHeader>
      <label className="block text-sm font-semibold">{initialFile ? `Using ${fileName || initialFile.name}. Choose a different workbook (.xlsx)` : "Workbook (.xlsx)"}
        <input type="file" accept=".xlsx,.xlsm,.xls" disabled={busy} className="block mt-1 text-sm" onChange={e => { const f = e.target.files?.[0]; if (f) void load(f); }} />
      </label>
      {error && <p role="alert" className="rounded-lg border border-red-500 p-3 text-sm">{error}</p>}
      {preview && <>
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-sm">
          {[["Parts with changes", changed.length], ["On BOM, not in stock", preview.missingParts.length], ["In stock, not on BOM", preview.notOnBom.length], ["Notes / duplicates", preview.warnings.length + preview.duplicates.length]].map(([l, n]) => <div key={l} className="rounded-xl border border-slate-600 p-3"><div className="text-slate-400">{l}</div><strong className="text-xl">{n}</strong></div>)}
        </div>
        <div role="tablist" className="flex gap-2 flex-wrap text-sm">
          {([["changes", "Changes"], ["new", "New parts"], ["sap", "SAP stock & safety stock"], ["notes", "Notes"]] as const).map(([k, l]) => <button key={k} role="tab" aria-selected={tab === k} className={`min-h-11 px-3 rounded-lg border ${tab === k ? "border-indigo-400 bg-indigo-500/20" : "border-slate-600"}`} onClick={() => setTab(k)}>{l}</button>)}
        </div>
        {tab === "changes" && (changed.length === 0 ? <p>Stock Summary already matches the BOM.</p> : <div className="overflow-x-auto"><table className="w-full text-xs"><thead><tr className="text-left text-slate-400"><th className={cell}><input type="checkbox" aria-label="Select all" checked={selected.size === changed.length} onChange={e => setSelected(e.target.checked ? new Set(changed.map(p => p.partNumber)) : new Set())} /></th><th className={cell}>Part</th><th className={cell}>Field</th><th className={cell}>Current</th><th className={cell}>BOM</th></tr></thead><tbody>
          {changed.map(p => p.changes.map((c, i) => <tr key={p.partNumber + c.field}>{i === 0 && <><td className={cell} rowSpan={p.changes.length}><input type="checkbox" aria-label={`Apply ${p.partNumber}`} checked={selected.has(p.partNumber)} onChange={() => toggle(p.partNumber)} /></td><td className={`${cell} font-mono`} rowSpan={p.changes.length}>{p.partNumber}<div className="text-slate-500">row {p.bom.sheetRow}</div></td></>}<td className={cell}>{c.label}</td><td className={`${cell} text-slate-400`}>{c.from}</td><td className={`${cell} text-emerald-300`}>{c.to}</td></tr>))}
        </tbody></table></div>)}
        {tab === "new" && <div className="space-y-2 text-sm">
          <label className="flex items-center gap-2"><input type="checkbox" checked={addMissing} onChange={e => setAddMissing(e.target.checked)} /> Add these {preview.missingParts.length} BOM parts to Stock Summary with on hand 0</label>
          <ul className="text-xs font-mono max-h-64 overflow-y-auto">{preview.missingParts.map(p => <li key={p.partNumber}>{p.partNumber} — {p.bom.description || p.sap?.description || "no description"} · Min {p.bom.reorderPoint ?? "—"}</li>)}</ul>
          {preview.notOnBom.length > 0 && <details><summary className="cursor-pointer">In Stock Summary but not on the BOM ({preview.notOnBom.length}) — left unchanged</summary><ul className="text-xs font-mono">{preview.notOnBom.map(p => <li key={p._id}>{p.partNumber} — {p.description}</li>)}</ul></details>}
        </div>}
        {tab === "sap" && <div className="overflow-x-auto"><p className="text-xs text-slate-400 mb-2">SAP plant US36 figures from the Spares Tool sheet. Differences are for review; record real count corrections through Cycle Count so the ledger stays the authority.</p><table className="w-full text-xs"><thead><tr className="text-left text-slate-400"><th className={cell}>Part</th><th className={cell}>On hand (system)</th><th className={cell}>SAP usable</th><th className={cell}>Difference</th><th className={cell}>Safety stock (APO)</th><th className={cell}>Open orders</th><th className={cell}>Min</th></tr></thead><tbody>
          {sapDiffs.map(p => <tr key={p.partNumber}><td className={`${cell} font-mono`}>{p.partNumber}</td><td className={cell}>{p.part?.qoh}</td><td className={cell}>{p.sap?.usableStock ?? "—"}</td><td className={cell}>{p.onHandDifference ?? "—"}</td><td className={cell}>{p.sap?.safetyStock ?? "—"}</td><td className={cell}>{p.sap?.openOrders ?? "—"}</td><td className={cell}>{p.part?.minQty}</td></tr>)}
        </tbody></table></div>}
        {tab === "notes" && <ul className="text-xs list-disc pl-5">{[...preview.duplicates.map(d => `Duplicate part: ${d}`), ...preview.warnings].map(w => <li key={w}>{w}</li>)}{!preview.duplicates.length && !preview.warnings.length && <li>No issues found.</li>}</ul>}
        {outcomes.length > 0 && <div role="status" className="rounded-lg border border-slate-600 p-3 text-sm">{outcomes.length - failed.length} applied, {failed.length} failed.{failed.length > 0 && <ul className="text-xs mt-2">{failed.map(o => <li key={o.partNumber}>{o.partNumber}: {o.detail}</li>)}</ul>}</div>}
        <div className="flex gap-2">
          <button type="button" className="rounded-lg px-4 py-3 bg-indigo-600 text-white font-semibold disabled:opacity-40" disabled={busy || (selected.size === 0 && !(addMissing && preview.missingParts.length))} onClick={() => void apply()}>{busy ? "Applying…" : `Apply ${selected.size} part updates${addMissing ? ` + add ${preview.missingParts.length}` : ""}`}</button>
          <button type="button" className="rounded-lg px-4 py-3 border border-slate-600" disabled={busy} onClick={onClose}>Close</button>
        </div>
      </>}
    </DialogContent>
  </Dialog>;
}
