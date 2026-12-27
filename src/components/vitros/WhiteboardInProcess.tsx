import { useQuery } from "convex/react";
import { ChevronDown, MessageSquare, Pencil, UserPlus } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { api } from "../../../convex/_generated/api";
import type { RemKind } from "../../../convex/remProgressContract";
import type { LVCCItem, REMAnalyzer } from "../../hooks/useConvexData";
import { type BoardUnit, unitNoteCount, unitStage, unitType } from "../../lib/remBoard";
import { type Zone, ZONES, unitsInZone, unitsOfKind } from "../../lib/whiteboardZones";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "../ui/dialog";
import { RemProgressDialog } from "./RemProgressDialog";
import { overallText } from "./RemStageTrack";
import { RemTaskNotes } from "./RemTaskNotes";
import { RemTimestamp } from "./RemTimestamp";

/** Everyone listing a serial on today's Whiteboard card, by upper-case serial. */
export type OnIt = Map<string, string[]>;

export type RemBoardData = {
  analyzers: REMAnalyzer[];
  lvccItems: LVCCItem[];
  isLoading: boolean;
  error: string | null;
  refresh: () => Promise<void>;
};

type Selected = { kind: RemKind; id: string; serial: string; stage: string };

/**
 * The units in process, shaped by the signed-in engineer's card: their zone first, with their own
 * unit's discussion open, then every other zone. Writes go through the audited REM progress and
 * task-note actions, so the Whiteboard and the Kanban change the same records.
 */
export function WhiteboardInProcess({ data, onIt, myZone, myUnit, mySerials, onJoin }: {
  data: RemBoardData;
  onIt: OnIt;
  myZone: Zone | null;
  myUnit: string | null;
  mySerials: ReadonlySet<string>;
  onJoin: (unit: BoardUnit, zone: Zone) => Promise<void>;
}) {
  const pulse = useQuery(api.realtimePulse.watch, {});
  const lastPulse = useRef<number | null>(null);
  const [selected, setSelected] = useState<(Selected & { zone: Zone; unit: BoardUnit }) | null>(null);
  const [editing, setEditing] = useState<Selected | null>(null);
  const [joining, setJoining] = useState(false);
  const [showOthers, setShowOthers] = useState(!myZone);
  const { refresh } = data;

  useEffect(() => { setShowOthers(!myZone); }, [myZone]);

  // Someone saved a REM change: reload straight away rather than waiting for the 10 s poll.
  useEffect(() => {
    if (!pulse) return;
    const previous = lastPulse.current;
    lastPulse.current = pulse.version;
    if (previous !== null && pulse.version > previous) void refresh();
  }, [pulse, refresh]);

  const zoneUnits = (z: Zone) => unitsInZone(z, data.analyzers, data.lvccItems);
  const myUnits = myZone ? zoneUnits(myZone) : [];
  const mine = myUnit ? myUnits.find((u) => u.serialNumber.toUpperCase() === myUnit.toUpperCase()) ?? null : null;

  // Every other zone with something in it, grouped by product, plus units in stages the Kanban doesn't list.
  const products = [...new Set(ZONES.map((z) => z.product))].map((product) => {
    const zones = ZONES.filter((z) => z.product === product && z.key !== myZone?.key)
      .map((zone) => ({ zone, units: zoneUnits(zone) }))
      .filter((c) => c.units.length > 0);
    const kind = ZONES.find((z) => z.product === product)!.kind;
    const known = new Set(ZONES.filter((z) => z.product === product).map((z) => z.stage));
    const extra = unitsOfKind(kind, data.analyzers, data.lvccItems).filter((u) => !u.isComplete && !known.has(unitStage(u, kind)) && unitStage(u, kind) !== "Complete");
    return { product, zones, extra, kind, count: zones.reduce((n, c) => n + c.units.length, 0) + extra.length };
  }).filter((p) => p.count > 0);

  const open = (unit: BoardUnit, zone: Zone) => setSelected({ kind: zone.kind, id: unit._id, serial: unit.serialNumber, stage: zone.stage, zone, unit });
  const join = async (unit: BoardUnit, zone: Zone) => {
    setJoining(true);
    try { await onJoin(unit, zone); } finally { setJoining(false); }
  };

  const card = (u: BoardUnit, zone: Zone) => {
    const people = onIt.get(u.serialNumber.toUpperCase()) ?? [];
    const notes = unitNoteCount(u);
    const isMine = mySerials.has(u.serialNumber.toUpperCase());
    return (
      <li key={u._id}>
        <button type="button" onClick={() => open(u, zone)}
          className={`w-full rounded-xl border p-3 text-left transition hover:bg-slate-800 focus-visible:outline focus-visible:outline-2 focus-visible:outline-indigo-400 ${isMine ? "border-indigo-400/60 bg-indigo-500/10" : "exec-surface border-transparent bg-slate-800/70"}`}>
          <div className="flex items-center justify-between gap-2">
            <span className="font-mono text-sm font-semibold text-white">{u.serialNumber}</span>
            <span className="text-xs font-semibold text-indigo-200">{overallText(zone.kind, u.stageProgress)}</span>
          </div>
          <p className="text-xs text-slate-400">{unitType(u)}</p>
          <div className="mt-1 text-[11px] text-slate-500"><RemTimestamp updatedAt={u.progressUpdatedAt} engineer={u.progressEngineerName} /></div>
          {(people.length > 0 || notes > 0) && (
            <div className="mt-2 flex items-center justify-between gap-2">
              <span className="flex -space-x-1.5" role="group" aria-label={people.length ? `On it today: ${people.join(", ")}` : undefined}>
                {people.slice(0, 4).map((p) => (
                  <span key={p} className="grid h-6 w-6 place-items-center rounded-full bg-indigo-500/40 text-[10px] font-bold text-white ring-2 ring-slate-800">{p}</span>
                ))}
              </span>
              {notes > 0 && <span className="flex items-center gap-1 text-xs text-amber-300"><MessageSquare className="h-3.5 w-3.5" aria-hidden />{notes}</span>}
            </div>
          )}
        </button>
      </li>
    );
  };

  const column = (zone: Zone, units: BoardUnit[], label = zone.stage) => (
    <div key={zone.key} className="w-64 shrink-0 snap-start space-y-2">
      <p className="px-1 text-xs font-medium text-slate-300">{label} <span className="text-slate-500">{units.length}</span></p>
      <ul className="space-y-2">{units.map((u) => card(u, zone))}</ul>
    </div>
  );

  const loading = data.isLoading && data.analyzers.length === 0 && data.lvccItems.length === 0;

  return (
    <section aria-labelledby="in-process" className="space-y-5">
      {loading ? (
        <p role="status" className="text-slate-400">Loading units in process…</p>
      ) : data.error && data.analyzers.length === 0 && data.lvccItems.length === 0 ? (
        <p role="alert" className="rounded-2xl border border-rose-400/30 bg-rose-500/10 p-4 text-rose-200">Units in process couldn't be loaded. {data.error}</p>
      ) : (
        <>
          {myZone && (
            <div className="space-y-3">
              <h2 id="in-process" className="text-lg font-semibold text-white">Your zone · {myZone.key} <span className="font-normal text-slate-400">{myUnits.length} in process</span></h2>
              {mine && (
                <div className="exec-surface space-y-3 rounded-2xl bg-indigo-500/10 p-4 ring-1 ring-indigo-400/40">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div>
                      <p className="font-mono text-xl font-semibold text-white">{mine.serialNumber}</p>
                      <p className="text-sm text-slate-300">{unitType(mine)} · {overallText(myZone.kind, mine.stageProgress)} · <RemTimestamp updatedAt={mine.progressUpdatedAt} engineer={mine.progressEngineerName} /></p>
                    </div>
                    <button type="button" onClick={() => setEditing({ kind: myZone.kind, id: mine._id, serial: mine.serialNumber, stage: myZone.stage })}
                      className="flex items-center gap-2 rounded-xl bg-indigo-600 px-4 py-2.5 font-semibold text-white hover:bg-indigo-500">
                      <Pencil className="h-4 w-4" aria-hidden />Update progress
                    </button>
                  </div>
                  <h3 className="text-sm font-semibold text-slate-300">Discussion</h3>
                  <RemTaskNotes key={`${myZone.kind}:${mine._id}`} kind={myZone.kind} recordId={mine._id} initialStage={myZone.stage} onChanged={() => void refresh()} />
                </div>
              )}
              {myUnits.length === 0 ? (
                <p className="rounded-2xl border border-dashed border-white/15 p-5 text-center text-slate-400">Nothing is in {myZone.key} right now.</p>
              ) : (
                <ul className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4">{myUnits.map((u) => card(u, myZone))}</ul>
              )}
            </div>
          )}

          <div className="space-y-3">
            {myZone ? (
              <button type="button" aria-expanded={showOthers} onClick={() => setShowOthers((v) => !v)}
                className="flex items-center gap-2 text-lg font-semibold text-white">
                <ChevronDown className={`h-5 w-5 transition-transform ${showOthers ? "" : "-rotate-90"}`} aria-hidden />
                Everything else in process <span className="text-sm font-normal text-slate-400">{products.reduce((n, p) => n + p.count, 0)}</span>
              </button>
            ) : (
              <h2 id="in-process" className="text-lg font-semibold text-white">In process</h2>
            )}
            {showOthers && (products.length === 0 ? (
              <p className="rounded-2xl border border-dashed border-white/15 p-5 text-center text-slate-400">Nothing else is in process.</p>
            ) : products.map((p) => (
              <div key={p.product} className="space-y-2">
                <h3 className="text-sm font-semibold uppercase tracking-wider text-slate-400">{p.product} · {p.count}</h3>
                <div className="flex snap-x gap-3 overflow-x-auto pb-2">
                  {p.zones.map((c) => column(c.zone, c.units))}
                  {p.extra.length > 0 && column({ key: `${p.product} · other`, product: p.product, kind: p.kind, stage: "Other" }, p.extra, "Other stages")}
                </div>
              </div>
            )))}
          </div>
        </>
      )}

      {selected && (
        <Dialog open onOpenChange={(o) => { if (!o) setSelected(null); }}>
          <DialogContent className="max-h-[90dvh] overflow-y-auto bg-slate-900 text-white sm:max-w-2xl">
            <DialogHeader>
              <DialogTitle className="font-mono">{selected.serial}</DialogTitle>
              <DialogDescription>
                {selected.zone.key}
                {(onIt.get(selected.serial.toUpperCase()) ?? []).length > 0 && <> · on it today: {onIt.get(selected.serial.toUpperCase())!.join(", ")}</>}
              </DialogDescription>
            </DialogHeader>
            <div className="flex flex-wrap gap-2">
              <button type="button" onClick={() => { setEditing(selected); setSelected(null); }}
                className="flex items-center gap-2 rounded-xl bg-indigo-600 px-4 py-2.5 font-semibold text-white hover:bg-indigo-500">
                <Pencil className="h-4 w-4" aria-hidden />Update progress
              </button>
              <button type="button" disabled={joining || mySerials.has(selected.serial.toUpperCase())} onClick={() => void join(selected.unit, selected.zone).then(() => setSelected(null))}
                className="flex items-center gap-2 rounded-xl border border-white/15 px-4 py-2.5 font-semibold text-slate-100 hover:bg-white/5 disabled:opacity-50">
                <UserPlus className="h-4 w-4" aria-hidden />{mySerials.has(selected.serial.toUpperCase()) ? "This is my unit today" : joining ? "Switching…" : "Make this my unit today"}
              </button>
            </div>
            <h3 className="pt-2 text-sm font-semibold text-slate-300">Discussion</h3>
            <RemTaskNotes key={`${selected.kind}:${selected.id}`} kind={selected.kind} recordId={selected.id} initialStage={selected.stage} onChanged={() => void refresh()} />
          </DialogContent>
        </Dialog>
      )}
      {editing && (
        <RemProgressDialog key={`${editing.kind}:${editing.id}`} kind={editing.kind} recordId={editing.id} title={editing.serial}
          onClose={() => setEditing(null)} onSaved={() => void refresh()} />
      )}
    </section>
  );
}
