import SwiftUI

struct StockSummaryView: View {
    @Environment(InventoryStore.self) private var store
    @Environment(ThemeStore.self) private var theme
    @State private var query = ""
    @State private var statusFilter: StatusFilter = .all
    @State private var planOnly = false
    @State private var sort: Sort = .partNumber

    enum StatusFilter: String, CaseIterable, Identifiable {
        case all = "All", ok = "OK", low = "LOW", out = "OUT", over = "OVER"
        var id: String { rawValue }
    }
    enum Sort: String, CaseIterable, Identifiable { case partNumber = "Part #", qoh = "Qty", status = "Status", value = "Value"; var id: String { rawValue } }

    private var filtered: [Part] {
        var list = store.parts
        if planOnly { list = list.filter(\.onPlan) }
        if statusFilter != .all { list = list.filter { $0.status.rawValue == statusFilter.rawValue } }
        if !query.isEmpty {
            list = list.filter { $0.partNumber.localizedCaseInsensitiveContains(query) || $0.description.localizedCaseInsensitiveContains(query) || $0.binLocation.localizedCaseInsensitiveContains(query) }
        }
        switch sort {
        case .partNumber: list.sort { $0.partNumber < $1.partNumber }
        case .qoh: list.sort { $0.qoh > $1.qoh }
        case .status: list.sort { StockStatus.allCases.firstIndex(of: $0.status)! > StockStatus.allCases.firstIndex(of: $1.status)! }
        case .value: list.sort { $0.extendedValue > $1.extendedValue }
        }
        return list
    }

    var body: some View {
        ScreenScaffold(title: "Stock Summary", refresh: { await store.load() }) {
            PillSegment(options: StatusFilter.allCases, selection: $statusFilter) { $0.rawValue }
            HStack {
                Toggle(isOn: $planOnly) { Text("Stocking plan only").font(Fonts.caption) }.tint(theme.palette.accent)
                Spacer()
                Menu {
                    Picker("Sort", selection: $sort) { ForEach(Sort.allCases) { Text($0.rawValue).tag($0) } }
                } label: { Label(sort.rawValue, systemImage: "arrow.up.arrow.down").font(Fonts.caption) }
            }
            .foregroundStyle(theme.palette.textSecondary)

            Text("\(filtered.count.formatted()) parts · \(filtered.reduce(0) { $0 + $1.qoh }.formatted()) units")
                .font(Fonts.caption).foregroundStyle(theme.palette.textMuted)

            if store.phase == .loading { SkeletonRows() }
            else if filtered.isEmpty { EmptyState(symbol: "shippingbox", title: "No parts match") }
            else {
                LazyVStack(spacing: Spacing.sm) {
                    ForEach(filtered) { part in
                        NavigationLink { PartDetailView(part: part) } label: { PartRow(part: part) }.buttonStyle(PressableStyle())
                    }
                }
            }
        }
        .searchable(text: $query, prompt: "Part number, description, bin")
    }
}

struct PartRow: View {
    @Environment(ThemeStore.self) private var theme
    let part: Part
    var body: some View {
        HStack(spacing: Spacing.md) {
            RoundedRectangle(cornerRadius: 2).fill(theme.palette.color(for: part.status)).frame(width: 4, height: 40)
            VStack(alignment: .leading, spacing: 3) {
                HStack(spacing: 6) {
                    Text(part.partNumber).font(Fonts.mono).foregroundStyle(theme.palette.textPrimary)
                    if part.onPlan { TagPill(text: "SP", color: theme.palette.accent) }
                }
                Text(part.description).font(Fonts.caption).foregroundStyle(theme.palette.textMuted).lineLimit(1)
                if !part.binLocation.isEmpty { Text(part.binLocation).font(Fonts.caption).foregroundStyle(theme.palette.textMuted) }
            }
            Spacer()
            VStack(alignment: .trailing, spacing: 4) {
                Text(part.qoh.formatted()).font(Fonts.kpi.monospacedDigit()).foregroundStyle(theme.palette.textPrimary)
                HStack(spacing: 4) {
                    Text("min \(part.minQty) · max \(part.maxQty)").font(Fonts.caption).foregroundStyle(theme.palette.textMuted)
                }
                StatusBadge(status: part.status)
            }
        }
        .padding(Spacing.md)
        .background(RoundedRectangle(cornerRadius: Spacing.radius, style: .continuous).fill(theme.palette.cardBg))
        .overlay(RoundedRectangle(cornerRadius: Spacing.radius, style: .continuous).strokeBorder(theme.palette.cardBorder))
    }
}

struct PartDetailView: View {
    @Environment(InventoryStore.self) private var store
    @Environment(ThemeStore.self) private var theme
    let part: Part

    private var history: [Transaction] { store.transactions.filter { $0.partNumber.caseInsensitiveCompare(part.partNumber) == .orderedSame } }

    var body: some View {
        ScreenScaffold(title: part.partNumber) {
            VitrosCard(accent: part.status == .ok ? .emerald : (part.status == .out ? .red : .amber)) {
                VStack(alignment: .leading, spacing: Spacing.md) {
                    HStack { Text(part.description).font(Fonts.heading).foregroundStyle(theme.palette.textPrimary); Spacer(); StatusBadge(status: part.status) }
                    HStack(alignment: .firstTextBaseline, spacing: 6) {
                        Text(part.qoh.formatted()).font(Fonts.display.monospacedDigit()).foregroundStyle(theme.palette.textPrimary)
                        Text("on hand").font(Fonts.caption).foregroundStyle(theme.palette.textMuted)
                    }
                    ProgressRail(value: part.maxQty > 0 ? Double(part.qoh) / Double(part.maxQty) : 0, gradient: part.status == .ok ? .emerald : (part.status == .out ? .red : .amber))
                    HStack { Text("Min \(part.minQty)"); Spacer(); Text("Max \(part.maxQty)") }.font(Fonts.caption).foregroundStyle(theme.palette.textMuted)
                }
            }
            VitrosCard {
                VStack(spacing: Spacing.sm) {
                    MetricRow(label: "Type", value: part.type)
                    MetricRow(label: "Bin", value: part.binLocation.isEmpty ? "—" : part.binLocation)
                    MetricRow(label: "Module", value: part.module.isEmpty ? "—" : part.module)
                    MetricRow(label: "System side", value: part.systemSide)
                    MetricRow(label: "Stocking plan", value: part.onPlan ? "Yes" : "No")
                    MetricRow(label: "Unit cost", value: part.unitCost.formatted(.currency(code: "USD")))
                    MetricRow(label: "Extended value", value: part.extendedValue.formatted(.currency(code: "USD")))
                    if let last = part.lastActivity { MetricRow(label: "Last activity", value: last.formatted(date: .abbreviated, time: .shortened)) }
                }
            }
            SectionHeader("History", subtitle: "\(history.count) transactions")
            VitrosCard(padding: 0) {
                VStack(spacing: 0) {
                    ForEach(history.prefix(30)) { tx in TransactionRow(transaction: tx); Divider().overlay(theme.palette.cardBorder) }
                    if history.isEmpty { EmptyState(symbol: "clock", title: "No transactions") }
                }
            }
        }
    }
}
