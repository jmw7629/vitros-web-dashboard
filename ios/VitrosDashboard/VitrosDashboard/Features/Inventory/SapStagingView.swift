import SwiftUI

/// Staging-only view. Marks records Ready/Exported through server actions; the app never posts to SAP.
struct SapStagingView: View {
    @Environment(InventoryStore.self) private var store
    @Environment(AuthSession.self) private var session
    @Environment(ThemeStore.self) private var theme
    @State private var filter: Filter = .pending
    @State private var selection = Set<String>()
    @State private var busy = false
    @State private var error: String?

    enum Filter: String, CaseIterable, Identifiable { case pending, ready, exported, all; var id: String { rawValue } }

    private var rows: [SapRecord] { filter == .all ? store.sapRecords : store.sapRecords.filter { $0.exportStatus == filter.rawValue } }
    private var canWrite: Bool { session.role == .superuser }

    var body: some View {
        ScreenScaffold(title: "SAP Staging", refresh: { await store.load() }) {
            Label("Browser and app never post to SAP. Records are staged for the asynchronous SAP worker.", systemImage: "info.circle")
                .font(Fonts.caption).foregroundStyle(theme.palette.textMuted)
            PillSegment(options: Filter.allCases, selection: $filter) { $0.rawValue.capitalized }
            if canWrite && !selection.isEmpty {
                HStack(spacing: Spacing.sm) {
                    if filter == .pending {
                        Button { perform { try await store.markSapReady(ids: Array(selection)) } } label: { Label("Mark \(selection.count) Ready", systemImage: "checkmark.circle") }
                            .buttonStyle(.borderedProminent).tint(BrandGradient.amber.start)
                    }
                    if filter == .ready {
                        Button { perform { try await store.markSapExported(ids: Array(selection)) } } label: { Label("Mark \(selection.count) Exported", systemImage: "tray.and.arrow.up") }
                            .buttonStyle(.borderedProminent).tint(BrandGradient.emerald.start)
                    }
                    Button("Clear") { selection.removeAll() }.buttonStyle(.bordered)
                }
                .disabled(busy)
            }
            if let error { Text(error).font(Fonts.caption).foregroundStyle(theme.palette.statusOut) }
            if rows.isEmpty { EmptyState(symbol: "list.clipboard", title: "No \(filter.rawValue) records") }
            LazyVStack(spacing: Spacing.sm) {
                ForEach(rows) { r in
                    Button { toggle(r.id) } label: {
                        HStack(spacing: Spacing.md) {
                            if canWrite && filter != .all && filter != .exported {
                                Image(systemName: selection.contains(r.id) ? "checkmark.circle.fill" : "circle").foregroundStyle(selection.contains(r.id) ? theme.palette.accent : theme.palette.textMuted).font(.title3)
                            }
                            VStack(alignment: .leading, spacing: 2) {
                                HStack(spacing: 6) {
                                    Text(r.partNumber).font(Fonts.mono).foregroundStyle(theme.palette.textPrimary)
                                    TagPill(text: r.movementType, color: theme.palette.accent)
                                    TagPill(text: r.exportStatus, color: r.exportStatus == "exported" ? theme.palette.statusOk : (r.exportStatus == "ready" ? theme.palette.statusLow : theme.palette.textMuted))
                                }
                                Text("\(r.mode) · \(r.plantCode)/\(r.storageLocation) · \(r.timestamp.formatted(date: .numeric, time: .shortened))").font(Fonts.caption).foregroundStyle(theme.palette.textMuted)
                            }
                            Spacer()
                            Text(r.qty.formatted(.number.sign(strategy: .always()))).font(Fonts.heading.monospacedDigit()).foregroundStyle(r.qty < 0 ? theme.palette.statusOut : theme.palette.statusOk)
                        }
                        .padding(Spacing.md)
                        .background(RoundedRectangle(cornerRadius: Spacing.radius).fill(theme.palette.cardBg))
                        .overlay(RoundedRectangle(cornerRadius: Spacing.radius).strokeBorder(selection.contains(r.id) ? theme.palette.accent : theme.palette.cardBorder))
                    }.buttonStyle(.plain).disabled(!canWrite)
                }
            }
        }
        .onChange(of: filter) { _, _ in selection.removeAll() }
    }

    private func toggle(_ id: String) { if selection.contains(id) { selection.remove(id) } else { selection.insert(id) } }

    private func perform(_ work: @escaping () async throws -> Void) {
        busy = true; error = nil
        Task {
            do { try await work(); selection.removeAll() } catch { self.error = error.localizedDescription }
            busy = false
        }
    }
}
