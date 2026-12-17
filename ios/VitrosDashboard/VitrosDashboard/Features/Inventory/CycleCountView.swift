import SwiftUI

struct CycleCountView: View {
    @Environment(InventoryStore.self) private var store
    @Environment(ThemeStore.self) private var theme

    var body: some View {
        ScreenScaffold(title: "Cycle Count", refresh: { await store.load() }) {
            let due = store.cycleSchedules.filter { ($0.nextDue ?? .distantFuture) <= Date() }
            HStack(spacing: Spacing.sm) {
                KpiCard(title: "Schedules", value: store.cycleSchedules.count.formatted(), subtitle: "\(due.count) due now", symbol: "calendar.badge.clock", gradient: .emeraldDeep)
                KpiCard(title: "Results", value: store.cycleResults.count.formatted(), subtitle: "\(store.cycleResults.filter { $0.variance != 0 }.count) with variance", symbol: "checklist", gradient: .teal)
            }
            SectionHeader("Schedules")
            if store.cycleSchedules.isEmpty { EmptyState(symbol: "calendar", title: "No schedules", message: "Create schedules in the web dashboard.") }
            ForEach(store.cycleSchedules) { s in
                let isDue = (s.nextDue ?? .distantFuture) <= Date()
                VitrosCard(accent: isDue ? BrandGradient.amber : nil) {
                    HStack(spacing: Spacing.md) {
                        GradientIcon(symbol: isDue ? "bell.fill" : "calendar", gradient: isDue ? .amber : .emeraldDeep, size: 36)
                        VStack(alignment: .leading, spacing: 2) {
                            Text(s.name).font(Fonts.heading).foregroundStyle(theme.palette.textPrimary)
                            Text("\(s.frequency.capitalized) · \(s.partCount) parts").font(Fonts.caption).foregroundStyle(theme.palette.textMuted)
                        }
                        Spacer()
                        if let d = s.nextDue { Text(d, format: .relative(presentation: .named)).font(Fonts.caption).foregroundStyle(isDue ? theme.palette.statusLow : theme.palette.textSecondary) }
                    }
                }
            }
            SectionHeader("Recent results")
            ForEach(store.cycleResults.prefix(20)) { r in
                VitrosCard {
                    HStack {
                        Text(r.partNumber).font(Fonts.mono).foregroundStyle(theme.palette.textPrimary)
                        Spacer()
                        Text("\(r.counted) / \(r.expected)").font(Fonts.mono).foregroundStyle(theme.palette.textSecondary)
                        Text(r.variance.formatted(.number.sign(strategy: .always()))).font(Fonts.heading.monospacedDigit()).foregroundStyle(r.variance == 0 ? theme.palette.statusOk : theme.palette.statusOut).frame(width: 48, alignment: .trailing)
                    }
                }
            }
        }
    }
}

/// Incoming stock intake: receive scanned parts. Document OCR stays in the web client (server-side OpenAI).
struct IncomingStockView: View {
    @Environment(ThemeStore.self) private var theme
    var body: some View {
        ScreenScaffold(title: "Incoming Stock Intake") {
            Text("Receive parts by scanning or entering a part number. Packing-list OCR review runs in the web dashboard.")
                .font(Fonts.caption).foregroundStyle(theme.palette.textMuted)
            ScanKioskView(fixedMode: .receive, embedded: true)
        }
    }
}
