import { useMutation, useQuery } from "convex/react";
import { ConvexError } from "convex/values";
import { useEffect, useMemo, useState } from "react";
import { api } from "../../../convex/_generated/api";
import { type OnIt, WhiteboardInProcess } from "../../components/vitros/WhiteboardInProcess";

type Status = "on_track" | "blocked" | "done" | "out";
const STATUSES: { value: Status; label: string; tone: string }[] = [
  { value: "on_track", label: "On track", tone: "bg-emerald-500/15 text-emerald-200 border-emerald-400/40" },
  { value: "blocked", label: "Blocked", tone: "bg-rose-500/15 text-rose-200 border-rose-400/40" },
  { value: "done", label: "Done for today", tone: "bg-sky-500/15 text-sky-200 border-sky-400/40" },
  { value: "out", label: "Out today", tone: "bg-slate-500/20 text-slate-200 border-slate-400/40" },
];
const toneOf = (s: Status) => STATUSES.find((x) => x.value === s)?.tone ?? "";
const labelOf = (s: Status) => STATUSES.find((x) => x.value === s)?.label ?? s;

/** Local calendar day, so the board turns over at the user's midnight. */
function localDay(d = new Date()) {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

export function Whiteboard() {
  const [day, setDay] = useState(localDay);
  useEffect(() => {
    const t = setInterval(() => setDay(localDay()), 60_000);
    return () => clearInterval(t);
  }, []);
  const entries = useQuery(api.whiteboard.today, { day });
  const post = useMutation(api.whiteboard.post);
  const mine = useMemo(() => entries?.find((e) => e.mine), [entries]);

  const [focus, setFocus] = useState("");
  const [units, setUnits] = useState("");
  const [status, setStatus] = useState<Status>("on_track");
  const [loadedRev, setLoadedRev] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);
  const [requestId, setRequestId] = useState(() => crypto.randomUUID());

  // Fill the form with my saved card once per revision, without clobbering typing.
  useEffect(() => {
    const key = mine ? `${mine._id}:${mine.revision}` : `none:${day}`;
    if (key === loadedRev || entries === undefined) return;
    setLoadedRev(key);
    setFocus(mine?.focus ?? "");
    setUnits(mine?.units.join(", ") ?? "");
    setStatus((mine?.status as Status | undefined) ?? "on_track");
  }, [mine, day, entries, loadedRev]);

  const save = async () => {
    setBusy(true);
    setMessage(null);
    try {
      await post({ day, focus, units: units.split(/[,\n]/), status, correlationId: requestId });
      setRequestId(crypto.randomUUID());
      setMessage({ ok: true, text: "Saved to the Whiteboard." });
    } catch (e) {
      const text = e instanceof ConvexError && typeof e.data?.message === "string" ? e.data.message : "Couldn't save. Check your connection and try again.";
      setMessage({ ok: false, text });
    } finally {
      setBusy(false);
    }
  };

  // Who has each serial on their card today (people marked out are not on anything).
  const onIt = useMemo<OnIt>(() => {
    const map: OnIt = new Map();
    for (const e of entries ?? []) {
      if (e.status === "out") continue;
      for (const u of e.units) map.set(u.toUpperCase(), [...(map.get(u.toUpperCase()) ?? []), e.initials]);
    }
    return map;
  }, [entries]);
  const mySerials = useMemo(() => new Set((mine?.units ?? []).map((u) => u.toUpperCase())), [mine]);

  // Add a unit to my card without losing anything already typed into the form.
  const join = async (serial: string) => {
    const nextUnits = [...new Set([...units.split(/[,\n]/).map((u) => u.trim()).filter(Boolean), serial])];
    const nextFocus = focus.trim() || `Working on ${serial}`;
    const nextStatus: Status = status === "out" ? "on_track" : status;
    setMessage(null);
    try {
      await post({ day, focus: nextFocus, units: nextUnits, status: nextStatus, correlationId: requestId });
      setRequestId(crypto.randomUUID());
      setFocus(nextFocus);
      setUnits(nextUnits.join(", "));
      setStatus(nextStatus);
      setMessage({ ok: true, text: `${serial} added to your card.` });
    } catch (e) {
      const text = e instanceof ConvexError && typeof e.data?.message === "string" ? e.data.message : "Couldn't add the unit. Check your connection and try again.";
      setMessage({ ok: false, text });
    }
  };

  const pretty = new Date(`${day}T12:00:00`).toLocaleDateString(undefined, { weekday: "long", month: "long", day: "numeric" });
  const field = "w-full rounded-xl bg-slate-900/70 border border-white/10 px-4 py-3 text-base text-white placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-indigo-400";

  return (
    <div className="mx-auto max-w-6xl p-4 sm:p-6 space-y-6">
      <header>
        <h1 className="text-3xl font-semibold tracking-tight text-white">The Whiteboard</h1>
        <p className="text-slate-400">{pretty} · what everyone is working on today</p>
      </header>

      <WhiteboardInProcess onIt={onIt} canWrite mySerials={mySerials} onJoin={join} />

      <section aria-labelledby="my-update" className="rounded-2xl border border-white/10 bg-slate-800/60 p-5 space-y-4">
        <h2 id="my-update" className="text-lg font-semibold text-white">{mine ? "Update my card" : "Post my update for today"}</h2>
        <label className="block space-y-1.5">
          <span className="text-sm text-slate-300">What I'm working on today</span>
          <textarea className={`${field} min-h-28`} value={focus} maxLength={1000} onChange={(e) => setFocus(e.target.value)} placeholder="e.g. Final line on two 5600s, then release testing" disabled={busy} />
        </label>
        <label className="block space-y-1.5">
          <span className="text-sm text-slate-300">Units / serial numbers <span className="text-slate-500">(optional, comma-separated)</span></span>
          <input className={field} value={units} onChange={(e) => setUnits(e.target.value)} placeholder="e.g. 56001234, 76004321" disabled={busy} autoCapitalize="characters" />
        </label>
        <fieldset>
          <legend className="text-sm text-slate-300 mb-2">Status</legend>
          <div className="flex flex-wrap gap-2">
            {STATUSES.map((s) => (
              <button key={s.value} type="button" aria-pressed={status === s.value} disabled={busy} onClick={() => setStatus(s.value)}
                className={`rounded-full border px-4 py-2 text-sm font-medium transition ${status === s.value ? s.tone : "border-white/10 text-slate-400 hover:text-white"}`}>
                {s.label}
              </button>
            ))}
          </div>
        </fieldset>
        <div className="flex items-center gap-4">
          <button type="button" onClick={() => void save()} disabled={busy || entries === undefined}
            className="rounded-xl bg-indigo-600 px-6 py-3 font-semibold text-white hover:bg-indigo-500 disabled:opacity-50">
            {busy ? "Saving…" : mine ? "Save changes" : "Post to Whiteboard"}
          </button>
          {message && <p role="status" className={message.ok ? "text-emerald-300" : "text-rose-300"}>{message.text}</p>}
        </div>
      </section>

      <section aria-labelledby="board">
        <h2 id="board" className="text-lg font-semibold text-white mb-3">Where everyone is today</h2>
        {entries === undefined ? (
          <p className="text-slate-400" role="status">Loading today's board…</p>
        ) : entries.length === 0 ? (
          <p className="rounded-2xl border border-dashed border-white/15 p-8 text-center text-slate-400">No updates yet today. Be the first.</p>
        ) : (
          <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {entries.map((e) => (
              <li key={e._id} className={`rounded-2xl border bg-slate-800/60 p-4 space-y-3 ${e.mine ? "border-indigo-400/50" : "border-white/10"}`}>
                <div className="flex items-center gap-3">
                  <span className="grid h-10 w-10 place-items-center rounded-full bg-indigo-500/25 text-sm font-bold text-indigo-100">{e.initials}</span>
                  <div className="min-w-0 flex-1">
                    <p className="truncate font-semibold text-white">{e.name}{e.mine && <span className="text-slate-400 font-normal"> (you)</span>}</p>
                    <p className="text-xs text-slate-500">Updated <time dateTime={new Date(e.updatedAt).toISOString()}>{new Date(e.updatedAt).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" })}</time></p>
                  </div>
                  <span className={`rounded-full border px-2.5 py-1 text-xs font-medium ${toneOf(e.status as Status)}`}>{labelOf(e.status as Status)}</span>
                </div>
                {e.focus && <p className="whitespace-pre-wrap text-slate-200">{e.focus}</p>}
                {e.units.length > 0 && (
                  <ul className="flex flex-wrap gap-1.5" aria-label="Units">
                    {e.units.map((u) => <li key={u} className="rounded-md bg-slate-900/70 px-2 py-0.5 font-mono text-xs text-slate-300">{u}</li>)}
                  </ul>
                )}
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
