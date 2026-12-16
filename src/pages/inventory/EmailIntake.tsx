import { cloneElement, useEffect, useId, useMemo, useState } from "react";
import { useAction, useMutation, useQuery } from "convex/react";
import { Link } from "react-router-dom";
import {
  Archive, ArchiveRestore, CheckCircle2, Download, FileText, Folder, FolderOpen, Inbox, Loader2,
  Plus, RefreshCw, Save, Sparkles, Trash2, TriangleAlert,
} from "lucide-react";
import { api } from "../../../convex/_generated/api";
import type { Id } from "../../../convex/_generated/dataModel";
import { WebCard, theme } from "../../components/vitros/SharedComponents";

type Kind = "isi" | "dhr" | "prod";
type Tab = Kind | "archived";
type DocId = Id<"emailIntakeDocuments">;
type Line = { lineNo: number; partNumber: string; description: string; qty: number; page?: string; confidence?: number };
type Match = { lineNo: number; status: "matched" | "ambiguous" | "not_found"; partNumber: string | null; qtyOnHand: number | string | null };

const KIND_META: Record<Kind, { label: string; inbox: string; effect: string; accent: string }> = {
  isi: { label: "Incoming Stock Intake", inbox: "isi@", effect: "Adds to Stock Summary", accent: "#12a573" },
  dhr: { label: "DHR", inbox: "dhr@", effect: "Deducts from Stock Summary", accent: "#a855f7" },
  prod: { label: "Production workbook", inbox: "prod@", effect: "Updates REM WIP, Kanban and plans", accent: "#0ea5e9" },
};

const STATUS_LABEL: Record<string, string> = {
  received: "New", extracting: "AI reading", ready: "Needs review", failed: "AI read failed",
  submitted: "Submitted", archived: "Archived",
};

const LOW_CONFIDENCE = 0.75;

function errorText(e: unknown): string {
  const msg = e instanceof Error ? e.message : String(e);
  return msg.replace(/^.*Uncaught Error:\s*/s, "").split("\n")[0].slice(0, 200) || "Something went wrong";
}

function fmtDate(ms?: number) {
  return ms ? new Date(ms).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" }) : "—";
}

function csvCell(v: unknown) {
  const s = String(v ?? "");
  return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

export function EmailIntake() {
  const [tab, setTab] = useState<Tab>("isi");
  const [selected, setSelected] = useState<DocId | null>(null);
  const open = useQuery(api.emailIntake.list, { view: "open" });
  const archived = useQuery(api.emailIntake.list, { view: "archived" });

  const rows = tab === "archived" ? archived : open?.filter((d) => d.kind === tab);
  const counts = useMemo(() => ({
    isi: open?.filter((d) => d.kind === "isi" && d.status !== "submitted").length ?? 0,
    dhr: open?.filter((d) => d.kind === "dhr" && d.status !== "submitted").length ?? 0,
    prod: open?.filter((d) => d.kind === "prod" && d.status !== "submitted").length ?? 0,
    archived: archived?.length ?? 0,
  }), [open, archived]);

  useEffect(() => { setSelected(null); }, [tab]);

  return (
    <div className="p-4 sm:p-6 space-y-5 max-w-[1400px] mx-auto">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-xl sm:text-2xl font-bold flex items-center gap-2" style={{ color: theme.textPrimary }}>
            <Inbox className="w-6 h-6" aria-hidden /> Email Intake
          </h1>
          <p className="text-sm mt-1" style={{ color: theme.textSecondary }}>
            Scanned forms emailed to the intake inboxes. AI reads each one into a report you verify and correct before anything touches Stock Summary.
          </p>
        </div>
      </header>

      <div role="tablist" aria-label="Intake queues" className="flex gap-2 flex-wrap">
        {(["isi", "dhr", "prod", "archived"] as Tab[]).map((t) => {
          const active = t === tab;
          const label = t === "archived" ? "Archive" : KIND_META[t].label;
          return (
            <button key={t} role="tab" aria-selected={active} onClick={() => setTab(t)}
              className="px-4 py-2 rounded-xl text-sm font-semibold flex items-center gap-2 transition-colors"
              style={{
                backgroundColor: active ? theme.cardBg : "transparent",
                border: `1px solid ${active ? (t === "archived" ? theme.textSecondary : KIND_META[t].accent) : theme.cardBorder}`,
                color: active ? theme.textPrimary : theme.textSecondary,
              }}>
              {t === "archived" ? <Archive className="w-4 h-4" aria-hidden /> : <FileText className="w-4 h-4" aria-hidden />}
              {label}
              <span className="text-xs px-1.5 py-0.5 rounded-md" style={{ backgroundColor: theme.cardBorder }}>{counts[t]}</span>
            </button>
          );
        })}
      </div>

      <div className="grid gap-5 lg:grid-cols-[minmax(280px,360px)_1fr]">
        <WebCard className="p-2 self-start">
          {rows === undefined ? (
            <div className="p-6 flex justify-center" aria-live="polite"><Loader2 className="w-5 h-5 animate-spin" style={{ color: theme.textMuted }} /></div>
          ) : rows.length === 0 ? (
            <p className="p-6 text-sm text-center" style={{ color: theme.textMuted }}>
              {tab === "archived" ? "No archived folders yet." : `No ${KIND_META[tab].label} emails yet. Forward scans to ${KIND_META[tab].inbox} the intake domain.`}
            </p>
          ) : (
            <ul className="space-y-1">
              {rows.map((d) => {
                const active = d._id === selected;
                const Icon = tab === "archived" ? (active ? FolderOpen : Folder) : FileText;
                return (
                  <li key={d._id}>
                    <button onClick={() => setSelected(d._id)} aria-current={active}
                      className="w-full text-left px-3 py-2.5 rounded-xl flex gap-3 items-start transition-colors"
                      style={{ backgroundColor: active ? theme.cardBorder : "transparent" }}>
                      <Icon className="w-5 h-5 mt-0.5 shrink-0" style={{ color: KIND_META[d.kind].accent }} aria-hidden />
                      <span className="min-w-0 flex-1">
                        <span className="block text-sm font-semibold truncate" style={{ color: theme.textPrimary }}>{d.documentRef}</span>
                        <span className="block text-xs truncate" style={{ color: theme.textMuted }}>
                          {tab === "archived" && `${KIND_META[d.kind].label} · `}{fmtDate(d.receivedAt)} · {d.lineCount} lines
                        </span>
                      </span>
                      <StatusPill status={d.status} />
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </WebCard>

        {selected ? <ReportPanel key={selected} id={selected} /> : (
          <WebCard className="p-10 text-center text-sm" style={{ color: theme.textMuted }}>
            Select a {tab === "archived" ? "folder" : "form"} to open its report.
          </WebCard>
        )}
      </div>
    </div>
  );
}

function StatusPill({ status }: { status: string }) {
  const color = status === "submitted" ? theme.statusOk : status === "failed" ? theme.statusOut
    : status === "ready" ? theme.statusLow : theme.textSecondary;
  return (
    <span className="text-[10px] font-bold uppercase tracking-wide px-2 py-0.5 rounded-md whitespace-nowrap"
      style={{ color, border: `1px solid ${color}` }}>{STATUS_LABEL[status] ?? status}</span>
  );
}

function ReportPanel({ id }: { id: DocId }) {
  const doc = useQuery(api.emailIntake.get, { id });
  const extract = useAction(api.emailIntakeActions.extract);
  const matchLines = useAction(api.emailIntakeActions.matchLines);
  const submit = useAction(api.emailIntakeActions.submitReport);
  const save = useMutation(api.emailIntake.saveReport);
  const archive = useMutation(api.emailIntake.archive);
  const unarchive = useMutation(api.emailIntake.unarchive);

  const [header, setHeader] = useState({ documentRef: "", poNumber: "", instrumentSn: "", woNumber: "" });
  const [lines, setLines] = useState<Line[]>([]);
  const [dirty, setDirty] = useState(false);
  const [busy, setBusy] = useState<null | "extract" | "save" | "submit" | "archive" | "match">(null);
  const [message, setMessage] = useState<{ tone: "ok" | "error"; text: string } | null>(null);
  const [matches, setMatches] = useState<Map<number, Match>>(new Map());
  const [confirming, setConfirming] = useState(false);

  // Load server state into the editor whenever it changes and there are no unsaved edits.
  useEffect(() => {
    if (!doc || dirty) return;
    setHeader({ documentRef: doc.documentRef, poNumber: doc.poNumber ?? "", instrumentSn: doc.instrumentSn ?? "", woNumber: doc.woNumber ?? "" });
    setLines(doc.lines.map(({ lineNo, partNumber, description, qty, page, confidence }) => ({ lineNo, partNumber, description, qty, page, confidence })));
  }, [doc, dirty]);

  const lineKey = doc ? doc.lines.map((l) => `${l.lineNo}:${l.partNumber}`).join("|") : "";
  useEffect(() => {
    if (!doc || !doc.lines.length || doc.status === "extracting") { setMatches(new Map()); return; }
    let cancelled = false;
    setBusy((b) => b ?? "match");
    matchLines({ id }).then((r) => {
      if (!cancelled) setMatches(new Map((r as Match[]).map((m) => [m.lineNo, m])));
    }).catch(() => { if (!cancelled) setMatches(new Map()); })
      .finally(() => { if (!cancelled) setBusy((b) => (b === "match" ? null : b)); });
    return () => { cancelled = true; };
  }, [id, lineKey, doc?.status, matchLines]); // eslint-disable-line react-hooks/exhaustive-deps

  if (doc === undefined) return <WebCard className="p-10 flex justify-center"><Loader2 className="w-5 h-5 animate-spin" style={{ color: theme.textMuted }} /></WebCard>;
  if (doc === null) return <WebCard className="p-10 text-center text-sm" style={{ color: theme.textMuted }}>This report no longer exists.</WebCard>;

  const meta = KIND_META[doc.kind];
  const editable = doc.status === "ready" || doc.status === "failed";
  const isArchived = doc.status === "archived";
  const flagged = lines.filter((l) => {
    const m = matches.get(l.lineNo);
    return !l.partNumber.trim() || !(l.qty > 0) || (l.confidence !== undefined && l.confidence < LOW_CONFIDENCE) || (m && m.status !== "matched");
  }).length;
  const total = lines.reduce((s, l) => s + (Number.isFinite(l.qty) ? l.qty : 0), 0);

  const run = async (kind: NonNullable<typeof busy>, fn: () => Promise<unknown>, ok?: string) => {
    setBusy(kind); setMessage(null);
    try { await fn(); if (ok) setMessage({ tone: "ok", text: ok }); }
    catch (e) { setMessage({ tone: "error", text: errorText(e) }); }
    finally { setBusy(null); }
  };

  const edit = (i: number, patch: Partial<Line>) => {
    setDirty(true);
    setLines((ls) => ls.map((l, j) => (j === i ? { ...l, ...patch, confidence: undefined } : l)));
  };

  const saveEdits = () => run("save", async () => {
    await save({
      id, documentRef: header.documentRef, poNumber: header.poNumber || undefined,
      instrumentSn: header.instrumentSn || undefined, woNumber: header.woNumber || undefined,
      lines: lines.map((l) => ({ ...l, qty: Math.round(Number(l.qty) || 0) })),
    });
    setDirty(false);
  }, "Report saved.");

  const doSubmit = () => run("submit", async () => {
    setConfirming(false);
    const r = await submit({ id });
    setMessage(r.failed
      ? { tone: "error", text: `${r.posted} lines posted, ${r.failed} need attention. Fix the flagged lines and submit again; posted lines will not post twice.` }
      : { tone: "ok", text: `All ${r.posted} lines posted. Stock Summary ${doc.kind === "isi" ? "increased" : "decreased"}.` });
  });

  const downloadCsv = () => {
    const head = doc.kind !== "dhr"
      ? [["Report", meta.label], ["Document", doc.documentRef], ["PO", doc.poNumber ?? ""]]
      : [["Report", meta.label], ["Document", doc.documentRef], ["Instrument SN", doc.instrumentSn ?? ""], ["Work order", doc.woNumber ?? ""]];
    const meta2 = [["From", doc.fromAddress], ["Received", fmtDate(doc.receivedAt)], ["Submitted", fmtDate(doc.submittedAt)], ["Original file", doc.filename], []];
    const table = [["Line", "Part number", "Description", "Qty", "Page", "Posted", "Edited by reviewer"],
      ...doc.lines.map((l) => [l.lineNo, l.partNumber, l.description, l.qty, l.page ?? "", l.postedAt ? fmtDate(l.postedAt) : "", l.edited ? "yes" : ""])];
    const history = [[], ["History"], ...doc.history.map((h) => [fmtDate(h.at), h.action, h.detail ?? ""])];
    const csv = [...head, ...meta2, ...table, ...history].map((r) => r.map(csvCell).join(",")).join("\n");
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([csv], { type: "text/csv" }));
    a.download = `${doc.kind.toUpperCase()}-${doc.documentRef.replace(/[^\w.-]+/g, "_")}-report.csv`;
    a.click();
    URL.revokeObjectURL(a.href);
  };

  const input = "w-full bg-transparent rounded-lg px-2 py-1.5 text-sm outline-none focus:ring-2 disabled:opacity-70";
  const inputStyle = { border: `1px solid ${theme.cardBorder}`, color: theme.textPrimary };

  return (
    <WebCard className="p-4 sm:p-5 space-y-5 min-w-0">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="text-xs font-bold uppercase tracking-wider" style={{ color: meta.accent }}>{meta.label} · {meta.effect}</div>
          <h2 className="text-lg font-bold truncate" style={{ color: theme.textPrimary }}>{doc.documentRef}</h2>
          <p className="text-xs" style={{ color: theme.textMuted }}>From {doc.fromAddress || "unknown"} · {fmtDate(doc.receivedAt)}{doc.aiModel ? ` · read by ${doc.aiModel}` : ""}</p>
        </div>
        <StatusPill status={doc.status} />
      </div>

      {isArchived && (
        <div className="rounded-xl p-3 flex flex-wrap gap-2 items-center" style={{ border: `1px dashed ${theme.cardBorder}` }}>
          <FolderOpen className="w-5 h-5" style={{ color: meta.accent }} aria-hidden />
          <span className="text-sm font-semibold mr-auto" style={{ color: theme.textPrimary }}>Folder: original scan + report</span>
          {doc.fileUrl && <a href={doc.fileUrl} target="_blank" rel="noreferrer" className="btn-3d px-3 py-1.5 rounded-lg text-xs font-bold flex items-center gap-1.5" style={{ border: `1px solid ${theme.cardBorder}`, color: theme.textPrimary }}><FileText className="w-4 h-4" aria-hidden />{doc.filename}</a>}
          <button onClick={downloadCsv} className="btn-3d px-3 py-1.5 rounded-lg text-xs font-bold flex items-center gap-1.5" style={{ border: `1px solid ${theme.cardBorder}`, color: theme.textPrimary }}><Download className="w-4 h-4" aria-hidden />Report (CSV)</button>
        </div>
      )}

      <div className="flex flex-wrap gap-2">
        {doc.fileUrl && !isArchived && (
          <a href={doc.fileUrl} target="_blank" rel="noreferrer" className="btn-3d px-3 py-2 rounded-xl text-xs font-bold flex items-center gap-1.5" style={{ border: `1px solid ${theme.cardBorder}`, color: theme.textPrimary }}>
            <FileText className="w-4 h-4" aria-hidden /> View original
          </a>
        )}
        {doc.kind === "prod" && !isArchived && (
          <Link to={`/rem/import?intake=${id}`} className="btn-3d px-3 py-2 rounded-xl text-xs font-bold flex items-center gap-1.5 text-white" style={{ backgroundColor: meta.accent }}>
            <Sparkles className="w-4 h-4" aria-hidden /> {doc.status === "submitted" ? "Re-open in REM importer" : "Review & apply to REM"}
          </Link>
        )}
        {doc.kind !== "prod" && (doc.status === "received" || doc.status === "failed" || doc.status === "ready") && (
          <button disabled={!!busy && busy !== "match"} onClick={() => run("extract", async () => { setDirty(false); await extract({ id }); })}
            className="btn-3d px-3 py-2 rounded-xl text-xs font-bold flex items-center gap-1.5 text-white disabled:opacity-50" style={{ backgroundColor: "#4f46e5" }}>
            {busy === "extract" ? <Loader2 className="w-4 h-4 animate-spin" /> : doc.status === "received" ? <Sparkles className="w-4 h-4" /> : <RefreshCw className="w-4 h-4" />}
            {doc.status === "received" ? "Read with AI" : "Re-read with AI"}
          </button>
        )}
        {!isArchived && doc.status !== "extracting" && (
          <button disabled={!!busy && busy !== "match"} onClick={() => run("archive", () => archive({ id }), "Filed in the archive with its original scan.")}
            className="btn-3d px-3 py-2 rounded-xl text-xs font-bold flex items-center gap-1.5 disabled:opacity-50 ml-auto" style={{ border: `1px solid ${theme.cardBorder}`, color: theme.textPrimary }}>
            <Archive className="w-4 h-4" aria-hidden /> Archive
          </button>
        )}
        {isArchived && (
          <button disabled={!!busy && busy !== "match"} onClick={() => run("archive", () => unarchive({ id }), "Restored to the queue.")}
            className="btn-3d px-3 py-2 rounded-xl text-xs font-bold flex items-center gap-1.5 disabled:opacity-50 ml-auto" style={{ border: `1px solid ${theme.cardBorder}`, color: theme.textPrimary }}>
            <ArchiveRestore className="w-4 h-4" aria-hidden /> Restore
          </button>
        )}
      </div>

      {doc.status === "extracting" && <p className="text-sm flex items-center gap-2" style={{ color: theme.textSecondary }} aria-live="polite"><Loader2 className="w-4 h-4 animate-spin" />AI is reading the form…</p>}
      {doc.status === "failed" && doc.error && <p className="text-sm" style={{ color: theme.statusOut }} role="alert">AI read failed: {doc.error}. Re-read, or enter the lines by hand.</p>}
      {message && <p className="text-sm" role={message.tone === "error" ? "alert" : "status"} style={{ color: message.tone === "ok" ? theme.statusOk : theme.statusOut }}>{message.text}</p>}

      {doc.kind === "prod" && (
        <p className="text-sm" style={{ color: theme.textSecondary }}>
          {doc.status === "submitted"
            ? `Applied to REM ${fmtDate(doc.submittedAt)}. Units finished in the workbook left the Kanban; units no longer listed were removed from the boards.`
            : "The REM importer previews every section first. Applying adds new units, updates existing ones, marks earlier stages done, moves finished units off the Kanban and removes units no longer in the workbook."}
        </p>
      )}

      {doc.kind !== "prod" && (doc.lines.length > 0 || editable) && (
        <>
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Document / reference"><input className={input} style={inputStyle} disabled={!editable} value={header.documentRef} onChange={(e) => { setDirty(true); setHeader({ ...header, documentRef: e.target.value }); }} /></Field>
            {doc.kind === "isi" ? (
              <Field label="PO number"><input className={input} style={inputStyle} disabled={!editable} value={header.poNumber} onChange={(e) => { setDirty(true); setHeader({ ...header, poNumber: e.target.value }); }} /></Field>
            ) : (
              <>
                <Field label="Instrument serial number (required)"><input className={input} style={inputStyle} disabled={!editable} value={header.instrumentSn} onChange={(e) => { setDirty(true); setHeader({ ...header, instrumentSn: e.target.value }); }} /></Field>
                <Field label="Work order"><input className={input} style={inputStyle} disabled={!editable} value={header.woNumber} onChange={(e) => { setDirty(true); setHeader({ ...header, woNumber: e.target.value }); }} /></Field>
              </>
            )}
          </div>

          <div role="region" aria-label="Report lines" className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="text-left text-xs uppercase tracking-wide" style={{ color: theme.textMuted }}>
                  <th className="py-2 pr-2 w-10">#</th><th className="py-2 pr-2">Part number</th><th className="py-2 pr-2">Description</th>
                  <th className="py-2 pr-2 w-24 text-right">Qty</th><th className="py-2 pr-2">Check</th>{editable && <th className="w-8"><span className="sr-only">Remove</span></th>}
                </tr>
              </thead>
              <tbody>
                {lines.map((l, i) => {
                  const m = matches.get(l.lineNo);
                  const posted = doc.lines.find((x) => x.lineNo === l.lineNo);
                  const low = l.confidence !== undefined && l.confidence < LOW_CONFIDENCE;
                  const issue = !l.partNumber.trim() ? "Part number missing" : !(l.qty > 0) ? "Quantity must be above 0"
                    : posted?.postError ? posted.postError
                    : m?.status === "not_found" ? "Not in Stock Summary" : m?.status === "ambiguous" ? "Matches more than one item"
                    : low ? `Low AI confidence (${Math.round((l.confidence ?? 0) * 100)}%)` : null;
                  return (
                    <tr key={`${l.lineNo}-${i}`} style={{ borderTop: `1px solid ${theme.cardBorder}` }}>
                      <td className="py-1.5 pr-2 text-xs" style={{ color: theme.textMuted }}>{i + 1}</td>
                      <td className="py-1.5 pr-2 min-w-[140px]"><input aria-label={`Line ${i + 1} part number`} className={`${input} font-mono`} style={{ ...inputStyle, borderColor: issue ? theme.statusLow : theme.cardBorder }} disabled={!editable} value={l.partNumber} onChange={(e) => edit(i, { partNumber: e.target.value })} /></td>
                      <td className="py-1.5 pr-2 min-w-[180px]"><input aria-label={`Line ${i + 1} description`} className={input} style={inputStyle} disabled={!editable} value={l.description} onChange={(e) => edit(i, { description: e.target.value })} /></td>
                      <td className="py-1.5 pr-2"><input aria-label={`Line ${i + 1} quantity`} type="number" min={0} step={1} inputMode="numeric" className={`${input} text-right tabular-nums`} style={inputStyle} disabled={!editable} value={Number.isFinite(l.qty) ? l.qty : ""} onChange={(e) => edit(i, { qty: e.target.value === "" ? NaN : Number(e.target.value) })} /></td>
                      <td className="py-1.5 pr-2 text-xs whitespace-nowrap">
                        {posted?.postedAt ? <span className="flex items-center gap-1" style={{ color: theme.statusOk }}><CheckCircle2 className="w-4 h-4" />Posted</span>
                          : issue ? <span className="flex items-center gap-1" style={{ color: theme.statusLow }}><TriangleAlert className="w-4 h-4" />{issue}</span>
                          : m?.status === "matched" ? <span style={{ color: theme.statusOk }}>On hand {m.qtyOnHand ?? "—"}</span>
                          : <span style={{ color: theme.textMuted }}>{busy === "match" ? "Checking…" : dirty ? "Save to check" : "—"}</span>}
                      </td>
                      {editable && <td><button aria-label={`Remove line ${i + 1}`} onClick={() => { setDirty(true); setLines((ls) => ls.filter((_, j) => j !== i)); }} className="p-1.5 rounded-lg" style={{ color: theme.textMuted }}><Trash2 className="w-4 h-4" /></button></td>}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            {editable && (
              <button onClick={() => { setDirty(true); setLines((ls) => [...ls, { lineNo: Math.max(0, ...ls.map((l) => l.lineNo)) + 1, partNumber: "", description: "", qty: 1 }]); }}
                className="px-3 py-2 rounded-xl text-xs font-bold flex items-center gap-1.5" style={{ border: `1px dashed ${theme.cardBorder}`, color: theme.textSecondary }}>
                <Plus className="w-4 h-4" aria-hidden /> Add line
              </button>
            )}
            <span className="text-xs mr-auto" style={{ color: theme.textSecondary }}>
              {lines.length} lines · total qty {total}{flagged ? ` · ${flagged} flagged` : ""}
            </span>
            {editable && dirty && (
              <button disabled={!!busy && busy !== "match"} onClick={saveEdits} className="btn-3d px-4 py-2 rounded-xl text-xs font-bold flex items-center gap-1.5 disabled:opacity-50" style={{ border: `1px solid ${theme.cardBorder}`, color: theme.textPrimary }}>
                {busy === "save" ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />} Save edits
              </button>
            )}
            {doc.status === "ready" && !dirty && lines.length > 0 && (
              confirming ? (
                <span className="flex items-center gap-2">
                  <span className="text-xs" style={{ color: theme.textPrimary }}>{doc.kind === "isi" ? "Add" : "Deduct"} {total} units across {lines.length} lines?</span>
                  <button onClick={doSubmit} className="btn-3d px-4 py-2 rounded-xl text-xs font-bold text-white" style={{ backgroundColor: meta.accent }}>Confirm</button>
                  <button onClick={() => setConfirming(false)} className="px-3 py-2 rounded-xl text-xs font-bold" style={{ color: theme.textSecondary }}>Cancel</button>
                </span>
              ) : (
                <button disabled={!!busy && busy !== "match"} onClick={() => setConfirming(true)} className="btn-3d px-4 py-2 rounded-xl text-xs font-bold flex items-center gap-1.5 text-white disabled:opacity-50" style={{ backgroundColor: meta.accent }}>
                  {busy === "submit" ? <Loader2 className="w-4 h-4 animate-spin" /> : <CheckCircle2 className="w-4 h-4" />} Verify &amp; submit
                </button>
              )
            )}
          </div>
        </>
      )}

      <details className="text-xs" style={{ color: theme.textSecondary }}>
        <summary className="cursor-pointer font-semibold">History ({doc.history.length})</summary>
        <ol className="mt-2 space-y-1">
          {doc.history.map((h, i) => <li key={i}>{fmtDate(h.at)} — {h.action.replace(/_/g, " ")}{h.detail ? ` (${h.detail})` : ""}</li>)}
        </ol>
      </details>
    </WebCard>
  );
}

function Field({ label, children }: { label: string; children: React.ReactElement<{ id?: string }> }) {
  const id = useId();
  return (
    <div className="space-y-1">
      <label htmlFor={id} className="block text-xs font-semibold" style={{ color: theme.textSecondary }}>{label}</label>
      {cloneElement(children, { id })}
    </div>
  );
}
