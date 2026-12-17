import SwiftUI

struct ReorderStockoutView: View {
    @Environment(InventoryStore.self) private var store
    @Environment(ThemeStore.self) private var theme
    @State private var tab: Tab = .stockout
    enum Tab: String, CaseIterable, Identifiable { case stockout = "Stock-Out", reorder = "Reorder"; var id: String { rawValue } }

    private var stockouts: [Part] { store.parts.filter { $0.status == .out }.sorted { ($0.type == "Required" ? 0 : 1, $0.partNumber) < ($1.type == "Required" ? 0 : 1, $1.partNumber) } }
    private var reorder: [Part] { store.parts.filter { $0.qoh < $0.minQty && $0.qoh > 0 }.sorted { ($0.maxQty - $0.qoh) > ($1.maxQty - $1.qoh) } }

    var body: some View {
        ScreenScaffold(title: "Reorder / Stock-Out", refresh: { await store.load() }) {
            PillSegment(options: Tab.allCases, selection: $tab) { $0.rawValue }
            let list = tab == .stockout ? stockouts : reorder
            HStack(spacing: Spacing.sm) {
                KpiCard(title: "Items", value: list.count.formatted(), subtitle: tab == .stockout ? "\(list.filter { $0.type == "Required" }.count) Required" : "below min", symbol: tab == .stockout ? "xmark.circle.fill" : "bell.badge.fill", gradient: tab == .stockout ? .red : .amber)
                KpiCard(title: "Units to max", value: list.reduce(0) { $0 + max(0, $1.maxQty - $1.qoh) }.formatted(), subtitle: "replenishment", symbol: "arrow.up.to.line", gradient: .teal)
            }
            if store.phase == .loading { SkeletonRows() }
            else if list.isEmpty { EmptyState(symbol: "checkmark.seal.fill", title: "Nothing to action", message: "All parts in this view are within range.") }
            else {
                LazyVStack(spacing: Spacing.sm) {
                    ForEach(list) { part in
                        NavigationLink { PartDetailView(part: part) } label: {
                            HStack(spacing: Spacing.md) {
                                PartRow(part: part)
                            }
                        }.buttonStyle(PressableStyle())
                    }
                }
            }
        }
    }
}
