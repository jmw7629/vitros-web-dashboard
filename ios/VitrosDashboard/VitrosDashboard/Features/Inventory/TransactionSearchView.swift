import SwiftUI

struct TransactionSearchView: View {
    @Environment(InventoryStore.self) private var store
    @Environment(ThemeStore.self) private var theme
    @State private var query = ""
    @State private var mode: ModeFilter = .all
    @State private var range: RangeFilter = .all

    enum ModeFilter: String, CaseIterable, Identifiable { case all = "All", out = "OUT", `in` = "IN", receive = "RECEIVE", adjust = "ADJUST"; var id: String { rawValue } }
    enum RangeFilter: String, CaseIterable, Identifiable {
        case today = "Today", week = "7d", month = "30d", all = "All"
        var id: String { rawValue }
        var cutoff: Date? {
            switch self {
            case .today: return Calendar.current.startOfDay(for: Date())
            case .week: return Date().addingTimeInterval(-7 * 86_400)
            case .month: return Date().addingTimeInterval(-30 * 86_400)
            case .all: return nil
            }
        }
    }

    private var results: [Transaction] {
        store.transactions.filter { tx in
            (mode == .all || tx.mode == mode.rawValue)
            && (range.cutoff.map { tx.timestamp >= $0 } ?? true)
            && (query.isEmpty || tx.partNumber.localizedCaseInsensitiveContains(query) || tx.description.localizedCaseInsensitiveContains(query) || tx.user.localizedCaseInsensitiveContains(query))
        }
    }

    var body: some View {
        ScreenScaffold(title: "Transaction Search", refresh: { await store.load() }) {
            PillSegment(options: ModeFilter.allCases, selection: $mode) { $0.rawValue }
            PillSegment(options: RangeFilter.allCases, selection: $range) { $0.rawValue }
            Text("\(results.count.formatted()) transactions").font(Fonts.caption).foregroundStyle(theme.palette.textMuted)
            VitrosCard(padding: 0) {
                LazyVStack(spacing: 0) {
                    ForEach(results.prefix(300)) { tx in
                        NavigationLink { TransactionDetailView(transaction: tx) } label: { TransactionRow(transaction: tx) }.buttonStyle(.plain)
                        Divider().overlay(theme.palette.cardBorder)
                    }
                    if results.isEmpty { EmptyState(symbol: "magnifyingglass", title: "No matches") }
                }
            }
        }
        .searchable(text: $query, prompt: "Part, description, user")
    }
}

struct TransactionDetailView: View {
    @Environment(ThemeStore.self) private var theme
    let transaction: Transaction
    var body: some View {
        ScreenScaffold(title: transaction.mode) {
            VitrosCard {
                VStack(spacing: Spacing.sm) {
                    MetricRow(label: "Part", value: transaction.partNumber)
                    MetricRow(label: "Description", value: transaction.description)
                    MetricRow(label: "Quantity", value: transaction.qty.formatted())
                    MetricRow(label: "Before → After", value: "\(transaction.qtyBefore) → \(transaction.qtyAfter)")
                    MetricRow(label: "User", value: transaction.user)
                    MetricRow(label: "Time", value: transaction.timestamp.formatted(date: .abbreviated, time: .standard))
                    MetricRow(label: "SAP status", value: transaction.sapStatus)
                    MetricRow(label: "Ledger ID", value: transaction.id)
                }
            }
        }
    }
}
