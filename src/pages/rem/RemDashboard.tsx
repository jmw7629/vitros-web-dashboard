import { useRemInspection, RemInfoCard } from "../../components/vitros/RemDataDialog";
import { useMemo } from "react";
import { useConfig } from "../../hooks/useConfig";
import { Boxes, CircleCheck, ClipboardList, Hammer, Wrench } from "lucide-react";
import { RemPageHeader, RemQuietList } from "../../components/vitros/RemPage";
import { WebCard, DashCard, ProgressBar, theme } from "../../components/vitros/SharedComponents";
import { useRemCoreData } from "../../hooks/useRemCoreData";
import type { RemProgressChartConfig } from "../../lib/configRegistry";

export function RemDashboard() {
  const data = useRemCoreData();
  const { get } = useConfig();
  const remProgressConfig = get<RemProgressChartConfig>("charts.remProgress");
  const total = data.analyzers.length;
  const completed = data.analyzers.filter(a => a.isComplete).length;
  const active = total - completed;

  const byType = useMemo(() => {
    const counts: Record<string, { total: number; completed: number }> = {};
    for (const analyzer of data.analyzers) {
      if (!counts[analyzer.analyzerType]) counts[analyzer.analyzerType] = { total: 0, completed: 0 };
      counts[analyzer.analyzerType].total += 1;
      if (analyzer.isComplete) counts[analyzer.analyzerType].completed += 1;
    }
    return Object.entries(counts).sort((a, b) => b[1].total - a[1].total);
  }, [data.analyzers]);

  const byStage = useMemo(() => {
    const counts: Record<string, number> = {};
    data.analyzers.filter((analyzer) => !analyzer.isComplete).forEach((analyzer) => {
      const stage = analyzer.currentStage || "Unassigned";
      counts[stage] = (counts[stage] || 0) + 1;
    });
    return Object.entries(counts).sort((a, b) => b[1] - a[1]);
  }, [data.analyzers]);

  const lvccTotal = data.lvccItems.length;
  const lvccActive = data.lvccItems.filter((item) => !item.isComplete).length;
  const unavailable = !!data.error;

  const progressColor = remProgressConfig.color || "#6366f1";
  const showProgress = remProgressConfig.visible !== false;

  const { inspect, dialog } = useRemInspection();

  return (
    <div className="space-y-4">
      <RemPageHeader title="REM Dashboard" units={[...data.analyzers, ...data.lvccItems]} />
      {data.isLoading && <p role="status" className="rw-sub text-sm">Loading REM records…</p>}

      {unavailable && (
        <WebCard className="p-4">
          <div className="text-sm font-bold" style={{ color: theme.statusOut }}>REM dashboard unavailable</div>
          <div className="mt-1 text-xs" style={{ color: theme.textSecondary }}>Current REM records could not be read. Retry to load the latest source.</div>
          <button type="button" onClick={() => void data.refresh()} className="mt-3 px-3 py-1.5 rounded-lg text-xs font-bold" style={{ color: theme.textPrimary, border: `1px solid ${theme.cardBorder}` }}>Retry</button>
        </WebCard>
      )}

      <div className="grid grid-cols-3 gap-3">
        <DashCard onClick={() => inspect("Total", data.analyzers)} label="Total" value={total} icon={<Boxes />} color={progressColor} />
        <DashCard onClick={() => inspect("Completed", data.analyzers.filter(a => a.isComplete))} label="Completed" value={completed} icon={<CircleCheck />} color={theme.statusOk} />
        <DashCard onClick={() => inspect("In progress", data.analyzers.filter(a => !a.isComplete))} label="In progress" value={active} icon={<Wrench />} color="#f59e0b" />
      </div>

      <div className="grid lg:grid-cols-2 gap-x-10 gap-y-4">
      {showProgress && (
        <RemInfoCard title="Analyzer types" data={data.analyzers} className="p-4">
          <h3 className="text-sm font-bold mb-3" style={{ color: theme.textPrimary }}>By Analyzer Type</h3>
          {byType.length === 0 ? (
            <div className="text-sm py-4 text-center" style={{ color: theme.textMuted }}>No REM analyzers available</div>
          ) : byType.map(([type, counts]) => (
            <button type="button" onClick={() => inspect(type, data.analyzers.filter(a => a.analyzerType === type))} key={type} className="mb-3 w-full text-left">
              <div className="flex items-center justify-between mb-1">
                <span className="text-sm" style={{ color: theme.textPrimary }}>{type}</span>
                <span className="text-xs" style={{ color: theme.textMuted }}>{counts.completed}/{counts.total} complete</span>
              </div>
              <ProgressBar value={counts.completed} maxValue={counts.total} color={progressColor} />
            </button>
          ))}
        </RemInfoCard>
      )}

      <RemInfoCard title="WIP by stage" data={data.analyzers.filter(a => !a.isComplete)} className="p-4">
        <h3 className="text-sm font-bold mb-3" style={{ color: theme.textPrimary }}>WIP by Stage</h3>
        {byStage.length === 0 ? (
          <div className="text-sm py-4 text-center" style={{ color: theme.textMuted }}>No active REM work in progress</div>
        ) : byStage.map(([stage, count]) => (
          <button type="button" onClick={() => inspect(stage, data.analyzers.filter(a => !a.isComplete && a.currentStage === stage))} key={stage} className="w-full text-left flex items-center justify-between py-1.5 border-b last:border-0" style={{ borderColor: theme.cardBorder }}>
            <div className="flex items-center gap-2">
              <span className="w-2 h-2 rounded-full" style={{ backgroundColor: progressColor }} />
              <span className="text-sm" style={{ color: theme.textPrimary }}>{stage}</span>
            </div>
            <span className="text-sm font-bold" style={{ color: progressColor }}>{count}</span>
          </button>
        ))}
      </RemInfoCard>
      </div>

      <div className="grid grid-cols-2 gap-3">
        <DashCard onClick={() => inspect("LVCC total", data.lvccItems)} label="LVCC total" value={lvccTotal} icon={<ClipboardList />} color="#8b5cf6" />
        <DashCard onClick={() => inspect("LVCC active", data.lvccItems.filter(a => !a.isComplete))} label="LVCC active" value={lvccActive} icon={<Hammer />} color="#f59e0b" />
      </div>
      <RemQuietList units={[...data.analyzers, ...data.lvccItems]} onOpen={unit => inspect(unit.serialNumber, [unit])} />
      {dialog}
    </div>
  );
}