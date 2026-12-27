import { useMutation } from "convex/react";
import { ConvexError } from "convex/values";
import { useState } from "react";
import { api } from "../../convex/_generated/api";
import { ZONES } from "../../convex/workZones";
import { theme } from "./vitros/SharedComponents";

export type EmployeeDuty = { employeeId: string; trainedZones: string[]; mainZone: string | null; revision: number };

const PRODUCTS = [...new Set(ZONES.map((z) => z.product))];

/** Tick the zones someone is trained on, then pick one of them as their main duty. */
export function EmployeeDutiesEditor({ employeeId, name, duty, onDone }: {
  employeeId: string;
  name: string;
  duty: EmployeeDuty | null;
  onDone: () => void;
}) {
  const save = useMutation(api.employeeDuties.set);
  const [trained, setTrained] = useState<Set<string>>(() => new Set(duty?.trainedZones ?? []));
  const [main, setMain] = useState<string | null>(duty?.mainZone ?? null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [requestId] = useState(() => crypto.randomUUID());

  const toggle = (key: string) => {
    const next = new Set(trained);
    if (next.has(key)) {
      next.delete(key);
      if (main === key) setMain(null);
    } else {
      next.add(key);
      if (!main) setMain(key);
    }
    setTrained(next);
  };

  const submit = async () => {
    setBusy(true);
    setError(null);
    try {
      await save({ employeeId, trainedZones: ZONES.map((z) => z.key).filter((k) => trained.has(k)), mainZone: main, expectedRevision: duty?.revision ?? 0, correlationId: requestId });
      onDone();
    } catch (e) {
      setError(e instanceof ConvexError && typeof e.data?.message === "string" ? e.data.message : "Couldn't save the duties. Try again.");
      setBusy(false);
    }
  };

  return (
    <fieldset className="space-y-3 border-t px-4 py-3" style={{ borderColor: theme.cardBorder, backgroundColor: "rgba(99,102,241,0.06)" }} disabled={busy}>
      <legend className="sr-only">Duties for {name}</legend>
      <p className="text-xs" style={{ color: theme.textSecondary }}>Tick every zone {name} is trained on, then choose their main duty. The Whiteboard opens there; they can still pick another zone on the day.</p>
      <div className="grid gap-3 sm:grid-cols-3">
        {PRODUCTS.map((p) => (
          <div key={p} className="space-y-1.5">
            <p className="text-xs font-semibold uppercase tracking-wider" style={{ color: theme.textMuted }}>{p}</p>
            {ZONES.filter((z) => z.product === p).map((z) => (
              <div key={z.key} className="flex items-center justify-between gap-2 text-sm" style={{ color: theme.textPrimary }}>
                <label className="flex items-center gap-2">
                  <input type="checkbox" checked={trained.has(z.key)} onChange={() => toggle(z.key)} className="h-4 w-4 accent-indigo-500" />
                  {z.stage}
                </label>
                {trained.has(z.key) && (
                  <label className="flex items-center gap-1 text-xs" style={{ color: main === z.key ? "#a5b4fc" : theme.textMuted }}>
                    <input type="radio" name={`main-${employeeId}`} checked={main === z.key} onChange={() => setMain(z.key)} className="accent-indigo-500" />
                    Main
                  </label>
                )}
              </div>
            ))}
          </div>
        ))}
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <button type="button" onClick={() => void submit()} className="rounded-lg px-3 py-1.5 text-xs font-bold text-white disabled:opacity-40" style={{ backgroundColor: "#22c55e" }}>
          {busy ? "Saving…" : "Save duties"}
        </button>
        <button type="button" onClick={onDone} className="rounded-lg px-3 py-1.5 text-xs font-bold" style={{ backgroundColor: theme.cardBg, color: theme.textMuted }}>Cancel</button>
        {error && <p role="alert" className="text-xs" style={{ color: theme.statusOut }}>{error}</p>}
      </div>
    </fieldset>
  );
}
