import SwiftUI
import Charts

struct LvccTrackerView: View {
    @Environment(RemStore.self) private var rem
    @Environment(ThemeStore.self) private var theme
    @State private var showComplete = false
    var body: some View {
        let items = rem.lvccItems.filter { $0.isComplete == showComplete }
        ScreenScaffold(title: "LVCC Tracker", refresh: { await rem.load() }) {
            Picker("", selection: $showComplete) { Text("In progress").tag(false); Text("Complete").tag(true) }.pickerStyle(.segmented)
            HStack(spacing: Spacing.sm) {
                KpiCard(title: "Items", value: items.count.formatted(), subtitle: showComplete ? "complete" : "in progress", symbol: "laptopcomputer", gradient: .cyan)
                KpiCard(title: "Batches", value: Set(items.compactMap(\.batchNumber)).count.formatted(), subtitle: "distinct", symbol: "square.stack.3d.up.fill", gradient: .teal)
            }
            if items.isEmpty { EmptyState(symbol: "laptopcomputer.slash", title: "No LVCC items") }
            ForEach(items) { item in
                VitrosCard(accent: item.isComplete ? .emerald : .cyan) {
                    VStack(alignment: .leading, spacing: Spacing.sm) {
                        HStack(spacing: 6) {
                            Text(item.serialNumber).font(Fonts.mono).foregroundStyle(theme.palette.textPrimary)
                            if let t = item.itemType { TagPill(text: t) }
                            if let b = item.batchNumber { TagPill(text: "Batch \(b)", color: theme.palette.accent) }
                            Spacer()
                        }
                        if let stage = item.currentStage { Text(stage).font(Fonts.caption).foregroundStyle(theme.palette.textMuted) }
                        HStack(spacing: 4) {
                            ForEach(Array(RemStages.lvcc.enumerated()), id: \.element.id) { i, stage in
                                let pct = item.stageProgress[stage.key] ?? 0
                                VStack(spacing: 3) {
                                    RoundedRectangle(cornerRadius: 3).fill(pct >= 100 ? theme.palette.statusOk : (pct > 0 ? theme.palette.chartColor(i) : theme.palette.cardBorder)).frame(height: 6)
                                    Text(stage.label).font(.system(size: 9)).foregroundStyle(theme.palette.textMuted).lineLimit(1)
                                }
                            }
                        }
                    }
                }
            }
        }
    }
}

struct ProductionPlanView: View {
    @Environment(RemStore.self) private var rem
    @Environment(ThemeStore.self) private var theme
    private let deliveryKeys: [(String, String)] = [("analyzer3600", "3600"), ("analyzer5600", "5600"), ("analyzer7600", "7600"), ("vision", "VISION"), ("electrometer", "Electrometer"), ("irWash", "IR Wash")]

    var body: some View {
        let weeks = rem.buildPlan.filter { $0.year == rem.currentYear }
        ScreenScaffold(title: "Production Plan", refresh: { await rem.load() }) {
            if weeks.isEmpty { EmptyState(symbol: "calendar", title: "No build plan for \(rem.currentYear)") }
            else {
                VitrosCard {
                    VStack(alignment: .leading, spacing: Spacing.sm) {
                        Text("Weekly delivery plan").font(Fonts.heading).foregroundStyle(theme.palette.textPrimary)
                        Chart {
                            ForEach(weeks) { w in
                                ForEach(deliveryKeys, id: \.0) { key, label in
                                    BarMark(x: .value("Week", w.weekNumber), y: .value("Units", w.delivery[key] ?? 0)).foregroundStyle(by: .value("Product", label))
                                }
                            }
                        }
                        .chartForegroundStyleScale(domain: deliveryKeys.map(\.1), range: Array(theme.palette.chart.prefix(5)) + [theme.palette.iconPurple])
                        .frame(height: 220)
                    }
                }
                VitrosCard {
                    VStack(alignment: .leading, spacing: Spacing.sm) {
                        Text("Capacity vs delivery").font(Fonts.heading).foregroundStyle(theme.palette.textPrimary)
                        Chart(weeks) { w in
                            LineMark(x: .value("Week", w.weekNumber), y: .value("Capacity", w.capacity["capacity"] ?? 0)).foregroundStyle(theme.palette.chart[1]).interpolationMethod(.monotone)
                            LineMark(x: .value("Week", w.weekNumber), y: .value("Delivery", w.delivery["total"] ?? 0)).foregroundStyle(theme.palette.chart[0]).interpolationMethod(.monotone)
                        }
                        .frame(height: 160)
                        HStack(spacing: Spacing.lg) {
                            Label("Capacity", systemImage: "circle.fill").foregroundStyle(theme.palette.chart[1])
                            Label("Delivery", systemImage: "circle.fill").foregroundStyle(theme.palette.chart[0])
                        }.font(Fonts.caption)
                    }
                }
                SectionHeader("Weeks")
                ForEach(weeks.reversed()) { w in
                    VitrosCard {
                        VStack(alignment: .leading, spacing: 6) {
                            HStack { Text("Week \(w.weekNumber) · \(w.quarter)").font(Fonts.label).foregroundStyle(theme.palette.textPrimary); Spacer(); if let d = w.weekStart { Text(d, format: .dateTime.month(.abbreviated).day()).font(Fonts.caption).foregroundStyle(theme.palette.textMuted) } }
                            HStack(spacing: Spacing.md) {
                                MetricRow(label: "Plan", value: (w.delivery["total"] ?? 0).formatted())
                                MetricRow(label: "Capacity", value: (w.capacity["capacity"] ?? 0).formatted())
                                MetricRow(label: "Δ", value: (w.capacity["delta"] ?? 0).formatted(.number.sign(strategy: .always())), color: (w.capacity["delta"] ?? 0) < 0 ? theme.palette.statusOut : theme.palette.statusOk)
                            }
                            HStack(spacing: Spacing.md) {
                                MetricRow(label: "HC", value: (w.capacity["headCount"] ?? 0).formatted())
                                MetricRow(label: "Training", value: (w.capacity["inTraining"] ?? 0).formatted())
                                MetricRow(label: "PTO", value: (w.capacity["ptoDays"] ?? 0).formatted())
                            }
                        }
                    }
                }
            }
        }
    }
}

struct FieldStatusView: View {
    @Environment(RemStore.self) private var rem
    @Environment(ThemeStore.self) private var theme
    var body: some View {
        let targets = rem.targets.filter { $0.year == rem.currentYear }
        ScreenScaffold(title: "Field Status", refresh: { await rem.load() }) {
            Text("Annual targets and attainment for \(rem.currentYear). Completed analyzers released to the field.").font(Fonts.caption).foregroundStyle(theme.palette.textMuted)
            if targets.isEmpty { EmptyState(symbol: "globe.americas", title: "No targets for \(rem.currentYear)") }
            ForEach(Array(targets.enumerated()), id: \.element.id) { i, t in
                VitrosCard {
                    VStack(alignment: .leading, spacing: Spacing.sm) {
                        HStack {
                            VStack(alignment: .leading, spacing: 2) {
                                Text(t.product ?? t.targetType).font(Fonts.heading).foregroundStyle(theme.palette.textPrimary)
                                Text(t.targetType).font(Fonts.caption).foregroundStyle(theme.palette.textMuted)
                            }
                            Spacer()
                            Text("\(Int((t.attainment * 100).rounded()))%").font(Fonts.kpi.monospacedDigit()).foregroundStyle(t.attainment >= 1 ? theme.palette.statusOk : theme.palette.textPrimary)
                        }
                        ProgressRail(value: t.attainment, gradient: BrandGradient.allCases[i % BrandGradient.allCases.count])
                        HStack { Text("Actual \(t.actualValue.formatted())"); Spacer(); Text("Target \(t.targetValue.formatted())") }.font(Fonts.caption).foregroundStyle(theme.palette.textMuted)
                    }
                }
            }
            SectionHeader("Released analyzers", subtitle: "\(rem.completed.count) complete")
            ForEach(rem.completed.prefix(30)) { a in NavigationLink { AnalyzerDetailView(analyzer: a) } label: { AnalyzerRow(analyzer: a) }.buttonStyle(PressableStyle()) }
        }
    }
}

struct StaffTrainingView: View {
    @Environment(RemStore.self) private var rem
    @Environment(ThemeStore.self) private var theme
    var body: some View {
        ScreenScaffold(title: "Staff & Training", refresh: { await rem.load() }) {
            HStack(spacing: Spacing.sm) {
                KpiCard(title: "Staff", value: rem.staff.count.formatted(), subtitle: "FTE \(rem.staff.reduce(0.0) { $0 + ($1.fte ?? 1) }.formatted(.number.precision(.fractionLength(1))))", symbol: "person.3.fill", gradient: .violet)
                KpiCard(title: "In training", value: rem.staff.filter { ($0.trainingUntil ?? .distantPast) > Date() }.count.formatted(), subtitle: "active", symbol: "graduationcap.fill", gradient: .pink)
            }
            if rem.staff.isEmpty { EmptyState(symbol: "person.3", title: "No staff records") }
            ForEach(rem.staff) { s in
                let training = (s.trainingUntil ?? .distantPast) > Date()
                VitrosCard(accent: training ? BrandGradient.pink : nil) {
                    VStack(alignment: .leading, spacing: Spacing.sm) {
                        HStack(spacing: Spacing.md) {
                            Text(String(s.name.split(separator: " ").compactMap(\.first).prefix(2))).font(Fonts.heading).foregroundStyle(.white).frame(width: 40, height: 40).background(Circle().fill((training ? BrandGradient.pink : .violet).linear))
                            VStack(alignment: .leading, spacing: 2) {
                                Text(s.name).font(Fonts.heading).foregroundStyle(theme.palette.textPrimary)
                                Text([s.role, s.wwid.map { "WWID \($0)" }].compactMap { $0 }.joined(separator: " · ")).font(Fonts.caption).foregroundStyle(theme.palette.textMuted)
                            }
                            Spacer()
                            if training { TagPill(text: "Training", color: theme.palette.chart[3]) }
                        }
                        if !s.skills.isEmpty {
                            ScrollView(.horizontal, showsIndicators: false) { HStack(spacing: 6) { ForEach(Array(s.skills.enumerated()), id: \.offset) { _, sk in TagPill(text: "\(sk.name): \(sk.value)") } } }
                        }
                        if !s.certifications.isEmpty {
                            ScrollView(.horizontal, showsIndicators: false) { HStack(spacing: 6) { ForEach(Array(s.certifications.enumerated()), id: \.offset) { _, c in TagPill(text: "\(c.name): \(c.value)", color: theme.palette.statusOk) } } }
                        }
                        if let c = s.comment, !c.isEmpty { Text(c).font(Fonts.caption).foregroundStyle(theme.palette.textSecondary) }
                    }
                }
            }
        }
    }
}

struct WeeklyNotesView: View {
    @Environment(RemStore.self) private var rem
    @Environment(ThemeStore.self) private var theme
    var body: some View {
        ScreenScaffold(title: "Weekly Notes", refresh: { await rem.load() }) {
            if rem.weeklyNotes.isEmpty { EmptyState(symbol: "note.text", title: "No weekly notes") }
            ForEach(rem.weeklyNotes.prefix(26)) { week in
                VitrosCard(accent: .sky) {
                    VStack(alignment: .leading, spacing: Spacing.sm) {
                        HStack {
                            GradientIcon(symbol: "note.text", gradient: .sky, size: 32)
                            Text("Week \(week.weekNumber)").font(Fonts.heading).foregroundStyle(theme.palette.textPrimary)
                            TagPill(text: week.quarter, color: theme.palette.accent)
                            Spacer()
                            if let d = week.weekStart { Text(d, format: .dateTime.month(.abbreviated).day().year()).font(Fonts.caption).foregroundStyle(theme.palette.textMuted) }
                        }
                        ForEach(Array(week.notes.enumerated()), id: \.offset) { _, n in
                            VStack(alignment: .leading, spacing: 3) {
                                Text(n.product.uppercased()).font(Fonts.eyebrow).foregroundStyle(theme.palette.textMuted)
                                Text(n.content).font(Fonts.body).foregroundStyle(theme.palette.textPrimary)
                            }
                            .padding(.leading, Spacing.sm).overlay(alignment: .leading) { RoundedRectangle(cornerRadius: 1).fill(theme.palette.cardBorder).frame(width: 2) }
                        }
                    }
                }
            }
        }
    }
}

struct RemReportsView: View {
    @Environment(RemStore.self) private var rem
    @Environment(ThemeStore.self) private var theme
    var body: some View {
        ScreenScaffold(title: "REM Reports", refresh: { await rem.load() }) {
            let year = rem.currentYear
            let tracker = rem.trackerWeeks.filter { $0.year == year }
            let plan = tracker.reduce(0) { $0 + $1.plan }
            let actual = tracker.reduce(0) { $0 + ($1.actual ?? 0) }
            LazyVGrid(columns: [GridItem(.flexible()), GridItem(.flexible())], spacing: Spacing.sm) {
                KpiCard(title: "YTD plan", value: plan.formatted(), subtitle: "\(year)", symbol: "target", gradient: .amber)
                KpiCard(title: "YTD actual", value: actual.formatted(), subtitle: plan > 0 ? "\(Int((Double(actual) / Double(plan) * 100).rounded()))% of plan" : "—", symbol: "checkmark.seal.fill", gradient: .emerald)
                KpiCard(title: "Completed", value: rem.completed.count.formatted(), subtitle: "analyzers", symbol: "shippingbox.fill", gradient: .teal)
                KpiCard(title: "Avg overall", value: rem.wip.isEmpty ? "—" : "\(Int(rem.wip.compactMap(\.overallPct).reduce(0, +) / Double(max(1, rem.wip.count))))%", subtitle: "WIP progress", symbol: "percent", gradient: .indigo)
            }
            SectionHeader("Plan vs actual by product")
            ForEach(Dictionary(grouping: tracker, by: \.product).sorted { $0.key < $1.key }, id: \.key) { product, weeks in
                let p = weeks.reduce(0) { $0 + $1.plan }, a = weeks.reduce(0) { $0 + ($1.actual ?? 0) }
                VitrosCard {
                    VStack(alignment: .leading, spacing: Spacing.sm) {
                        HStack { Text(product).font(Fonts.heading).foregroundStyle(theme.palette.textPrimary); Spacer(); Text("\(a) / \(p)").font(Fonts.mono).foregroundStyle(theme.palette.textSecondary) }
                        ProgressRail(value: p > 0 ? Double(a) / Double(p) : 0, gradient: a >= p ? .emerald : .amber)
                    }
                }
            }
            SectionHeader("Weekly trend")
            PlanVsActualChart(weeks: tracker)
        }
    }
}
