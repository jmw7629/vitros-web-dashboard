import SwiftUI

struct LoadingState: View {
    @Environment(ThemeStore.self) private var theme
    var message = "Loading…"
    var body: some View {
        VStack(spacing: Spacing.md) {
            ProgressView().controlSize(.large).tint(theme.palette.accent)
            Text(message).font(Fonts.label).foregroundStyle(theme.palette.textSecondary)
        }
        .frame(maxWidth: .infinity, minHeight: 240)
    }
}

struct EmptyState: View {
    @Environment(ThemeStore.self) private var theme
    let symbol: String
    let title: String
    var message: String? = nil
    var body: some View {
        VStack(spacing: Spacing.sm) {
            Image(systemName: symbol).font(.system(size: 36, weight: .light)).foregroundStyle(theme.palette.textMuted)
            Text(title).font(Fonts.heading).foregroundStyle(theme.palette.textPrimary)
            if let message { Text(message).font(Fonts.caption).foregroundStyle(theme.palette.textSecondary).multilineTextAlignment(.center) }
        }
        .padding(Spacing.xl)
        .frame(maxWidth: .infinity, minHeight: 200)
    }
}

struct ErrorState: View {
    @Environment(ThemeStore.self) private var theme
    let message: String
    var retry: (() -> Void)? = nil
    var body: some View {
        VStack(spacing: Spacing.md) {
            Image(systemName: "exclamationmark.triangle.fill").font(.system(size: 32)).foregroundStyle(theme.palette.statusLow)
            Text("Something went wrong").font(Fonts.heading).foregroundStyle(theme.palette.textPrimary)
            Text(message).font(Fonts.caption).foregroundStyle(theme.palette.textSecondary).multilineTextAlignment(.center)
            if let retry {
                Button("Retry", action: retry).buttonStyle(.borderedProminent).tint(theme.palette.accent)
            }
        }
        .padding(Spacing.xl)
        .frame(maxWidth: .infinity, minHeight: 220)
    }
}

/// Skeleton shimmer rows for list-style loading.
struct SkeletonRows: View {
    @Environment(ThemeStore.self) private var theme
    var count = 6
    @State private var phase: CGFloat = -1
    var body: some View {
        VStack(spacing: Spacing.sm) {
            ForEach(0..<count, id: \.self) { _ in
                RoundedRectangle(cornerRadius: Spacing.radiusSmall)
                    .fill(theme.palette.cardBg)
                    .frame(height: 56)
                    .overlay {
                        LinearGradient(colors: [.clear, theme.palette.cardBorder.opacity(0.8), .clear], startPoint: .leading, endPoint: .trailing)
                            .offset(x: phase * 300)
                            .mask(RoundedRectangle(cornerRadius: Spacing.radiusSmall))
                    }
            }
        }
        .onAppear { withAnimation(.linear(duration: 1.2).repeatForever(autoreverses: false)) { phase = 1 } }
        .accessibilityLabel("Loading")
    }
}
