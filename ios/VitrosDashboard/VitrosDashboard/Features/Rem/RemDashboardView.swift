import SwiftUI
import Charts

struct RemDashboardView: View {
    @Environment(RemStore.self) private var rem
    @Environment(AuthSession.self) private var session
    @Environment(ThemeStore.self) private var theme

    var body: some View {
        ScreenScaffold(title: "REM Dashboard", refresh: { await rem.load() }) {
            switch rem.phase {
            case .idle, .loading: SkeletonRows(count: 4)
            case .failed(let m): ErrorState(message: m) { Task { await rem.load() } }
            case .loaded:
                LazyVGrid(columns: [GridItem(.flexible()), GridItem(.flexible())], spacing: Spacing.sm) {
                    KpiCard(title: "WIP", value: rem.wip.count.formatted(), subtitle: "\(rem.wip.filter(\.isOverSla).count) over SLA", symbol: "gearshape.2.fill", gradient: .teal)
                    KpiCard(title: "Complete", value: rem.completed.count.formatted(), subtitle: "all time", symbol: "checkmark.seal.fill", gradient: .emerald)
                    KpiCard(title: "VITROS", value: rem.vitrosAnalyzers.filter { !$0.isComplete }.count.formatted(), subtitle: "in progress", symbol: "testtube.2", gradient: .indigoLight)
                    KpiCard(title: "VISION", value: rem.visionAnalyzers.filter { !$0.isComplete }.count.formatted(), subtitle: "in progress", symbol: "eye.fill", gradient: .violet)
                    KpiCard(title: "LVCC", value: rem.lvccItems.filter { !$0.isComplete }.count.formatted(), subtitle: "\(rem.lvccItems.count) total", symbol: "laptopcomputer", gradient: .cyan)
                    KpiCard(title: "Staff", value: rem.staff.count.formatted(), subtitle: "\(rem.staff.filter { ($0.trainingUntil ?? .distantPast) > Date() }.count) in training", symbol: "person.3.fill", gradient: .pink)
                }

                SectionHeader("WIP by stage", subtitle: "VITROS analyzers")
                VitrosCard {
                    let stages = rem.wipByStage(kind: .analyzer)
                    Chart(Array(stages.enumerated()), id: \.offset) { i, row in
                        BarMark(x: .value("Count", row.items.count), y: .value("Stage", row.stage.label))
                            .foregroundStyle(theme.palette.chartColor(i)).cornerRadius(4)
                            .annotation(position: .trailing) { Text(row.items.count.formatted()).font(.caption2).foregroundStyle(theme.palette.textMuted) }
                    }
                    .chartXAxis(.hidden)
                    .chartYAxis { AxisMarks { AxisValueLabel().font(.caption2) } }
                    .frame(height: 230)
                }

                SectionHeader("Analyzer types")
                VitrosCard {
                    let breakdown = rem.typeBreakdown()
                    HStack(spacing: Spacing.lg) {
                        Chart(Array(breakdown.enumerated()), id: \.offset) { i, row in
                            SectorMark(angle: .value("Count", row.count), innerRadius: .ratio(0.6), angularInset: 2).cornerRadius(4).foregroundStyle(theme.palette.chartColor(i))
                        }.frame(width: 120, height: 120)
                        VStack(alignment: .leading, spacing: 6) {
                            ForEach(Array(breakdown.enumerated()), id: \.offset) { i, row in
                                HStack { Circle().fill(theme.palette.chartColor(i)).frame(width: 9, height: 9); Text(row.type).font(Fonts.caption).foregroundStyle(theme.palette.textSecondary); Spacer(); Text(row.count.formatted()).font(Fonts.mono).foregroundStyle(theme.palette.textPrimary) }
                            }
                        }
                    }
                }

                SectionHeader("Plan vs actual", subtitle: "\(rem.currentYear) tracker")
                PlanVsActualChart(weeks: rem.trackerWeeks.filter { $0.year == rem.currentYear })

                SectionHeader("REM modules")
                LazyVGrid(columns: [GridItem(.flexible()), GridItem(.flexible())], spacing: Spacing.sm) {
                    ForEach(Route.menu(for: .rem, role: session.role)) { route in
                        NavigationLink { RouteDestination(route: route) } label: { MenuTile(route: route) }.buttonStyle(PressableStyle())
                    }
                }
            }
        }
    }
}

struct PlanVsActualChart: View {
    @Environment(ThemeStore.self) private var theme
    let weeks: [TrackerWeek]
    private var byWeek: [(week: Int, plan: Int, actual: Int)] {
        Dictionary(grouping: weeks, by: \.weekNumber).map { k, v in (k, v.reduce(0) { $0 + $1.plan }, v.reduce(0) { $0 + ($1.actual ?? 0) }) }.sorted { $0.week < $1.week }
    }
    var body: some View {
        VitrosCard {
            if byWeek.isEmpty { EmptyState(symbol: "chart.xyaxis.line", title: "No tracker data for this year") }
            else {
                Chart {
                    ForEach(byWeek, id: \.week) { row in
                        LineMark(x: .value("Week", row.week), y: .value("Plan", row.plan)).foregroundStyle(by: .value("Series", "Plan")).interpolationMethod(.monotone)
                        LineMark(x: .value("Week", row.week), y: .value("Actual", row.actual)).foregroundStyle(by: .value("Series", "Actual")).interpolationMethod(.monotone)
                        AreaMark(x: .value("Week", row.week), y: .value("Actual", row.actual)).foregroundStyle(LinearGradient(colors: [theme.palette.chart[0].opacity(0.3), .clear], startPoint: .top, endPoint: .bottom))
                    }
                }
                .chartForegroundStyleScale(["Plan": theme.palette.chart[1], "Actual": theme.palette.chart[0]])
                .frame(height: 200)
            }
        }
    }
}

struct MorningSnapshotView: View {
    @Environment(RemStore.self) private var rem
    @Environment(InventoryStore.self) private var inv
    @Environment(ThemeStore.self) private var theme
    var body: some View {
        ScreenScaffold(title: "Morning Snapshot", refresh: { await rem.load(); await inv.load() }) {
            Text(Date(), format: .dateTime.weekday(.wide).month(.wide).day()).font(Fonts.title).foregroundStyle(theme.palette.textPrimary)
            let k = InventoryRules.kpis(parts: inv.parts, transactions: inv.transactions, kits: inv.kits, sap: inv.sapRecords, scope: .all)
            LazyVGrid(columns: [GridItem(.flexible()), GridItem(.flexible())], spacing: Spacing.sm) {
                KpiCard(title: "Over SLA", value: rem.wip.filter(\.isOverSla).count.formatted(), subtitle: "analyzers", symbol: "clock.badge.exclamationmark.fill", gradient: .red)
                KpiCard(title: "Pending notes", value: rem.analyzers.reduce(0) { $0 + $1.pendingNotes.reduce(0) { $0 + $1.count } }.formatted(), subtitle: "awaiting ack", symbol: "text.bubble.fill", gradient: .orange)
                KpiCard(title: "Stock-outs", value: k.outCount.formatted(), subtitle: "\(k.requiredOut) Required", symbol: "xmark.circle.fill", gradient: .red)
                KpiCard(title: "SAP pending", value: inv.sapRecords.filter { $0.exportStatus == "pending" }.count.formatted(), subtitle: "staged", symbol: "truck.box.fill", gradient: .amber)
            }
            SectionHeader("Needs attention")
            ForEach(rem.wip.filter { $0.isOverSla || !$0.pendingNotes.isEmpty }.prefix(20)) { a in
                NavigationLink { AnalyzerDetailView(analyzer: a) } label: { AnalyzerRow(analyzer: a) }.buttonStyle(PressableStyle())
            }
            if let note = rem.weeklyNotes.first {
                SectionHeader("Latest weekly notes", subtitle: "Week \(note.weekNumber) · \(note.quarter)")
                ForEach(Array(note.notes.enumerated()), id: \.offset) { _, n in
                    VitrosCard { VStack(alignment: .leading, spacing: 4) { TagPill(text: n.product, color: theme.palette.accent); Text(n.content).font(Fonts.body).foregroundStyle(theme.palette.textPrimary) } }
                }
            }
        }
    }
}
