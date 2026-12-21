import SwiftUI

/// Page wrapper: palette background, pull-to-refresh, consistent horizontal gutters.
struct ScreenScaffold<Content: View>: View {
    @Environment(ThemeStore.self) private var theme
    let title: String
    var refresh: (() async -> Void)? = nil
    @ViewBuilder var content: () -> Content

    var body: some View {
        ScrollView {
            LazyVStack(alignment: .leading, spacing: Spacing.lg) { content() }
                .padding(.horizontal, Spacing.lg)
                .padding(.vertical, Spacing.md)
        }
        .scrollIndicators(.hidden)
        .background(theme.palette.pageBg.ignoresSafeArea())
        .navigationTitle(title)
        .navigationBarTitleDisplayMode(.large)
        .refreshable { await refresh?() }
    }
}

/// Segmented pill control used for scope/filter toggles.
struct PillSegment<T: Hashable & Identifiable>: View {
    @Environment(ThemeStore.self) private var theme
    let options: [T]
    @Binding var selection: T
    let label: (T) -> String

    var body: some View {
        HStack(spacing: 4) {
            ForEach(options) { option in
                Button {
                    withAnimation(.snappy(duration: 0.25)) { selection = option }
                } label: {
                    Text(label(option))
                        .font(Fonts.caption)
                        .padding(.horizontal, 10).padding(.vertical, 6)
                        .frame(maxWidth: .infinity)
                        .background {
                            if selection == option {
                                Capsule().fill(theme.palette.accent).matchedGeometryEffect(id: "pill", in: ns)
                            }
                        }
                        .foregroundStyle(selection == option ? .white : theme.palette.textSecondary)
                }
                .buttonStyle(.plain)
            }
        }
        .padding(3)
        .background(Capsule().fill(theme.palette.inputBg))
    }

    @Namespace private var ns
}

struct MetricRow: View {
    @Environment(ThemeStore.self) private var theme
    let label: String
    let value: String
    var color: Color? = nil
    var body: some View {
        HStack {
            Text(label).font(Fonts.label).foregroundStyle(theme.palette.textSecondary)
            Spacer()
            Text(value).font(Fonts.mono).foregroundStyle(color ?? theme.palette.textPrimary)
        }
    }
}
