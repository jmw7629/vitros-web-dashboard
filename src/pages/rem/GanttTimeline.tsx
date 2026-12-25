import { progressStages, reportedOverall } from "../../../convex/remProgressContract";
import { useRemInspection, RemInfoCard } from "../../components/vitros/RemDataDialog";
import { useMemo, useState } from "react";
import { isQuiet } from "../../lib/remBoard";
import { RemPageHeader } from "../../components/vitros/RemPage";
import { RemStageSegment } from "../../components/vitros/RemStageTrack";
import { RemAge, remStamp } from "../../components/vitros/RemTimestamp";
import { WebCard, theme } from "../../components/vitros/SharedComponents";
import { useRemCoreData } from "../../hooks/useRemCoreData";

export function GanttTimeline() {
  const [family,setFamily] = useState<"VITROS"|"VISION">("VITROS");
  const kind = family === "VISION" ? "vision" : "analyzer";
  const stagesForFamily = progressStages(kind);
  const STAGES = stagesForFamily.map(s=>s.label);
  const data = useRemCoreData();

  const activeAnalyzers = useMemo(() => {
    return data.analyzers
      .filter((analyzer) => !analyzer.isComplete && (family === "VISION" ? analyzer.analyzerType === "VISION" : analyzer.analyzerType !== "VISION"))
      .sort((a, b) => (a.startDate || "").localeCompare(b.startDate || ""));
  }, [data.analyzers, family]);

  const { inspect, dialog } = useRemInspection();

  return (
    <div className="space-y-4">
      <RemPageHeader title="Gantt Timeline" units={activeAnalyzers} description="Recorded progress of active builds. Outlined stages are unreported; no dates or durations are estimated." />

      <div role="group" aria-label="Product" className="rw-seg w-full sm:w-64 print:hidden" style={{ color: theme.textPrimary }}>{(["VITROS","VISION"] as const).map(p=><button key={p} type="button" aria-pressed={family===p} onClick={()=>setFamily(p)} className="rw-btn">{p}</button>)}</div>

      {data.error && (
        <WebCard className="p-4">
          <div className="text-sm font-bold" style={{ color: theme.statusOut }}>REM timeline unavailable</div>
          <div className="mt-1 text-xs" style={{ color: theme.textSecondary }}>REM records could not be read. Retry to load them.</div>
          <button type="button" onClick={() => void data.refresh()} className="mt-3 px-3 py-1.5 rounded-lg text-xs font-bold" style={{ color: theme.textPrimary, border: `1px solid ${theme.cardBorder}` }}>Retry</button>
        </WebCard>
      )}

      <RemInfoCard title="Timeline" data={activeAnalyzers} className="p-4 overflow-x-auto">
        {data.isLoading ? (
          <div className="py-8 text-center text-sm" style={{ color: theme.textSecondary }}>Loading REM records…</div>
        ) : !data.error && activeAnalyzers.length === 0 ? (
          <div className="py-8 text-center text-sm" style={{ color: theme.textSecondary }}>No active analyzer builds are currently recorded.</div>
        ) : !data.error ? (
          <div className="clear-both" style={{ minWidth: 1040, color: theme.textPrimary }}>
            <div className="grid grid-cols-[8rem_1fr_3.5rem_9rem] gap-x-4 pb-1 text-xs">
              <span className="rw-sub">Unit</span>
              <span className="flex gap-0.5">{STAGES.map(stage => <button type="button" key={stage} onClick={() => inspect(stage, activeAnalyzers.filter(a => a.currentStage === stage))} className="rw-sub flex-1 min-w-0 text-left hover:underline">{stage}</button>)}</span>
              <span className="rw-sub text-right">Overall</span><span className="rw-sub">Last updated</span>
            </div>
            {activeAnalyzers.map((analyzer) => {
              const overall = reportedOverall(kind, analyzer.stageProgress ?? {});
              return (
                <button type="button" onClick={() => inspect(analyzer.serialNumber, [analyzer])} key={analyzer._id} aria-label={`${analyzer.serialNumber}, ${analyzer.currentStage || "Unassigned"}`} className="rw-row rw-rule border-t w-full text-left grid grid-cols-[8rem_1fr_3.5rem_9rem] gap-x-4 items-center py-2 text-sm">
                  <span><span className="block font-semibold">{analyzer.serialNumber}</span><span className="rw-sub block text-xs">{analyzer.analyzerType}</span></span>
                  <span className="flex gap-0.5">{stagesForFamily.map(stage => { const value = analyzer.stageProgress?.[stage.key] ?? null; return <span key={stage.key} className="flex-1 flex" title={`${stage.label}: ${value === null ? "Unreported" : `${Math.round(value)}%`}`}><RemStageSegment value={value} large /></span>; })}</span>
                  <span className="text-right font-semibold tabular-nums">{overall === null ? "—" : `${Math.round(overall)}%`}</span>
                  <span className="text-xs"><RemAge updatedAt={analyzer.progressUpdatedAt} quiet={isQuiet(analyzer)} /><span className="rw-sub block">{analyzer.progressUpdatedAt ? remStamp(analyzer.progressUpdatedAt) : "No updates yet"}</span></span>
                </button>
              );
            })}
          </div>
        ) : null}
      </RemInfoCard>
      {dialog}
    </div>
  );
}