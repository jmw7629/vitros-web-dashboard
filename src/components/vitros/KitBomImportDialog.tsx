import { useAction } from "convex/react";
import { useEffect, useRef, useState } from "react";
import { api } from "../../../convex/_generated/api";
import type { Kit } from "../../hooks/useConvexData";
import { diffKit, nextKitRevision, parseKitSheets, type KitSheet } from "../../lib/bomMasterImport";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "../ui/dialog";
import { theme } from "./SharedComponents";

type Plan = { sheet: KitSheet; kitId: string };

const guessKit = (kits: Kit[], model: string) =>
  kits.find(k => [k.name, k.kitId, k.basePartNumber].some(v => v.includes(model)))?._id ?? "";

export function KitBomImportDialog({ kits, onDone, onClose, initialFile }: { kits: Kit[]; onDone: () => unknown; onClose: () => void; initialFile?: File }) {
  const replace = useAction(api.kitActions.replaceComponents);
  const [plans, setPlans] = useState<Plan[]>([]);
  const [fileName, setFileName] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [results, setResults] = useState<string[]>([]);
  const runId = useRef("");

  const load = async (file: File) => {
    setError(""); setResults([]);
    try {
      const sheets = parseKitSheets(await file.arrayBuffer());
      if (!sheets.length) throw new Error('No "<model> Required" sheets were found in this workbook.');
      setPlans(sheets.map(sheet => ({ sheet, kitId: guessKit(kits, sheet.model) })));
      setFileName(file.name); runId.current = crypto.randomUUID();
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
    setBusy(true); setError("");
    const out: string[] = [];
    for (const plan of plans) {
      const kit = kits.find(k => k._id === plan.kitId);
      if (!kit) continue;
      if (diffKit(kit.components, plan.sheet).length === 0) { out.push(`${kit.name}: already current`); continue; }
      try {
        const r = await replace({
          kitId: kit._id, expectedRevision: kit.revision, revision: nextKitRevision(kit.revision),
          components: plan.sheet.lines.map(l => ({ partNumber: l.partNumber, description: l.description, qtyRequired: l.qtyRequired, module: l.module, sourceLine: l.sourceLine })),
          reason: `Required parts from ${fileName} (${plan.sheet.sheet})`, correlationId: `kit-bom:${runId.current}:${kit._id}`,
        });
        out.push(`${kit.name}: updated to revision ${r.revision}${r.duplicate ? " (already applied)" : ""}`);
      } catch (e) { out.push(`${kit.name}: ${e instanceof Error ? e.message : "update failed"}`); }
    }
    setResults(out); setBusy(false);
    await onDone();
  };

  const cell = "px-2 py-1 border-b border-slate-700";
  const selectedKits = plans.map(p => p.kitId).filter(Boolean);
  const duplicateTarget = selectedKits.length !== new Set(selectedKits).size;

  return <Dialog open onOpenChange={o => { if (!o && !busy) onClose(); }}>
    <DialogContent className="sm:max-w-4xl max-h-[90dvh] overflow-y-auto" style={{ backgroundColor: theme.pageBg, color: theme.textPrimary }}>
      <DialogHeader>
        <DialogTitle>Update kits from BOM required parts</DialogTitle>
        <DialogDescription>Reads the 3600 / 5600 / 7600 Required sheets. Each kit's parts list is replaced with the sheet's (Wet, Dry, Shared and Final Line sections kept as separate lines). Review the differences, then apply. Every change is versioned and audited.</DialogDescription>
      </DialogHeader>
      <label className="block text-sm font-semibold">{initialFile ? `Using ${fileName || initialFile.name}. Choose a different workbook (.xlsx)` : "Integrated BOM workbook (.xlsx)"}
        <input type="file" accept=".xlsx,.xlsm,.xls" disabled={busy} className="block mt-1 text-sm" onChange={e => { const f = e.target.files?.[0]; if (f) void load(f); }} />
      </label>
      {error && <p role="alert" className="rounded-lg border border-red-500 p-3 text-sm">{error}</p>}
      {kits.length === 0 && <p role="alert" className="text-sm">No kits are loaded. Kits must exist before their parts can be updated.</p>}
      {plans.map((plan, idx) => {
        const kit = kits.find(k => k._id === plan.kitId);
        const diffs = kit ? diffKit(kit.components, plan.sheet) : [];
        return <section key={plan.sheet.sheet} className="rounded-xl border border-slate-600 p-3 space-y-2">
          <div className="flex flex-wrap items-center gap-3">
            <strong>{plan.sheet.sheet}</strong><span className="text-xs text-slate-400">{plan.sheet.lines.length} lines</span>
            <label className="text-sm flex items-center gap-2">Kit
              <select aria-label={`Kit for ${plan.sheet.sheet}`} className="rounded-lg p-2 bg-slate-800 border border-slate-600" value={plan.kitId} disabled={busy} onChange={e => setPlans(ps => ps.map((p, i) => i === idx ? { ...p, kitId: e.target.value } : p))}>
                <option value="">Skip this sheet</option>
                {kits.map(k => <option key={k._id} value={k._id}>{k.name} ({k.kitId}) · rev {k.revision}</option>)}
              </select>
            </label>
          </div>
          {plan.sheet.warnings.map(w => <p key={w} className="text-xs text-amber-300">{w}</p>)}
          {kit && (diffs.length === 0 ? <p className="text-sm text-emerald-300">Kit already matches this sheet.</p> :
            <details open={diffs.length <= 15}><summary className="cursor-pointer text-sm">{diffs.length} line changes</summary>
              <table className="w-full text-xs mt-2"><thead><tr className="text-left text-slate-400"><th className={cell}>Part</th><th className={cell}>Section</th><th className={cell}>Description</th><th className={cell}>Current qty</th><th className={cell}>New qty</th></tr></thead>
                <tbody>{diffs.map(d => <tr key={`${d.partNumber}|${d.module}`}><td className={`${cell} font-mono`}>{d.partNumber}</td><td className={cell}>{d.module || "—"}</td><td className={cell}>{d.description}</td><td className={cell}>{d.from ?? "new"}</td><td className={`${cell} ${d.to === null ? "text-red-300" : "text-emerald-300"}`}>{d.to ?? "removed"}</td></tr>)}</tbody>
              </table></details>)}
        </section>;
      })}
      {duplicateTarget && <p role="alert" className="text-sm text-amber-300">Two sheets point at the same kit. Choose a different kit or skip one.</p>}
      {results.length > 0 && <ul role="status" className="text-sm list-disc pl-5">{results.map(r => <li key={r}>{r}</li>)}</ul>}
      {plans.length > 0 && <div className="flex gap-2">
        <button type="button" className="rounded-lg px-4 py-3 bg-indigo-600 text-white font-semibold disabled:opacity-40" disabled={busy || duplicateTarget || !plans.some(p => p.kitId)} onClick={() => void apply()}>{busy ? "Applying…" : "Apply kit updates"}</button>
        <button type="button" className="rounded-lg px-4 py-3 border border-slate-600" disabled={busy} onClick={onClose}>Close</button>
      </div>}
    </DialogContent>
  </Dialog>;
}
