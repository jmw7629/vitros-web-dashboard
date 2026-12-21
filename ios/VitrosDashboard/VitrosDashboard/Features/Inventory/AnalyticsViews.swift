import SwiftUI
import Charts

// MARK: - Aged Inventory

struct AgedInventoryView: View {
    @Environment(InventoryStore.self) private var store
    @Environment(ThemeStore.self) private var theme
    @State private var selected: InventoryRules.AgeBucket? = nil

    private var buckets: [(InventoryRules.AgeBucket, [Part])] {
        let grouped = Dictionary(grouping: store.parts, by: { InventoryRules.ageBucket(for: $0) })
        return InventoryRules.AgeBucket.allCases.map { ($0, grouped[$0] ?? []) }
    }

    var body: some View {
        ScreenScaffold(title: "Aged Inventory", refresh: { await store.load() }) {
            VitrosCard {
                Chart(buckets, id: \.0) { bucket, parts in
                    BarMark(x: .value("Age", bucket.rawValue), y: .value("Parts", parts.count))
                        .foregroundStyle(theme.palette.chartColor(InventoryRules.AgeBucket.allCases.firstIndex(of: bucket) ?? 0))
                        .cornerRadius(5)
                        .opacity(selected == nil || selected == bucket ? 1 : 0.35)
                }
                .chartXAxis { AxisMarks { AxisValueLabel().font(.caption2) } }
                .frame(height: 180)
            }
            ForEach(buckets, id: \.0) { bucket, parts in
                Button { withAnimation(.snappy) { selected = selected == bucket ? nil : bucket } } label: {
                    VitrosCard {
                        HStack {
                            Circle().fill(theme.palette.chartColor(InventoryRules.AgeBucket.allCases.firstIndex(of: bucket) ?? 0)).frame(width: 10, height: 10)
                            Text(bucket.rawValue).font(Fonts.label).foregroundStyle(theme.palette.textPrimary)
                            Spacer()
                            Text("\(parts.count) parts · \(parts.reduce(0) { $0 + $1.extendedValue }.formatted(.currency(code: "USD").precision(.fractionLength(0))))")
                                .font(Fonts.mono).foregroundStyle(theme.palette.textSecondary)
                            Image(systemName: "chevron.down").rotationEffect(.degrees(selected == bucket ? 180 : 0)).foregroundStyle(theme.palette.textMuted)
                        }
                    }
                }.buttonStyle(.plain)
                if selected == bucket {
                    ForEach(parts.sorted { $0.extendedValue > $1.extendedValue }.prefix(25)) { part in
                        NavigationLink { PartDetailView(part: part) } label: { PartRow(part: part) }.buttonStyle(PressableStyle())
                    }
                }
            }
        }
    }
}

// MARK: - ABC Analysis

struct AbcAnalysisView: View {
    @Environment(InventoryStore.self) private var store
    @Environment(ThemeStore.self) private var theme

    private var classified: [(part: Part, cls: InventoryRules.AbcClass, cumulativePct: Double)] { InventoryRules.abcClassification(store.parts) }

    private func color(_ cls: InventoryRules.AbcClass) -> Color {
        switch cls { case .a: return theme.palette.chart[0]; case .b: return theme.palette.chart[1]; case .c: return theme.palette.chart[2] }
    }

    var body: some View {
        ScreenScaffold(title: "ABC Analysis", refresh: { await store.load() }) {
            let total = classified.reduce(0) { $0 + $1.part.extendedValue }
            HStack(spacing: Spacing.sm) {
                ForEach(InventoryRules.AbcClass.allCases) { cls in
                    let items = classified.filter { $0.cls == cls }
                    let value = items.reduce(0) { $0 + $1.part.extendedValue }
                    KpiCard(title: "Class \(cls.rawValue)", value: items.count.formatted(), subtitle: total > 0 ? "\(Int((value / total * 100).rounded()))% of value" : "—", symbol: "\(cls.rawValue.lowercased()).square.fill", gradient: cls == .a ? .teal : (cls == .b ? .amber : .cyan))
                }
            }
            VitrosCard {
                VStack(alignment: .leading, spacing: Spacing.sm) {
                    Text("Pareto curve").font(Fonts.heading).foregroundStyle(theme.palette.textPrimary)
                    Chart(Array(classified.enumerated()), id: \.offset) { index, row in
                        LineMark(x: .value("Rank", index + 1), y: .value("Cumulative", row.cumulativePct * 100))
                            .foregroundStyle(theme.palette.accent).interpolationMethod(.monotone)
                        AreaMark(x: .value("Rank", index + 1), y: .value("Cumulative", row.cumulativePct * 100))
                            .foregroundStyle(LinearGradient(colors: [theme.palette.accent.opacity(0.35), .clear], startPoint: .top, endPoint: .bottom))
                    }
                    .chartYScale(domain: 0...100)
                    .chartYAxis { AxisMarks(values: [0, 50, 80, 95, 100]) { AxisGridLine(); AxisValueLabel().font(.caption2) } }
                    .frame(height: 180)
                }
            }
            SectionHeader("Top value parts")
            LazyVStack(spacing: Spacing.sm) {
                ForEach(classified.prefix(40), id: \.part.id) { row in
                    NavigationLink { PartDetailView(part: row.part) } label: {
                        HStack(spacing: Spacing.md) {
                            Text(row.cls.rawValue).font(Fonts.heading).foregroundStyle(.white).frame(width: 32, height: 32).background(RoundedRectangle(cornerRadius: 8).fill(color(row.cls)))
                            VStack(alignment: .leading, spacing: 2) {
                                Text(row.part.partNumber).font(Fonts.mono).foregroundStyle(theme.palette.textPrimary)
                                Text(row.part.description).font(Fonts.caption).foregroundStyle(theme.palette.textMuted).lineLimit(1)
                            }
                            Spacer()
                            Text(row.part.extendedValue.formatted(.currency(code: "USD").precision(.fractionLength(0)))).font(Fonts.mono).foregroundStyle(theme.palette.textSecondary)
                        }
                        .padding(Spacing.md)
                        .background(RoundedRectangle(cornerRadius: Spacing.radius).fill(theme.palette.cardBg))
                        .overlay(RoundedRectangle(cornerRadius: Spacing.radius).strokeBorder(theme.palette.cardBorder))
                    }.buttonStyle(PressableStyle())
                }
            }
        }
    }
}

// MARK: - Kit Analysis

struct KitAnalysisView: View {
    @Environment(InventoryStore.self) private var store
    @Environment(ThemeStore.self) private var theme

    var body: some View {
        ScreenScaffold(title: "Kit Analysis", refresh: { await store.load() }) {
            HStack(spacing: Spacing.sm) {
                KpiCard(title: "Kits", value: store.kits.count.formatted(), subtitle: "\(store.kits.reduce(0) { $0 + $1.components.count }) components", symbol: "shield.lefthalf.filled", gradient: .indigo)
                KpiCard(title: "Buildable", value: store.kits.filter { InventoryRules.buildableKits($0, parts: store.parts) > 0 }.count.formatted(), subtitle: "with current stock", symbol: "hammer.fill", gradient: .emerald)
            }
            if store.kits.isEmpty { EmptyState(symbol: "shield.slash", title: "No kits", message: "Kit definitions are managed server-side.") }
            ForEach(store.kits) { kit in
                NavigationLink { KitDetailView(kit: kit) } label: {
                    VitrosCard(accent: .indigo) {
                        HStack(spacing: Spacing.md) {
                            GradientIcon(symbol: "shippingbox.and.arrow.backward.fill", gradient: .indigo, size: 40)
                            VStack(alignment: .leading, spacing: 2) {
                                Text(kit.name.isEmpty ? kit.kitId : kit.name).font(Fonts.heading).foregroundStyle(theme.palette.textPrimary)
                                Text("\(kit.basePartNumber) · Rev \(kit.revision) · \(kit.components.count) components").font(Fonts.caption).foregroundStyle(theme.palette.textMuted)
                            }
                            Spacer()
                            let n = InventoryRules.buildableKits(kit, parts: store.parts)
                            VStack(spacing: 0) {
                                Text(n.formatted()).font(Fonts.kpi.monospacedDigit()).foregroundStyle(n > 0 ? theme.palette.statusOk : theme.palette.statusOut)
                                Text("buildable").font(Fonts.caption).foregroundStyle(theme.palette.textMuted)
                            }
                        }
                    }
                }.buttonStyle(PressableStyle())
            }
        }
    }
}

struct KitDetailView: View {
    @Environment(InventoryStore.self) private var store
    @Environment(ThemeStore.self) private var theme
    let kit: Kit
    var body: some View {
        ScreenScaffold(title: kit.name.isEmpty ? kit.kitId : kit.name) {
            ForEach(kit.components, id: \.self) { c in
                let part = store.part(number: c.partNumber)
                let available = part?.qoh ?? 0
                let short = available < c.qtyRequired
                VitrosCard {
                    HStack {
                        VStack(alignment: .leading, spacing: 2) {
                            Text(c.partNumber).font(Fonts.mono).foregroundStyle(theme.palette.textPrimary)
                            Text(c.description).font(Fonts.caption).foregroundStyle(theme.palette.textMuted).lineLimit(1)
                        }
                        Spacer()
                        VStack(alignment: .trailing, spacing: 2) {
                            Text("\(available) / \(c.qtyRequired)").font(Fonts.mono).foregroundStyle(short ? theme.palette.statusOut : theme.palette.statusOk)
                            Text(short ? "short \(c.qtyRequired - available)" : "ok").font(Fonts.caption).foregroundStyle(theme.palette.textMuted)
                        }
                    }
                }
            }
        }
    }
}

// MARK: - Turnover, Accuracy, WIP, Analyzer analysis, Heatmap, SAP analytics

struct InventoryTurnoverView: View {
    @Environment(InventoryStore.self) private var store
    @Environment(ThemeStore.self) private var theme

    private struct MonthRow: Identifiable {
        let month: Date
        let out: Int
        let inQty: Int
        var id: Date { month }
    }

    private var monthly: [MonthRow] {
        let cal = Calendar.current
        let grouped: [Date: [Transaction]] = Dictionary(grouping: store.transactions) { tx in
            cal.date(from: cal.dateComponents([.year, .month], from: tx.timestamp)) ?? tx.timestamp
        }
        var rows: [MonthRow] = []
        for (month, txs) in grouped {
            var out = 0
            var inQty = 0
            for tx in txs {
                if tx.mode == "OUT" { out += tx.qty }
                else if tx.mode == "IN" || tx.mode == "RECEIVE" { inQty += tx.qty }
            }
            rows.append(MonthRow(month: month, out: out, inQty: inQty))
        }
        rows.sort { $0.month < $1.month }
        return Array(rows.suffix(12))
    }

    var body: some View {
        ScreenScaffold(title: "Inventory Turnover", refresh: { await store.load() }) {
            HStack(spacing: Spacing.sm) {
                KpiCard(title: "Turns / yr", value: InventoryRules.turnover(parts: store.parts, transactions: store.transactions).formatted(.number.precision(.fractionLength(2))), subtitle: "90-day annualized", symbol: "arrow.triangle.2.circlepath", gradient: .teal)
                KpiCard(title: "On hand", value: store.parts.reduce(0) { $0 + $1.qoh }.formatted(), subtitle: "units", symbol: "shippingbox.fill", gradient: .amber)
            }
            VitrosCard {
                VStack(alignment: .leading, spacing: Spacing.sm) {
                    Text("Monthly movement").font(Fonts.heading).foregroundStyle(theme.palette.textPrimary)
                    Chart {
                        ForEach(monthly) { row in
                            BarMark(x: .value("Month", row.month, unit: .month), y: .value("Out", row.out)).foregroundStyle(by: .value("Flow", "Consumed"))
                            BarMark(x: .value("Month", row.month, unit: .month), y: .value("In", row.inQty)).foregroundStyle(by: .value("Flow", "Received"))
                        }
                    }
                    .chartForegroundStyleScale(["Consumed": theme.palette.chart[3], "Received": theme.palette.chart[0]])
                    .frame(height: 200)
                }
            }
        }
    }
}

struct InventoryAccuracyView: View {
    @Environment(InventoryStore.self) private var store
    @Environment(ThemeStore.self) private var theme
    var body: some View {
        let results = store.cycleResults
        let exact = results.filter { $0.variance == 0 }.count
        let pct = results.isEmpty ? 0 : Int((Double(exact) / Double(results.count) * 100).rounded())
        ScreenScaffold(title: "Inventory Accuracy", refresh: { await store.load() }) {
            HStack(spacing: Spacing.sm) {
                KpiCard(title: "Accuracy", value: "\(pct)%", subtitle: "\(exact) of \(results.count) exact", symbol: "scope", gradient: .pink)
                KpiCard(title: "Net variance", value: results.reduce(0) { $0 + $1.variance }.formatted(.number.sign(strategy: .always())), subtitle: "units", symbol: "plusminus", gradient: .amber)
            }
            if results.isEmpty { EmptyState(symbol: "checklist", title: "No count results yet", message: "Accuracy is computed from completed cycle counts.") }
            ForEach(results.prefix(50)) { r in
                VitrosCard {
                    HStack {
                        VStack(alignment: .leading, spacing: 2) {
                            Text(r.partNumber).font(Fonts.mono).foregroundStyle(theme.palette.textPrimary)
                            if let d = r.completedAt { Text(d, format: .dateTime.month().day().year()).font(Fonts.caption).foregroundStyle(theme.palette.textMuted) }
                        }
                        Spacer()
                        Text("\(r.counted) / \(r.expected)").font(Fonts.mono).foregroundStyle(theme.palette.textSecondary)
                        Text(r.variance.formatted(.number.sign(strategy: .always()))).font(Fonts.heading.monospacedDigit())
                            .foregroundStyle(r.variance == 0 ? theme.palette.statusOk : theme.palette.statusOut).frame(width: 52, alignment: .trailing)
                    }
                }
            }
        }
    }
}

struct WipCycleTimeView: View {
    @Environment(RemStore.self) private var rem
    @Environment(ThemeStore.self) private var theme
    var body: some View {
        ScreenScaffold(title: "WIP & Cycle Time", refresh: { await rem.load() }) {
            let wip = rem.wip
            let avgDays = wip.compactMap(\.daysInStage).reduce(0, +)
            HStack(spacing: Spacing.sm) {
                KpiCard(title: "WIP", value: wip.count.formatted(), subtitle: "analyzers in progress", symbol: "gearshape.2.fill", gradient: .slate)
                KpiCard(title: "Avg days/stage", value: wip.isEmpty ? "—" : (Double(avgDays) / Double(max(1, wip.compactMap(\.daysInStage).count))).formatted(.number.precision(.fractionLength(1))), subtitle: "\(wip.filter(\.isOverSla).count) over SLA", symbol: "clock.badge.exclamationmark", gradient: .orange)
            }
            VitrosCard {
                Chart(wip.sorted { ($0.daysInStage ?? 0) > ($1.daysInStage ?? 0) }.prefix(15)) { a in
                    BarMark(x: .value("Days", a.daysInStage ?? 0), y: .value("Serial", a.serialNumber))
                        .foregroundStyle(a.isOverSla ? theme.palette.statusOut : theme.palette.chart[0]).cornerRadius(4)
                    if let sla = a.slaDays { RuleMark(x: .value("SLA", sla)).foregroundStyle(theme.palette.textMuted.opacity(0.4)).lineStyle(StrokeStyle(lineWidth: 1, dash: [3])) }
                }
                .chartYAxis { AxisMarks { AxisValueLabel().font(.caption2) } }
                .frame(height: CGFloat(max(3, min(15, wip.count))) * 26 + 20)
            }
        }
    }
}

struct AnalyzerAnalysisView: View {
    @Environment(RemStore.self) private var rem
    @Environment(ThemeStore.self) private var theme
    var body: some View {
        ScreenScaffold(title: "Analyzer Analysis", refresh: { await rem.load() }) {
            let breakdown = rem.typeBreakdown()
            VitrosCard {
                Chart(Array(breakdown.enumerated()), id: \.offset) { i, row in
                    SectorMark(angle: .value("Count", row.count), innerRadius: .ratio(0.55), angularInset: 2).cornerRadius(4)
                        .foregroundStyle(theme.palette.chartColor(i))
                }.frame(height: 200)
            }
            ForEach(Array(breakdown.enumerated()), id: \.offset) { i, row in
                VitrosCard {
                    HStack {
                        Circle().fill(theme.palette.chartColor(i)).frame(width: 10, height: 10)
                        Text(row.type).font(Fonts.label).foregroundStyle(theme.palette.textPrimary)
                        Spacer()
                        Text("\(row.count) · \(rem.analyzers.filter { $0.analyzerType == row.type && $0.isComplete }.count) complete").font(Fonts.mono).foregroundStyle(theme.palette.textSecondary)
                    }
                }
            }
        }
    }
}

struct HealthHeatmapView: View {
    @Environment(InventoryStore.self) private var store
    @Environment(ThemeStore.self) private var theme
    private var byModule: [(module: String, parts: [Part])] {
        Dictionary(grouping: store.parts, by: { $0.module.isEmpty ? "Unassigned" : $0.module }).map { ($0.key, $0.value) }.sorted { $0.parts.count > $1.parts.count }
    }
    var body: some View {
        ScreenScaffold(title: "Health Heatmap", refresh: { await store.load() }) {
            Text("Each tile is a module. Colour is the share of parts that are healthy.").font(Fonts.caption).foregroundStyle(theme.palette.textMuted)
            LazyVGrid(columns: [GridItem(.adaptive(minimum: 100), spacing: Spacing.sm)], spacing: Spacing.sm) {
                ForEach(byModule, id: \.module) { row in
                    let ok = Double(row.parts.filter { $0.status == .ok }.count) / Double(max(1, row.parts.count))
                    let color = ok > 0.8 ? theme.palette.statusOk : (ok > 0.5 ? theme.palette.statusLow : theme.palette.statusOut)
                    VStack(alignment: .leading, spacing: 4) {
                        Text(row.module).font(Fonts.caption).foregroundStyle(.white).lineLimit(2)
                        Spacer(minLength: 0)
                        Text("\(Int((ok * 100).rounded()))%").font(Fonts.kpi.monospacedDigit()).foregroundStyle(.white)
                        Text("\(row.parts.count) parts").font(Fonts.caption).foregroundStyle(.white.opacity(0.8))
                    }
                    .padding(Spacing.md).frame(maxWidth: .infinity, minHeight: 110, alignment: .leading)
                    .background(RoundedRectangle(cornerRadius: Spacing.radius, style: .continuous).fill(LinearGradient(colors: [color, color.opacity(0.7)], startPoint: .topLeading, endPoint: .bottomTrailing)))
                    .accessibilityLabel("\(row.module), \(Int(ok * 100)) percent healthy")
                }
            }
        }
    }
}

struct SapAnalyticsView: View {
    @Environment(InventoryStore.self) private var store
    @Environment(ThemeStore.self) private var theme
    var body: some View {
        ScreenScaffold(title: "SAP Analytics", refresh: { await store.load() }) {
            let groups = Dictionary(grouping: store.sapRecords, by: \.exportStatus).map { ($0.key, $0.value.count) }.sorted { $0.1 > $1.1 }
            VitrosCard {
                Chart(Array(groups.enumerated()), id: \.offset) { i, g in
                    BarMark(x: .value("Status", g.0.capitalized), y: .value("Records", g.1)).foregroundStyle(theme.palette.chartColor(i)).cornerRadius(5)
                }.frame(height: 180)
            }
            let movement = Dictionary(grouping: store.sapRecords, by: \.movementType).map { ($0.key, $0.value.count) }.sorted { $0.1 > $1.1 }
            SectionHeader("Movement types")
            ForEach(movement, id: \.0) { m in VitrosCard { MetricRow(label: "Movement \(m.0)", value: m.1.formatted()) } }
        }
    }
}
