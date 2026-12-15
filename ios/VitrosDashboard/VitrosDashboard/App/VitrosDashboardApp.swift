import SwiftUI

@main
struct VitrosDashboardApp: App {
    @State private var container = AppContainer()

    var body: some Scene {
        WindowGroup {
            RootView()
                .environment(container.session)
                .environment(container.theme)
                .environment(container.inventory)
                .environment(container.rem)
                .preferredColorScheme(container.theme.mode.colorScheme)
                .tint(container.theme.palette.accent)
                .task { await container.session.restore() }
        }
    }
}

/// Routes between first-run configuration, sign-in and the authenticated shell.
struct RootView: View {
    @Environment(AuthSession.self) private var session
    @Environment(ThemeStore.self) private var theme

    var body: some View {
        Group {
            if session.isRestoring {
                SplashView()
            } else if !session.isConfigured {
                DeploymentSetupView()
            } else if !session.isAuthenticated {
                RoleLoginView()
            } else {
                RootShellView()
                    .transition(.opacity.combined(with: .scale(scale: 0.98)))
            }
        }
        .animation(.snappy(duration: 0.35), value: session.isAuthenticated)
        .animation(.snappy(duration: 0.35), value: session.isRestoring)
        .background(theme.palette.pageBg.ignoresSafeArea())
    }
}

struct SplashView: View {
    @Environment(ThemeStore.self) private var theme
    var body: some View {
        VStack(spacing: Spacing.lg) {
            BrandMark(size: 88)
            Text("VITROS").font(Fonts.display).tracking(6).foregroundStyle(theme.palette.textPrimary)
            ProgressView().tint(theme.palette.accent)
        }
        .frame(maxWidth: .infinity, maxHeight: .infinity)
        .background(theme.palette.pageBg.ignoresSafeArea())
    }
}

/// Multicolor brand mark: four stacked gradient tiles, one per product line.
struct BrandMark: View {
    var size: CGFloat = 64
    var body: some View {
        let tile = size * 0.46
        let grid = [GridItem(.fixed(tile), spacing: size * 0.08), GridItem(.fixed(tile), spacing: size * 0.08)]
        LazyVGrid(columns: grid, spacing: size * 0.08) {
            ForEach(Array([BrandGradient.indigo, .teal, .amber, .pink].enumerated()), id: \.offset) { _, g in
                RoundedRectangle(cornerRadius: tile * 0.3, style: .continuous)
                    .fill(g.linear)
                    .frame(width: tile, height: tile)
                    .shadow(color: g.end.opacity(0.4), radius: 6, y: 3)
            }
        }
        .frame(width: size, height: size)
        .accessibilityLabel("VITROS")
    }
}
