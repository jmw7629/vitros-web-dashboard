import { useMutation, useQuery } from "convex/react";
import { ConvexError } from "convex/values";
import { useEffect, useMemo, useState } from "react";
import { api } from "../../../convex/_generated/api";
import { type OnIt, WhiteboardInProcess } from "../../components/vitros/WhiteboardInProcess";
import { useRemCoreData } from "../../hooks/useRemCoreData";
import type { BoardUnit } from "../../lib/remBoard";
import { type Zone, ZONES, unitsInZone, zoneByKey } from "../../lib/whiteboardZones";

type Status = "on_track" | "blocked";
const LAST_ZONE = "vitros-whiteboard-zone";

/** Local calendar day, so the board turns over at the user's midnight. */
function localDay(d = new Date()) {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

const asStatus = (s: string): Status => (s === "blocked" ? "blocked" : "on_track");

/** One tap moves the thumb across: left is on track, right is blocked. */
function StatusSwitch({ value, onChange, disabled }: { value: Status; onChange: (s: Status) => void; disabled?: boolean }) {
  const blocked = value === "blocked";
  return (
    <button type="button" role="switch" aria-checked={blocked} aria-label="Blocked" disabled={disabled}
      onClick={() => onChange(blocked ? "on_track" : "blocked")}
      className={`relative grid h-12 w-64 grid-cols-2 items-center rounded-full border text-sm font-semibold transition-colors disabled:opacity-50 ${blocked ? "border-rose-400/50 bg-rose-500/15" : "border-emerald-400/50 bg-emerald-500/15"}`}>
      <span aria-hidden className={`absolute top-1 bottom-1 left-1 w-[calc(50%-0.25rem)] rounded-full shadow-lg transition-transform duration-300 ease-out ${blocked ? "translate-x-full bg-rose-500" : "translate-x-0 bg-emerald-500"}`} />
      <span className={`relative z-10 text-center ${blocked ? "text-slate-400" : "text-white"}`}>On track</span>
      <span className={`relative z-10 text-center ${blocked ? "text-white" : "text-slate-400"}`}>Blocked</span>
    </button>
  );
}

export function Whiteboard() {
  const [day, setDay] = useState(localDay);
  useEffect(() => {
    const t = setInterval(() => setDay(localDay()), 60_000);
    return () => clearInterval(t);
  }, []);
  const entries = useQuery(api.whiteboard.today, { day });
  const post = useMutation(api.whiteboard.post);
  const rem = useRemCoreData();
  const duty = useQuery(api.employeeDuties.mine, {});
  const mine = useMemo(() => entries?.find((e) => e.mine), [entries]);

  const [zoneKey, setZoneKey] = useState(() => localStorage.getItem(LAST_ZONE) ?? "");
  const [unit, setUnit] = useState("");
  const [amPost, setAmPost] = useState("");
  const [pmPost, setPmPost] = useState("");
  const [status, setStatus] = useState<Status>("on_track");
  const [loadedRev, setLoadedRev] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);
  const [requestId, setRequestId] = useState(() => crypto.randomUUID());

  // Fill the form from my saved card once per revision, without clobbering typing.
  useEffect(() => {
    const key = mine ? `${mine._id}:${mine.revision}` : `none:${day}:${duty?.mainZone ?? ""}`;
    if (key === loadedRev || entries === undefined || duty === undefined) return;
    setLoadedRev(key);
    if (mine) {
      if (zoneByKey(mine.zone)) setZoneKey(mine.zone);
      setUnit(mine.units[0] ?? "");
      setAmPost(mine.amPost);
      setPmPost(mine.pmPost);
      setStatus(asStatus(mine.status));
    } else {
      // No card yet today: start where this person usually works.
      if (duty?.mainZone && zoneByKey(duty.mainZone)) setZoneKey(duty.mainZone);
      setUnit("");
      setAmPost("");
      setPmPost("");
      setStatus("on_track");
    }
  }, [mine, day, entries, duty, loadedRev]);

  const zone = zoneByKey(zoneKey);
  const zoneUnits = zone ? unitsInZone(zone, rem.analyzers, rem.lvccItems) : [];
  // Keep a saved unit selectable even if it has since moved to another zone.
  const unitOptions = unit && !zoneUnits.some((u) => u.serialNumber.toUpperCase() === unit.toUpperCase())
    ? [unit, ...zoneUnits.map((u) => u.serialNumber)]
    : zoneUnits.map((u) => u.serialNumber);
  const isLvcc = zone?.kind === "lvcc";

  const chooseZone = (key: string) => {
    setZoneKey(key);
    setUnit("");
    if (key) localStorage.setItem(LAST_ZONE, key);
  };

  const save = async (next?: { zone: string; unit: string }) => {
    const z = next?.zone ?? zoneKey;
    const u = next?.unit ?? unit;
    setBusy(true);
    setMessage(null);
    try {
      await post({ day, zone: z, amPost, pmPost, units: u ? [u] : [], status, correlationId: requestId });
      setRequestId(crypto.randomUUID());
      setMessage({ ok: true, text: "Saved to the Whiteboard." });
    } catch (e) {
      const text = e instanceof ConvexError && typeof e.data?.message === "string" ? e.data.message : "Couldn't save. Check your connection and try again.";
      setMessage({ ok: false, text });
    } finally {
      setBusy(false);
    }
  };

  // "Make this my unit today" from the board: switch zone and unit, and save if the card has a post.
  const join = async (picked: BoardUnit, z: Zone) => {
    setZoneKey(z.key);
    localStorage.setItem(LAST_ZONE, z.key);
    setUnit(picked.serialNumber);
    if (amPost.trim() || pmPost.trim()) await save({ zone: z.key, unit: picked.serialNumber });
    else setMessage({ ok: true, text: `${picked.serialNumber} selected. Write your AM post and save.` });
  };

  const onIt = useMemo<OnIt>(() => {
    const map: OnIt = new Map();
    for (const e of entries ?? []) {
      if (e.status === "out") continue;
      for (const u of e.units) map.set(u.toUpperCase(), [...(map.get(u.toUpperCase()) ?? []), e.initials]);
    }
    return map;
  }, [entries]);
  const mySerials = useMemo(() => new Set((mine?.units ?? []).map((u) => u.toUpperCase())), [mine]);

  const pretty = new Date(`${day}T12:00:00`).toLocaleDateString(undefined, { weekday: "long", month: "long", day: "numeric" });
  const field = "w-full rounded-xl bg-slate-900/70 border border-white/10 px-4 py-3 text-base text-white placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-indigo-400 disabled:opacity-50";
  const products = [...new Set(ZONES.map((z) => z.product))];

  return (
    <div className="mx-auto max-w-6xl space-y-8 p-4 sm:p-6">
      <header>
        <h1 className="text-3xl font-semibold tracking-tight text-white">The Whiteboard</h1>
        <p className="text-slate-400">{pretty} · where everyone is working today</p>
      </header>

      <section aria-labelledby="my-card" className="space-y-4 rounded-2xl border border-white/10 bg-slate-800/60 p-5">
        <h2 id="my-card" className="text-lg font-semibold text-white">{mine ? "My card today" : "Start my day"}</h2>
        <div className="grid gap-4 sm:grid-cols-2">
          <label className="block space-y-1.5">
            <span className="text-sm text-slate-300">Where I'm working today</span>
            <select className={field} value={zoneKey} onChange={(e) => chooseZone(e.target.value)} disabled={busy}>
              <option value="">Choose a zone…</option>
              {duty && duty.trainedZones.length > 0 && (
                <optgroup label="My zones">
                  {duty.trainedZones.map((k) => <option key={`mine:${k}`} value={k}>{k}{k === duty.mainZone ? " (main duty)" : ""}</option>)}
                </optgroup>
              )}
              {products.map((p) => (
                <optgroup key={p} label={p}>
                  {ZONES.filter((z) => z.product === p).map((z) => <option key={z.key} value={z.key}>{z.stage}</option>)}
                </optgroup>
              ))}
            </select>
          </label>
          <label className="block space-y-1.5">
            <span className="text-sm text-slate-300">{isLvcc ? "LVCC serial number" : "Analyzer"}</span>
            <select className={field} value={unit} onChange={(e) => setUnit(e.target.value)} disabled={busy || !zone}>
              <option value="">{!zone ? "Choose a zone first" : rem.isLoading && zoneUnits.length === 0 ? "Loading…" : unitOptions.length === 0 ? "Nothing in this zone" : isLvcc ? "Choose a serial number…" : "Choose an analyzer…"}</option>
              {unitOptions.map((sn) => <option key={sn} value={sn}>{sn}</option>)}
            </select>
          </label>
        </div>
        <div className="grid gap-4 sm:grid-cols-2">
          <label className="block space-y-1.5">
            <span className="text-sm text-slate-300">AM post</span>
            <textarea className={`${field} min-h-24`} value={amPost} maxLength={1000} onChange={(e) => setAmPost(e.target.value)} placeholder="Plan for the morning" disabled={busy} />
          </label>
          <label className="block space-y-1.5">
            <span className="text-sm text-slate-300">PM post</span>
            <textarea className={`${field} min-h-24`} value={pmPost} maxLength={1000} onChange={(e) => setPmPost(e.target.value)} placeholder="Where things ended up" disabled={busy} />
          </label>
        </div>
        <div className="flex flex-wrap items-center gap-4">
          <StatusSwitch value={status} onChange={setStatus} disabled={busy} />
          <button type="button" onClick={() => void save()} disabled={busy || entries === undefined || !zone}
            className="rounded-xl bg-indigo-600 px-6 py-3 font-semibold text-white hover:bg-indigo-500 disabled:opacity-50">
            {busy ? "Saving…" : mine ? "Save changes" : "Post to Whiteboard"}
          </button>
          {message && <p role="status" className={message.ok ? "text-emerald-300" : "text-rose-300"}>{message.text}</p>}
        </div>
      </section>

      <WhiteboardInProcess data={rem} onIt={onIt} myZone={zone} myUnit={unit || null} mySerials={mySerials} onJoin={join} />

      <section aria-labelledby="board">
        <h2 id="board" className="mb-3 text-lg font-semibold text-white">Where everyone is today</h2>
        {entries === undefined ? (
          <p className="text-slate-400" role="status">Loading today's board…</p>
        ) : entries.length === 0 ? (
          <p className="rounded-2xl border border-dashed border-white/15 p-8 text-center text-slate-400">No cards yet today. Be the first.</p>
        ) : (
          <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {entries.map((e) => {
              const blocked = e.status === "blocked";
              return (
                <li key={e._id} className={`space-y-3 rounded-2xl border bg-slate-800/60 p-4 ${e.mine ? "border-indigo-400/50" : "border-white/10"}`}>
                  <div className="flex items-center gap-3">
                    <span className="grid h-10 w-10 place-items-center rounded-full bg-indigo-500/25 text-sm font-bold text-indigo-100">{e.initials}</span>
                    <div className="min-w-0 flex-1">
                      <p className="truncate font-semibold text-white">{e.name}{e.mine && <span className="font-normal text-slate-400"> (you)</span>}</p>
                      <p className="truncate text-xs text-slate-400">{e.zone || "No zone chosen"}{e.units.length > 0 && <> · <span className="font-mono">{e.units.join(", ")}</span></>}</p>
                    </div>
                    <span className={`rounded-full border px-2.5 py-1 text-xs font-medium ${blocked ? "border-rose-400/40 bg-rose-500/15 text-rose-200" : "border-emerald-400/40 bg-emerald-500/15 text-emerald-200"}`}>{blocked ? "Blocked" : "On track"}</span>
                  </div>
                  {e.amPost && <p className="whitespace-pre-wrap text-slate-200"><span className="mr-1.5 text-xs font-semibold text-amber-300">AM</span>{e.amPost}</p>}
                  {e.pmPost && <p className="whitespace-pre-wrap text-slate-200"><span className="mr-1.5 text-xs font-semibold text-sky-300">PM</span>{e.pmPost}</p>}
                  <p className="text-xs text-slate-500">Updated <time dateTime={new Date(e.updatedAt).toISOString()}>{new Date(e.updatedAt).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" })}</time></p>
                </li>
              );
            })}
          </ul>
        )}
      </section>
    </div>
  );
}
