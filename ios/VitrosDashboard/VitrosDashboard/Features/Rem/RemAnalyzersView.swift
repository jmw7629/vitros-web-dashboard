import SwiftUI
import Charts

struct AnalyzerRow: View {
    @Environment(ThemeStore.self) private var theme
    let analyzer: Analyzer
    private var gradient: BrandGradient { analyzer.kind == .vision ? .violet : .indigoLight }
    var body: some View {
        HStack(spacing: Spacing.md) {
            GradientIcon(symbol: analyzer.kind == .vision ? "eye.fill" : "testtube.2", gradient: analyzer.isComplete ? .emerald : gradient, size: 40)
            VStack(alignment: .leading, spacing: 3) {
                HStack(spacing: 6) {
                    Text(analyzer.serialNumber).font(Fonts.mono).foregroundStyle(theme.palette.textPrimary)
                    TagPill(text: analyzer.analyzerType)
                    if analyzer.isOverSla { TagPill(text: "SLA", color: theme.palette.statusOut) }
                    if !analyzer.pendingNotes.isEmpty { TagPill(text: "\(analyzer.pendingNotes.reduce(0) { $0 + $1.count }) notes", color: theme.palette.statusLow) }
                }
                Text(analyzer.isComplete ? "Complete" : analyzer.currentStage).font(Fonts.caption).foregroundStyle(theme.palette.textMuted)
                ProgressRail(value: (analyzer.overallPct ?? 0) / 100, gradient: analyzer.isComplete ? .emerald : gradient, height: 5)
            }
            VStack(alignment: .trailing, spacing: 2) {
                Text("\(Int(analyzer.overallPct ?? 0))%").font(Fonts.heading.monospacedDigit()).foregroundStyle(theme.palette.textPrimary)
                if let d = analyzer.daysInStage { Text("\(d)d").font(Fonts.caption).foregroundStyle(analyzer.isOverSla ? theme.palette.statusOut : theme.palette.textMuted) }
            }
        }
        .padding(Spacing.md)
        .background(RoundedRectangle(cornerRadius: Spacing.radius, style: .continuous).fill(theme.palette.cardBg))
        .overlay(RoundedRectangle(cornerRadius: Spacing.radius, style: .continuous).strokeBorder(theme.palette.cardBorder))
    }
}

struct RemAnalyzersView: View {
    @Environment(RemStore.self) private var rem
    @Environment(ThemeStore.self) private var theme
    let kind: RemKind
    @State private var query = ""
    @State private var showComplete = false

    private var items: [Analyzer] {
        rem.analyzers.filter { $0.kind == kind && ($0.isComplete == showComplete) && (query.isEmpty || $0.serialNumber.localizedCaseInsensitiveContains(query) || $0.currentStage.localizedCaseInsensitiveContains(query)) }
            .sorted { ($0.daysInStage ?? 0) > ($1.daysInStage ?? 0) }
    }

    var body: some View {
        ScreenScaffold(title: kind == .vision ? "VISION" : "VITROS", refresh: { await rem.load() }) {
            Picker("", selection: $showComplete) { Text("In progress").tag(false); Text("Complete").tag(true) }.pickerStyle(.segmented)
            Text("\(items.count) analyzers").font(Fonts.caption).foregroundStyle(theme.palette.textMuted)
            if rem.phase == .loading { SkeletonRows() }
            else if items.isEmpty { EmptyState(symbol: "testtube.2", title: "No analyzers") }
            LazyVStack(spacing: Spacing.sm) {
                ForEach(items) { a in NavigationLink { AnalyzerDetailView(analyzer: a) } label: { AnalyzerRow(analyzer: a) }.buttonStyle(PressableStyle()) }
            }
        }
        .searchable(text: $query, prompt: "Serial or stage")
    }
}

struct AnalyzerDetailView: View {
    @Environment(ThemeStore.self) private var theme
    let analyzer: Analyzer
    var body: some View {
        let stages = RemStages.stages(for: analyzer.kind)
        ScreenScaffold(title: analyzer.serialNumber) {
            VitrosCard(accent: analyzer.isComplete ? .emerald : (analyzer.kind == .vision ? .violet : .indigoLight)) {
                VStack(alignment: .leading, spacing: Spacing.md) {
                    HStack { Text(analyzer.analyzerType).font(Fonts.heading).foregroundStyle(theme.palette.textPrimary); Spacer(); TagPill(text: analyzer.isComplete ? "COMPLETE" : analyzer.currentStage.uppercased(), color: analyzer.isComplete ? theme.palette.statusOk : theme.palette.accent) }
                    HStack(alignment: .firstTextBaseline, spacing: 6) {
                        Text("\(Int(analyzer.overallPct ?? 0))%").font(Fonts.display.monospacedDigit()).foregroundStyle(theme.palette.textPrimary)
                        Text("overall").font(Fonts.caption).foregroundStyle(theme.palette.textMuted)
                    }
                    ProgressRail(value: (analyzer.overallPct ?? 0) / 100, gradient: .teal)
                }
            }
            VitrosCard {
                VStack(spacing: Spacing.sm) {
                    if let po = analyzer.productionOrder { MetricRow(label: "Production order", value: String(po)) }
                    if let s = analyzer.startDate { MetricRow(label: "Started", value: s.formatted(date: .abbreviated, time: .omitted)) }
                    if let d = analyzer.daysInStage { MetricRow(label: "Days in stage", value: "\(d)" + (analyzer.slaDays.map { " / SLA \($0)" } ?? ""), color: analyzer.isOverSla ? theme.palette.statusOut : nil) }
                    if let e = analyzer.progressEngineerName { MetricRow(label: "Last engineer", value: e) }
                    if let u = analyzer.progressUpdatedAt { MetricRow(label: "Updated", value: u.formatted(date: .abbreviated, time: .shortened)) }
                }
            }
            SectionHeader("Stage progress")
            VitrosCard {
                VStack(spacing: Spacing.md) {
                    ForEach(Array(stages.enumerated()), id: \.element.id) { i, stage in
                        let pct = analyzer.stageProgress[stage.key] ?? 0
                        let isCurrent = stage.label.caseInsensitiveCompare(analyzer.currentStage) == .orderedSame
                        VStack(alignment: .leading, spacing: 4) {
                            HStack {
                                Circle().fill(theme.palette.chartColor(i)).frame(width: 8, height: 8)
                                Text(stage.label).font(isCurrent ? Fonts.label : Fonts.caption).foregroundStyle(isCurrent ? theme.palette.textPrimary : theme.palette.textSecondary)
                                if isCurrent { TagPill(text: "current", color: theme.palette.accent) }
                                Spacer()
                                Text("\(Int(pct))%").font(Fonts.mono).foregroundStyle(theme.palette.textPrimary)
                            }
                            ProgressRail(value: pct / 100, gradient: pct >= 100 ? .emerald : BrandGradient.allCases[i % BrandGradient.allCases.count], height: 6)
                        }
                    }
                }
            }
            if !analyzer.pendingNotes.isEmpty {
                SectionHeader("Pending notes")
                ForEach(analyzer.pendingNotes, id: \.self) { n in VitrosCard(accent: .orange) { MetricRow(label: n.stage, value: "\(n.count) awaiting acknowledgement", color: theme.palette.statusLow) } }
            }
        }
    }
}

struct RemKanbanView: View {
    @Environment(RemStore.self) private var rem
    @Environment(ThemeStore.self) private var theme
    @State private var kind: RemKind = .analyzer

    var body: some View {
        VStack(spacing: 0) {
            Picker("", selection: $kind) { Text("VITROS").tag(RemKind.analyzer); Text("VISION").tag(RemKind.vision) }.pickerStyle(.segmented).padding(Spacing.lg)
            ScrollView(.horizontal, showsIndicators: false) {
                HStack(alignment: .top, spacing: Spacing.md) {
                    ForEach(Array(rem.wipByStage(kind: kind).enumerated()), id: \.offset) { i, column in
                        VStack(alignment: .leading, spacing: Spacing.sm) {
                            HStack {
                                Circle().fill(theme.palette.chartColor(i)).frame(width: 10, height: 10)
                                Text(column.stage.label).font(Fonts.heading).foregroundStyle(theme.palette.textPrimary)
                                Spacer()
                                Text(column.items.count.formatted()).font(Fonts.mono).foregroundStyle(theme.palette.textMuted)
                            }
                            .padding(.horizontal, 4)
                            ScrollView {
                                LazyVStack(spacing: Spacing.sm) {
                                    ForEach(column.items) { a in NavigationLink { AnalyzerDetailView(analyzer: a) } label: { KanbanCard(analyzer: a, color: theme.palette.chartColor(i)) }.buttonStyle(PressableStyle()) }
                                    if column.items.isEmpty { Text("Empty").font(Fonts.caption).foregroundStyle(theme.palette.textMuted).frame(maxWidth: .infinity).padding(.vertical, Spacing.xl) }
                                }
                            }
                        }
                        .frame(width: 260)
                        .padding(Spacing.sm)
                        .background(RoundedRectangle(cornerRadius: Spacing.radius).fill(theme.palette.cardBg.opacity(0.5)))
                    }
                }
                .padding(.horizontal, Spacing.lg)
            }
        }
        .background(theme.palette.pageBg.ignoresSafeArea())
        .navigationTitle("REM Kanban").navigationBarTitleDisplayMode(.inline)
        .refreshable { await rem.load() }
    }
}

struct KanbanCard: View {
    @Environment(ThemeStore.self) private var theme
    let analyzer: Analyzer
    let color: Color
    var body: some View {
        VStack(alignment: .leading, spacing: 6) {
            HStack { Text(analyzer.serialNumber).font(Fonts.mono).foregroundStyle(theme.palette.textPrimary); Spacer(); if analyzer.isOverSla { Image(systemName: "clock.badge.exclamationmark.fill").foregroundStyle(theme.palette.statusOut).font(.caption) } }
            Text(analyzer.analyzerType).font(Fonts.caption).foregroundStyle(theme.palette.textMuted)
            ProgressRail(value: (analyzer.currentPct ?? 0) / 100, gradient: .teal, height: 5)
            HStack { Text("\(Int(analyzer.currentPct ?? 0))% stage").font(Fonts.caption).foregroundStyle(theme.palette.textSecondary); Spacer(); if let d = analyzer.daysInStage { Text("\(d)d").font(Fonts.caption).foregroundStyle(theme.palette.textMuted) } }
        }
        .padding(Spacing.md)
        .background(RoundedRectangle(cornerRadius: Spacing.radiusSmall).fill(theme.palette.cardBg))
        .overlay(alignment: .leading) { RoundedRectangle(cornerRadius: 2).fill(color).frame(width: 3).padding(.vertical, 8).padding(.leading, 4) }
        .overlay(RoundedRectangle(cornerRadius: Spacing.radiusSmall).strokeBorder(theme.palette.cardBorder))
    }
}

struct RemGanttView: View {
    @Environment(RemStore.self) private var rem
    @Environment(ThemeStore.self) private var theme
    var body: some View {
        let items = rem.wip.filter { $0.startDate != nil }.sorted { $0.startDate! < $1.startDate! }.prefix(40)
        ScreenScaffold(title: "REM Gantt", refresh: { await rem.load() }) {
            if items.isEmpty { EmptyState(symbol: "chart.bar.doc.horizontal", title: "No dated WIP") }
            else {
                VitrosCard {
                    Chart(Array(items)) { a in
                        BarMark(xStart: .value("Start", a.startDate!), xEnd: .value("Now", Date()), y: .value("Serial", a.serialNumber))
                            .foregroundStyle(a.isOverSla ? theme.palette.statusOut : theme.palette.chartColor(RemStages.stages(for: a.kind).firstIndex { $0.label.caseInsensitiveCompare(a.currentStage) == .orderedSame } ?? 0))
                            .cornerRadius(4)
                    }
                    .chartYAxis { AxisMarks { AxisValueLabel().font(.caption2) } }
                    .frame(height: CGFloat(items.count) * 24 + 30)
                }
            }
        }
    }
}
