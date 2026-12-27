import { useQuery } from "convex/react";
import { MessageSquare, Pencil, UserPlus } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { api } from "../../../convex/_generated/api";
import { analyzerKind, progressStages, type RemKind } from "../../../convex/remProgressContract";
import { useRemCoreData } from "../../hooks/useRemCoreData";
import { type BoardUnit, unitNoteCount, unitStage, unitType } from "../../lib/remBoard";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "../ui/dialog";
import { RemProgressDialog } from "./RemProgressDialog";
import { overallText } from "./RemStageTrack";
import { RemTaskNotes } from "./RemTaskNotes";
import { RemTimestamp } from "./RemTimestamp";

const PRODUCTS: { kind: RemKind; label: string }[] = [
  { kind: "analyzer", label: "VITROS" },
  { kind: "vision", label: "VISION" },
  { kind: "lvcc", label: "LVCC" },
];

type Selected = { kind: RemKind; id: string; serial: string; stage: string };

/** Everyone currently listing a serial on today's Whiteboard card. */
export type OnIt = Map<string, string[]>;

/**
 * Every unit still in process, by product and stage. Opening a unit gives its discussion thread
 * and the audited REM progress dialog, so the Whiteboard and the Kanban update the same records.
 */
export function WhiteboardInProcess({ onIt, canWrite, mySerials, onJoin }: {
  onIt: OnIt;
  canWrite: boolean;
  mySerials: ReadonlySet<string>;
  onJoin: (serial: string) => Promise<void>;
}) {
  const data = useRemCoreData();
  const pulse = useQuery(api.realtimePulse.watch, {});
  const lastPulse = useRef<number | null>(null);
  const [selected, setSelected] = useState<Selected | null>(null);
  const [editing, setEditing] = useState<Selected | null>(null);
  const [joining, setJoining] = useState(false);
  const { refresh } = data;

  // Someone saved a REM change: reload straight away instead of waiting for the 10 s poll.
  useEffect(() => {
    if (!pulse) return;
    const previous = lastPulse.current;
    lastPulse.current = pulse.version;
    if (previous !== null && pulse.version > previous) void refresh();
  }, [pulse, refresh]);

  const groups = PRODUCTS.map(({ kind, label }) => {
    const units: BoardUnit[] = kind === "lvcc" ? data.lvccItems : data.analyzers.filter((a) => analyzerKind(a.analyzerType) === kind);
    const open = units.filter((u) => !u.isComplete && unitStage(u, kind) !== "Complete");
    const known = progressStages(kind).map((s) => s.label);
    const stageNames = [...known, ...new Set(open.map((u) => unitStage(u, kind)).filter((s) => !known.includes(s)))];
    const columns = stageNames
      .map((stage) => ({ stage, units: open.filter((u) => unitStage(u, kind) === stage).sort((a, b) => a.serialNumber.localeCompare(b.serialNumber)) }))
      .filter((c) => c.units.length > 0);
    return { kind, label, count: open.length, columns };
  }).filter((g) => g.count > 0);

  const join = async (serial: string) => {
    setJoining(true);
    try { await onJoin(serial); } finally { setJoining(false); }
  };

  return (
    <section aria-labelledby="in-process" className="space-y-4">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 id="in-process" className="text-lg font-semibold text-white">In process</h2>
        <p className="text-sm text-slate-400">Tap a unit to update it or join the discussion. Changes appear here for everyone straight away.</p>
      </div>

      {data.isLoading && groups.length === 0 ? (
        <p role="status" className="text-slate-400">Loading units in process…</p>
      ) : data.error && groups.length === 0 ? (
        <p role="alert" className="rounded-2xl border border-rose-400/30 bg-rose-500/10 p-4 text-rose-200">Units in process couldn't be loaded. {data.error}</p>
      ) : groups.length === 0 ? (
        <p className="rounded-2xl border border-dashed border-white/15 p-6 text-center text-slate-400">Nothing is in process right now.</p>
      ) : groups.map((g) => (
        <div key={g.kind} className="space-y-2">
          <h3 className="text-sm font-semibold uppercase tracking-wider text-slate-400">{g.label} · {g.count}</h3>
          <div className="flex gap-3 overflow-x-auto pb-2 snap-x">
            {g.columns.map((col) => (
              <div key={col.stage} className="w-64 shrink-0 snap-start space-y-2">
                <p className="px-1 text-xs font-medium text-slate-300">{col.stage} <span className="text-slate-500">{col.units.length}</span></p>
                <ul className="space-y-2">
                  {col.units.map((u) => {
                    const people = onIt.get(u.serialNumber.toUpperCase()) ?? [];
                    const notes = unitNoteCount(u);
                    return (
                      <li key={u._id}>
                        <button type="button" onClick={() => setSelected({ kind: g.kind, id: u._id, serial: u.serialNumber, stage: col.stage })}
                          className="w-full rounded-xl border border-white/10 bg-slate-800/70 p-3 text-left transition hover:border-indigo-400/50 hover:bg-slate-800 focus-visible:outline focus-visible:outline-2 focus-visible:outline-indigo-400">
                          <div className="flex items-center justify-between gap-2">
                            <span className="font-mono text-sm font-semibold text-white">{u.serialNumber}</span>
                            <span className="text-xs font-semibold text-indigo-200">{overallText(g.kind, u.stageProgress)}</span>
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
                  })}
                </ul>
              </div>
            ))}
          </div>
        </div>
      ))}

      {selected && (
        <Dialog open onOpenChange={(o) => { if (!o) setSelected(null); }}>
          <DialogContent className="sm:max-w-2xl max-h-[90dvh] overflow-y-auto bg-slate-900 text-white">
            <DialogHeader>
              <DialogTitle className="font-mono">{selected.serial}</DialogTitle>
              <DialogDescription>
                {selected.stage}
                {(onIt.get(selected.serial.toUpperCase()) ?? []).length > 0 && <> · on it today: {onIt.get(selected.serial.toUpperCase())!.join(", ")}</>}
              </DialogDescription>
            </DialogHeader>
            {canWrite && (
              <div className="flex flex-wrap gap-2">
                <button type="button" onClick={() => { setEditing(selected); setSelected(null); }}
                  className="flex items-center gap-2 rounded-xl bg-indigo-600 px-4 py-2.5 font-semibold text-white hover:bg-indigo-500">
                  <Pencil className="h-4 w-4" aria-hidden />Update progress
                </button>
                <button type="button" disabled={joining || mySerials.has(selected.serial.toUpperCase())} onClick={() => void join(selected.serial)}
                  className="flex items-center gap-2 rounded-xl border border-white/15 px-4 py-2.5 font-semibold text-slate-100 hover:bg-white/5 disabled:opacity-50">
                  <UserPlus className="h-4 w-4" aria-hidden />{mySerials.has(selected.serial.toUpperCase()) ? "On my card today" : joining ? "Adding…" : "I'm on this today"}
                </button>
              </div>
            )}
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
