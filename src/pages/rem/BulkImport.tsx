import { useAction, useMutation, useQuery } from "convex/react";
import { CheckCircle2, FileSpreadsheet, RefreshCw, Upload, XCircle } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { useSearchParams } from "react-router-dom";
import type { Id } from "../../../convex/_generated/dataModel";
import * as XLSX from "xlsx";
import { api } from "../../../convex/_generated/api";
import { IntegratedBomImport } from "../../components/vitros/IntegratedBomImport";
import { WebCard, theme } from "../../components/vitros/SharedComponents";
import { useRemCoreData } from "../../hooks/useRemCoreData";
import { useRemPlanningData } from "../../hooks/useRemPlanningData";
import { useRole } from "../../hooks/useRole";
import { isIntegratedBom } from "../../lib/bomMasterImport";
import { parseRemOperationalWorkbook } from "../../lib/remOperationalWorkbook";
import { uploadRemOperationalRecords } from "../../lib/remOperationalUpload";
import {
  parseAuthoritativeRemWorkbook,
  type AuthoritativeRemImportPreview,
} from "../../lib/remWorkbookAuthoritative";

type SectionResult = {
  rows?: number;
  inserted?: number;
  updated?: number;
};

type ImportResult = {
  already_applied?: boolean;
  analyzers?: SectionResult;
  tracker?: SectionResult;
  build_plan?: SectionResult;
  staff?: SectionResult;
  weekly_notes?: SectionResult;
  targets?: SectionResult;
  operational?: SectionResult;
};

type CompleteRemPreview = AuthoritativeRemImportPreview & {
  operational: ReturnType<typeof parseRemOperationalWorkbook>;
};

async function sha256Hex(buffer: ArrayBuffer) {
  const digest = await crypto.subtle.digest("SHA-256", buffer);
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, "0")).join("");
}

function sectionSummary(result: ImportResult) {
  const sections: Array<[string, SectionResult | undefined]> = [
    ["analyzers", result.analyzers],
    ["tracker", result.tracker],
    ["build plan", result.build_plan],
    ["staff", result.staff],
    ["notes", result.weekly_notes],
    ["targets", result.targets],
    ["operational records", result.operational],
  ];
  return sections
    .map(([label, section]) => `${section?.rows ?? 0} ${label}`)
    .join(" · ");
}

export function BulkImport() {
  const core = useRemCoreData();
  const planning = useRemPlanningData();
  const { role } = useRole();
  const inputRef = useRef<HTMLInputElement>(null);
  // The Integrated BOM is also accepted here and handed to the stocking-plan and kit importers.
  const [bomFile, setBomFile] = useState<File | null>(null);
  const applyWorkbookImport = useAction(api.remWorkbookActions.applyAuthoritativeWorkbookImport);
  const beginOperationalImport = useAction(api.remOperationalImportActions.beginOperationalImport);
  const stageOperationalImport = useAction(api.remOperationalImportActions.stageOperationalImport);
  const [preview, setPreview] = useState<CompleteRemPreview | null>(null);
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState<string | null>(null);
  const [message, setMessage] = useState<{ type: "ok" | "error"; text: string } | null>(null);
  // A production workbook that arrived by email (prod@) opens here for the same preview and apply.
  const [searchParams] = useSearchParams();
  const intakeId = searchParams.get("intake") as Id<"emailIntakeDocuments"> | null;
  const intakeDoc = useQuery(api.emailIntake.get, intakeId ? { id: intakeId } : "skip");
  const markProductionApplied = useMutation(api.emailIntake.markProductionApplied);
  const loadedIntake = useRef<string | null>(null);

  const handleFile = async (file: File) => {
    setBusy(true);
    setMessage(null);
    setPreview(null);
    setBomFile(null);
    setProgress("Reading and validating workbook…");
    try {
      const lower = file.name.toLowerCase();
      if (!lower.endsWith(".xlsx") && !lower.endsWith(".xls")) {
        throw new Error("REM import requires an Excel workbook (.xlsx or .xls)");
      }
      if (file.size > 25 * 1024 * 1024) throw new Error("Workbook is larger than the 25 MB safety limit");

      const buffer = await file.arrayBuffer();
      const fileHash = await sha256Hex(buffer);
      const workbook = XLSX.read(buffer, { type: "array", cellDates: true });
      if (isIntegratedBom(workbook.SheetNames)) {
        if (role !== "superuser") throw new Error("This is the Integrated BOM. Only a Superuser can import it.");
        setBomFile(file);
        return;
      }
      const parsed = parseAuthoritativeRemWorkbook(file.name, fileHash, workbook);
      const operational = parseRemOperationalWorkbook(workbook, parsed.planYear);
      const importedSheets = [...new Set([...parsed.importedSheets, ...operational.importedSheets])];
      setPreview({
        ...parsed,
        operational,
        importedSheets,
        recognizedSheets: importedSheets,
        unimportedSheets: workbook.SheetNames.filter((name) => !importedSheets.includes(name)),
      });
      setMessage({
        type: "ok",
        text: `Recognized ${parsed.planYear} REM workbook from its internal schema. Review all authoritative sections before applying.`,
      });
    } catch (error) {
      setMessage({ type: "error", text: error instanceof Error ? error.message : "Could not parse REM workbook" });
    } finally {
      setBusy(false);
      setProgress(null);
      if (inputRef.current) inputRef.current.value = "";
    }
  };

  useEffect(() => {
    if (!intakeDoc || intakeDoc.kind !== "prod" || !intakeDoc.fileUrl || loadedIntake.current === intakeDoc._id) return;
    loadedIntake.current = intakeDoc._id;
    void (async () => {
      try {
        const res = await fetch(intakeDoc.fileUrl as string);
        if (!res.ok) throw new Error(`Could not download the emailed workbook (${res.status})`);
        await handleFile(new File([await res.blob()], intakeDoc.filename, { type: intakeDoc.contentType }));
      } catch (error) {
        setMessage({ type: "error", text: error instanceof Error ? error.message : "Could not open the emailed workbook" });
      }
    })();
  }, [intakeDoc]); // eslint-disable-line react-hooks/exhaustive-deps

  const applyPreview = async () => {
    if (!preview) return;
    setBusy(true);
    setMessage(null);
    try {
      const operationalImportId = preview.operational.records.length > 0
        ? await uploadRemOperationalRecords(
          { fileHash: preview.fileHash, planYear: preview.planYear, records: preview.operational.records },
          beginOperationalImport,
          stageOperationalImport,
          (received, total) => setProgress(`Preparing workbook: ${received.toLocaleString()} of ${total.toLocaleString()} operational records uploaded`),
        )
        : undefined;
      setProgress("Applying the complete workbook and confirming its receipt…");
      const result = await applyWorkbookImport({
        fileName: preview.fileName,
        fileHash: preview.fileHash,
        planYear: preview.planYear,
        sourceSheet: preview.sourceSheet,
        sourceWeek: preview.sourceWeek,
        analyzers: preview.analyzers,
        trackerWeekly: preview.trackerWeekly,
        buildPlan: preview.buildPlan,
        staff: preview.staff,
        weeklyNotes: preview.weeklyNotes,
        targets: preview.targets,
        operationalImportId,
      }) as ImportResult;

      if (operationalImportId && result.operational?.rows !== preview.operational.records.length) {
        throw new Error("The complete import receipt could not be verified. Keep this preview and retry to recover the same workbook transaction.");
      }

      await Promise.all([core.refresh(), planning.refresh()]);
      if (intakeId && intakeDoc?.kind === "prod") {
        await markProductionApplied({ id: intakeId, fileHash: preview.fileHash, summary: result.already_applied ? "already applied" : sectionSummary(result) });
      }
      setMessage({
        type: "ok",
        text: result.already_applied
          ? "This exact authoritative workbook revision was already applied. No REM rows were changed twice."
          : `Authoritative REM workbook applied atomically: ${sectionSummary(result)}.`,
      });
      setPreview(null);
    } catch (error) {
      setMessage({ type: "error", text: error instanceof Error ? error.message : "REM update failed safely" });
    } finally {
      setBusy(false);
      setProgress(null);
    }
  };

  const previewRows: Array<[string, string | number]> = preview ? [
    ["File", preview.fileName],
    ["Plan year", preview.planYear],
    ["Latest VITROS WIP", preview.sourceSheet],
    ["Analyzer rows", preview.analyzers.length],
    ["Tracker rows", preview.trackerWeekly.length],
    ["Build-plan rows", preview.buildPlan.length],
    ["Staff rows", preview.staff.length],
    ["Weekly notes", preview.weeklyNotes.length],
    ["Annual targets", preview.targets.length],
    ["Field-status records", preview.operational.records.filter((row) => row.dataset === "field_status").length],
    ["LVCC review weeks", preview.operational.records.filter((row) => row.dataset === "lvcc_reviews").length],
    ["Install-part lines", preview.operational.records.filter((row) => row.dataset === "install_parts").length],
    ["Certified-part lines", preview.operational.records.filter((row) => row.dataset === "certified_parts").length],
    ["Summary quarter targets", preview.operational.records.filter((row) => row.dataset === "summary_targets").length],
    ["Skipped non-production WIP rows", preview.skippedRows],
    ["Imported sheets", preview.importedSheets.join(", ")],
    ["Not imported sheets", preview.unimportedSheets.length ? preview.unimportedSheets.join(", ") : "—"],
  ] : [];

  const authoritativeError = core.error || planning.error;

  return (
    <div className="space-y-4">
      <div>
        <h2 className="text-xl font-bold" style={{ color: theme.textPrimary }}>📥 REM Bulk Import</h2>
        <p className="text-sm mt-0.5" style={{ color: theme.textSecondary }}>
          Import the recurring production workbook. Internal workbook structure is authoritative; the filename may change. The Integrated BOM is accepted here too.
        </p>
        {intakeDoc && <p className="text-xs mt-1" style={{ color: theme.textMuted }}>Emailed workbook: {intakeDoc.filename} from {intakeDoc.fromAddress || "unknown sender"}</p>}
      </div>

      <input
        ref={inputRef}
        type="file"
        accept=".xlsx,.xls,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,application/vnd.ms-excel"
        className="hidden"
        onChange={(event) => {
          const file = event.target.files?.[0];
          if (file) void handleFile(file);
        }}
      />

      <WebCard className="p-6 text-center">
        <div className="w-16 h-16 rounded-2xl mx-auto mb-4 flex items-center justify-center" style={{ backgroundColor: "#6366f122" }}>
          {busy ? <RefreshCw className="w-8 h-8 animate-spin" style={{ color: "#6366f1" }} /> : <Upload className="w-8 h-8" style={{ color: "#6366f1" }} />}
        </div>
        <h3 className="text-base font-bold mb-1" style={{ color: theme.textPrimary }}>Upload REM Data</h3>
        <p className="text-sm mb-4" style={{ color: theme.textSecondary }}>
          Preview planning, field status, staff, LVCC reviews and parts history together. Your full workbook is applied as one transaction after upload finishes.
        </p>
        <button
          type="button"
          disabled={busy}
          onClick={() => inputRef.current?.click()}
          className="px-6 py-2.5 rounded-xl text-sm font-bold text-white disabled:opacity-50"
          style={{ backgroundColor: "#6366f1" }}
        >
          {busy ? "Working…" : "Choose File"}
        </button>
      </WebCard>

      {progress && <p role="status" aria-live="polite" className="text-sm" style={{ color: theme.textSecondary }}>{progress}</p>}

      {message && (
        <WebCard className="p-4">
          <div role={message.type === "error" ? "alert" : "status"} className="flex items-start gap-3">
            {message.type === "ok" ? <CheckCircle2 className="w-5 h-5 shrink-0" style={{ color: theme.statusOk }} /> : <XCircle className="w-5 h-5 shrink-0" style={{ color: "#ef4444" }} />}
            <p className="text-sm" style={{ color: message.type === "ok" ? theme.textPrimary : "#fca5a5" }}>{message.text}</p>
          </div>
        </WebCard>
      )}

      {bomFile && <IntegratedBomImport key={`${bomFile.name}:${bomFile.lastModified}`} file={bomFile} />}

      {preview && (
        <WebCard className="p-4">
          <div className="flex items-center gap-2 mb-3">
            <FileSpreadsheet className="w-4 h-4" style={{ color: "#6366f1" }} />
            <h3 className="text-sm font-bold" style={{ color: theme.textPrimary }}>Authoritative Import Preview</h3>
          </div>
          <div className="grid grid-cols-2 gap-x-4 gap-y-2 text-xs mb-4">
            {previewRows.map(([label, value]) => (
              <div key={label} className="contents">
                <span style={{ color: theme.textMuted }}>{label}</span>
                <span className="min-w-0 break-words whitespace-normal" style={{ color: theme.textPrimary }}>{value}</span>
              </div>
            ))}
          </div>
          {preview.warnings.length + preview.operational.warnings.length > 0 && (
            <details className="mb-4 rounded-lg border p-3 text-xs" style={{ borderColor: theme.cardBorder, color: theme.textSecondary }}>
              <summary className="cursor-pointer font-bold" style={{ color: theme.textPrimary }}>Workbook checks ({preview.warnings.length + preview.operational.warnings.length}) — review missing values and source notes</summary>
              <ul className="list-disc space-y-1 pl-4 mt-3 max-h-64 overflow-y-auto">
                {[...preview.warnings, ...preview.operational.warnings].map((warning, index) => <li key={`${index}:${warning}`}>{warning}</li>)}
              </ul>
            </details>
          )}
          <p className="text-[11px] mb-1" style={{ color: theme.textSecondary }}>
            Apply updates the current WIP from this workbook. Analyzers absent from the latest WIP leave current boards; their records and audit history are retained.
          </p>
          <p className="text-[11px] mb-3" style={{ color: theme.textSecondary }}>
            Missing analyzer progress and unsupported dates remain unreported. A recorded later stage completes preceding tasks. QA and SAP progress are not inferred from workbook completion. Summary targets and Tracker plans remain separate measures.
          </p>
          <div className="flex gap-2">
            <button type="button" onClick={() => setPreview(null)} disabled={busy} className="flex-1 px-4 py-2.5 rounded-xl text-sm font-bold border disabled:opacity-50" style={{ borderColor: theme.cardBorder, color: theme.textSecondary }}>
              Cancel
            </button>
            <button type="button" onClick={() => void applyPreview()} disabled={busy} className="flex-1 px-4 py-2.5 rounded-xl text-sm font-bold text-white disabled:opacity-50" style={{ backgroundColor: "#6366f1" }}>
              Apply Authoritative REM Update
            </button>
          </div>
        </WebCard>
      )}

      <WebCard className="p-4">
        <div className="flex items-center justify-between gap-3 mb-3">
          <h3 className="text-sm font-bold" style={{ color: theme.textPrimary }}>Current Authoritative Data</h3>
          {!authoritativeError && !core.isLoading && !planning.isLoading && <span className="text-[10px] font-bold" style={{ color: theme.statusOk }}>LIVE · SUPABASE</span>}
        </div>
        {authoritativeError ? (
          <div className="text-xs" style={{ color: theme.statusOut }}>Authoritative REM counts could not be read. No legacy fallback was substituted.</div>
        ) : [
          ["Current-source analyzers", core.analyzers.length],
          ["LVCC Items", core.lvccItems.length],
          ["Staff", planning.staff.length],
        ].map(([key, value]) => (
          <div key={String(key)} className="flex justify-between py-1.5 border-b last:border-0" style={{ borderColor: theme.cardBorder }}>
            <span className="text-xs" style={{ color: theme.textSecondary }}>{key}</span>
            <span className="text-xs font-bold" style={{ color: theme.textPrimary }}>{value}</span>
          </div>
        ))}
      </WebCard>
    </div>
  );
}
