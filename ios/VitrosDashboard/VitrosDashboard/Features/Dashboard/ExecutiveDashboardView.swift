import SwiftUI
import Charts

/// Mirrors src/pages/inventory/ExecutiveDashboard.tsx: 12 configurable KPI modules + scope toggle.
struct ExecutiveDashboardView: View {
    @Environment(InventoryStore.self) private var store
    @Environment(ThemeStore.self) private var theme
    @State private var scope: InventoryRules.Scope = .all

    private var kpi: InventoryRules.KpiSnapshot {
        InventoryRules.kpis(parts: store.parts, transactions: store.transactions, kits: store.kits, sap: store.sapRecords, scope: scope)
    }

    private struct Module: Identifiable {
        let id: String; let title: String; let value: String; let subtitle: String; let symbol: String; let gradient: BrandGradient; let route: Route
    }

    private var modules: [Module] {
        let k = kpi
        return [
            .init(id: "skus", title: "SKUs", value: k.skus.formatted(), subtitle: "\(k.totalUnits.formatted()) in stock", symbol: "square.3.layers.3d", gradient: .blue, route: .stockSummary),
            .init(id: "health", title: "Health", value: "\(k.healthPct)%", subtitle: "\(k.okCount) healthy", symbol: "heart.text.square.fill", gradient: .green, route: .stockSummary),
            .init(id: "stockOuts", title: "Stock-Outs", value: k.outCount.formatted(), subtitle: "\(k.requiredOut) Required", symbol: "xmark.circle.fill", gradient: .red, route: .reorderStockout),
            .init(id: "reorder", title: "Reorder", value: k.reorderCount.formatted(), subtitle: "\(k.reorderUnits.formatted()) units", symbol: "exclamationmark.triangle.fill", gradient: .amber, route: .reorderStockout),
            .init(id: "lowStock", title: "Low Stock", value: k.lowCount.formatted(), subtitle: "Below min qty", symbol: "chart.line.downtrend.xyaxis", gradient: .orange, route: .reorderStockout),
            .init(id: "onPlan", title: "On Plan", value: k.onPlanCount.formatted(), subtitle: "\(k.onPlanHealthPct)% OK · \(k.onPlanOut) out", symbol: "checkmark.shield.fill", gradient: .skyIndigo, route: .stockSummary),
            .init(id: "activity", title: "Activity", value: k.activity.formatted(), subtitle: "\(k.outTx) OUT · \(k.inTx) IN", symbol: "waveform.path.ecg", gradient: .violet, route: .transactionSearch),
            .init(id: "kits", title: "Kits", value: k.kits.formatted(), subtitle: "\(k.kitComponents) components", symbol: "wrench.adjustable.fill", gradient: .pink, route: .kitAnalysis),
            .init(id: "today", title: "Today", value: k.today.formatted(), subtitle: "\(k.today) scanned today", symbol: "calendar", gradient: .cyan, route: .transactionSearch),
            .init(id: "sapReady", title: "SAP Ready", value: k.sapReady.formatted(), subtitle: "\(k.sapReady) staged", symbol: "truck.box.fill", gradient: .teal, route: .sapStaging),
            .init(id: "sapPosted", title: "SAP Posted", value: k.sapPosted.formatted(), subtitle: "exported", symbol: "shippingbox.fill", gradient: .emerald, route: .sapStaging),
            .init(id: "sapErrors", title: "SAP Errors", value: k.sapErrors.formatted(), subtitle: k.sapErrors == 0 ? "None" : "Needs attention", symbol: "exclamationmark.octagon.fill", gradient: .red, route: .sapStaging),
        ]
    }

    var body: some View {
        ScreenScaffold(title: "Executive Dashboard", refresh: { await store.load() }) {
            PillSegment(options: InventoryRules.Scope.allCases, selection: $scope) { $0.label }

            switch store.phase {
            case .loading, .idle:
                SkeletonRows(count: 4)
            case .failed(let message):
                ErrorState(message: message) { Task { await store.load() } }
            case .loaded:
                LazyVGrid(columns: [GridItem(.adaptive(minimum: 160), spacing: Spacing.sm)], spacing: Spacing.sm) {
                    ForEach(modules) { m in
                        NavigationLink { RouteDestination(route: m.route) } label: {
                            KpiCard(title: m.title, value: m.value, subtitle: m.subtitle, symbol: m.symbol, gradient: m.gradient)
                        }
                        .buttonStyle(PressableStyle())
                    }
                }

                SectionHeader("Stock health", subtitle: "Distribution by status")
                StatusDonut(parts: InventoryRules.scoped(store.parts, scope))

                SectionHeader("Recent activity") {
                    NavigationLink("All") { TransactionSearchView() }.font(Fonts.caption)
                }
                VitrosCard(padding: 0) {
                    VStack(spacing: 0) {
                        ForEach(Array(store.transactions.prefix(6).enumerated()), id: \.element.id) { index, tx in
                            TransactionRow(transaction: tx)
                            if index < min(5, store.transactions.count - 1) { Divider().overlay(theme.palette.cardBorder) }
                        }
                        if store.transactions.isEmpty { EmptyState(symbol: "tray", title: "No activity yet") }
                    }
                }
            }
        }
    }
}

struct StatusDonut: View {
    @Environment(ThemeStore.self) private var theme
    let parts: [Part]

    private var slices: [(StockStatus, Int)] {
        StockStatus.allCases.map { status in (status, parts.filter { $0.status == status }.count) }.filter { $0.1 > 0 }
    }

    var body: some View {
        VitrosCard {
            HStack(spacing: Spacing.lg) {
                Chart(slices, id: \.0) { status, count in
                    SectorMark(angle: .value("Parts", count), innerRadius: .ratio(0.62), angularInset: 2)
                        .cornerRadius(4)
                        .foregroundStyle(theme.palette.color(for: status))
                }
                .frame(width: 140, height: 140)
                .chartBackground { _ in
                    VStack(spacing: 0) {
                        Text(parts.count.formatted()).font(Fonts.kpi.monospacedDigit()).foregroundStyle(theme.palette.textPrimary)
                        Text("parts").font(Fonts.caption).foregroundStyle(theme.palette.textMuted)
                    }
                }
                VStack(alignment: .leading, spacing: Spacing.sm) {
                    ForEach(slices, id: \.0) { status, count in
                        HStack {
                            Circle().fill(theme.palette.color(for: status)).frame(width: 10, height: 10)
                            Text(status.label).font(Fonts.label).foregroundStyle(theme.palette.textSecondary)
                            Spacer()
                            Text(count.formatted()).font(Fonts.mono).foregroundStyle(theme.palette.textPrimary)
                        }
                    }
                }
            }
        }
    }
}

struct TransactionRow: View {
    @Environment(ThemeStore.self) private var theme
    let transaction: Transaction

    private var gradient: BrandGradient {
        switch transaction.mode {
        case "OUT", "STOCKOUT": return .red
        case "IN", "RECEIVE": return .emerald
        case "ADJUST": return .amber
        default: return .slate
        }
    }

    var body: some View {
        HStack(spacing: Spacing.md) {
            GradientIcon(symbol: transaction.mode == "OUT" ? "arrow.up.right" : (transaction.mode == "ADJUST" ? "slider.horizontal.3" : "arrow.down.left"), gradient: gradient, size: 34)
            VStack(alignment: .leading, spacing: 2) {
                Text(transaction.partNumber).font(Fonts.mono).foregroundStyle(theme.palette.textPrimary)
                Text(transaction.description.isEmpty ? transaction.mode : transaction.description).font(Fonts.caption).foregroundStyle(theme.palette.textMuted).lineLimit(1)
            }
            Spacer()
            VStack(alignment: .trailing, spacing: 2) {
                Text("\(transaction.mode == "OUT" ? "−" : "+")\(transaction.qty)").font(Fonts.mono).foregroundStyle(gradient.start)
                Text(transaction.timestamp, format: .relative(presentation: .named)).font(Fonts.caption).foregroundStyle(theme.palette.textMuted)
            }
        }
        .padding(.horizontal, Spacing.lg).padding(.vertical, Spacing.md)
    }
}
