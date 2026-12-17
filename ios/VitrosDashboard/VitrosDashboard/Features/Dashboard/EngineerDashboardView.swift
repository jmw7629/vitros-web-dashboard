import SwiftUI

/// Engineer landing: quick actions + personal activity + WIP at a glance.
struct EngineerDashboardView: View {
    @Environment(InventoryStore.self) private var store
    @Environment(RemStore.self) private var rem
    @Environment(AuthSession.self) private var session
    @Environment(ThemeStore.self) private var theme

    private var mine: [Transaction] {
        guard let name = session.user?.name, !name.isEmpty else { return store.transactions }
        return store.transactions.filter { $0.user.localizedCaseInsensitiveContains(name) }
    }

    var body: some View {
        ScreenScaffold(title: "Engineer Dashboard", refresh: { await store.load(); await rem.load() }) {
            Text("Welcome, \(session.user?.name ?? "Engineer")").font(Fonts.title).foregroundStyle(theme.palette.textPrimary)

            SectionHeader("Quick actions")
            LazyVGrid(columns: [GridItem(.flexible()), GridItem(.flexible())], spacing: Spacing.sm) {
                ForEach([Route.scanKiosk, .cycleCount, .stockSummary, .remKanban, .incomingStock, .remAnalyzers].filter { $0.isAccessible(by: session.role) }) { route in
                    NavigationLink { RouteDestination(route: route) } label: { MenuTile(route: route) }.buttonStyle(PressableStyle())
                }
            }

            SectionHeader("Today")
            let k = InventoryRules.kpis(parts: store.parts, transactions: store.transactions, kits: store.kits, sap: store.sapRecords, scope: .all)
            LazyVGrid(columns: [GridItem(.flexible()), GridItem(.flexible())], spacing: Spacing.sm) {
                KpiCard(title: "Scans today", value: k.today.formatted(), subtitle: "\(k.outTx) OUT · \(k.inTx) IN", symbol: "barcode.viewfinder", gradient: .indigo)
                KpiCard(title: "WIP analyzers", value: rem.wip.count.formatted(), subtitle: "\(rem.wip.filter(\.isOverSla).count) over SLA", symbol: "gearshape.2.fill", gradient: .teal)
                KpiCard(title: "Stock-outs", value: k.outCount.formatted(), subtitle: "\(k.requiredOut) Required", symbol: "xmark.circle.fill", gradient: .red)
                KpiCard(title: "Low stock", value: k.lowCount.formatted(), subtitle: "Below min qty", symbol: "chart.line.downtrend.xyaxis", gradient: .amber)
            }

            SectionHeader("My recent activity")
            VitrosCard(padding: 0) {
                VStack(spacing: 0) {
                    ForEach(mine.prefix(8)) { tx in TransactionRow(transaction: tx); Divider().overlay(theme.palette.cardBorder) }
                    if mine.isEmpty { EmptyState(symbol: "person.crop.circle.badge.clock", title: "No activity yet", message: "Scans you perform appear here.") }
                }
            }
        }
    }
}
