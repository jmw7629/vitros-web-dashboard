import SwiftUI

/// Tab shell mirroring src/components/BottomNav.tsx (Scan · Dashboard · Count · REM · More).
struct RootShellView: View {
    @Environment(AuthSession.self) private var session
    @Environment(ThemeStore.self) private var theme
    @Environment(InventoryStore.self) private var inventory
    @Environment(RemStore.self) private var rem
    @State private var tab: Tab = .dashboard

    enum Tab: Hashable { case scan, dashboard, count, rem, more }

    var body: some View {
        TabView(selection: $tab) {
            if Route.scanKiosk.isAccessible(by: session.role) {
                NavigationStack { ScanKioskView() }
                    .tabItem { Label("Scan", systemImage: "barcode.viewfinder") }.tag(Tab.scan)
            }
            NavigationStack { RouteDestination(route: Route.defaultDashboard(for: session.role)) }
                .tabItem { Label("Dashboard", systemImage: "chart.bar.xaxis") }.tag(Tab.dashboard)
            if Route.cycleCount.isAccessible(by: session.role) {
                NavigationStack { CycleCountView() }
                    .tabItem { Label("Count", systemImage: "checkmark.circle.fill") }.tag(Tab.count)
            }
            NavigationStack { RemDashboardView() }
                .tabItem { Label("REM", systemImage: "building.2.fill") }.tag(Tab.rem)
            NavigationStack { MoreMenuView() }
                .tabItem { Label("More", systemImage: "square.grid.2x2.fill") }.tag(Tab.more)
        }
        .toolbarBackground(theme.palette.navBg, for: .tabBar)
        .toolbarBackground(.visible, for: .tabBar)
        .task { await inventory.load(); await rem.load() }
    }
}

/// Resolves a Route to its screen. One switch, one registry.
struct RouteDestination: View {
    let route: Route

    var body: some View {
        switch route {
        case .scanKiosk: ScanKioskView()
        case .userDashboard, .engineerDashboard: EngineerDashboardView()
        case .executiveDashboard: ExecutiveDashboardView()
        case .stockSummary: StockSummaryView()
        case .incomingStock: IncomingStockView()
        case .reorderStockout: ReorderStockoutView()
        case .transactionSearch: TransactionSearchView()
        case .agedInventory: AgedInventoryView()
        case .wipCycleTime: WipCycleTimeView()
        case .inventoryTurnover: InventoryTurnoverView()
        case .inventoryAccuracy: InventoryAccuracyView()
        case .analyzerAnalysis: AnalyzerAnalysisView()
        case .abcAnalysis: AbcAnalysisView()
        case .kitAnalysis: KitAnalysisView()
        case .sapStaging: SapStagingView()
        case .sapAnalytics: SapAnalyticsView()
        case .cycleCount: CycleCountView()
        case .healthHeatmap: HealthHeatmapView()
        case .remDashboard: RemDashboardView()
        case .remMorningSnapshot: MorningSnapshotView()
        case .remKanban: RemKanbanView()
        case .remGantt: RemGanttView()
        case .remAnalyzers: RemAnalyzersView(kind: .analyzer)
        case .remVision: RemAnalyzersView(kind: .vision)
        case .remLvcc: LvccTrackerView()
        case .remProductionPlan: ProductionPlanView()
        case .remFieldStatus: FieldStatusView()
        case .remStaff: StaffTrainingView()
        case .remNotes: WeeklyNotesView()
        case .remReports: RemReportsView()
        case .settings: SettingsView()
        }
    }
}

/// Sidebar equivalent: grouped multicolor tiles for every route the role may open.
struct MoreMenuView: View {
    @Environment(AuthSession.self) private var session
    @Environment(ThemeStore.self) private var theme
    @State private var query = ""

    private var sections: [(Route.Section, [Route])] {
        Route.Section.allCases.compactMap { section in
            let routes = Route.menu(for: section, role: session.role).filter { query.isEmpty || $0.label.localizedCaseInsensitiveContains(query) }
            return routes.isEmpty ? nil : (section, routes)
        }
    }

    var body: some View {
        ScreenScaffold(title: "Menu") {
            HStack(spacing: Spacing.md) {
                GradientIcon(symbol: session.role == .superuser ? "crown.fill" : "person.fill", gradient: session.role == .superuser ? .amber : .indigo, size: 44)
                VStack(alignment: .leading, spacing: 2) {
                    Text(session.user?.name ?? session.role.title).font(Fonts.heading).foregroundStyle(theme.palette.textPrimary)
                    Text(session.role.title).font(Fonts.caption).foregroundStyle(theme.palette.textMuted)
                }
                Spacer()
                NavigationLink { SettingsView() } label: { GradientIcon(symbol: "gearshape.fill", gradient: .slate, size: 36) }
            }
            ForEach(sections, id: \.0) { section, routes in
                VStack(alignment: .leading, spacing: Spacing.sm) {
                    SectionHeader(section.rawValue)
                    LazyVGrid(columns: [GridItem(.adaptive(minimum: 150), spacing: Spacing.sm)], spacing: Spacing.sm) {
                        ForEach(routes) { route in
                            NavigationLink { RouteDestination(route: route) } label: { MenuTile(route: route) }
                                .buttonStyle(PressableStyle())
                        }
                    }
                }
            }
        }
        .searchable(text: $query, prompt: "Find a module")
    }
}

struct MenuTile: View {
    @Environment(ThemeStore.self) private var theme
    let route: Route
    var body: some View {
        HStack(spacing: Spacing.md) {
            GradientIcon(symbol: route.symbol, gradient: route.gradient, size: 36)
            Text(route.label).font(Fonts.label).foregroundStyle(theme.palette.textPrimary).lineLimit(2).multilineTextAlignment(.leading)
            Spacer(minLength: 0)
        }
        .padding(Spacing.md)
        .frame(maxWidth: .infinity, minHeight: 64, alignment: .leading)
        .background(RoundedRectangle(cornerRadius: Spacing.radius, style: .continuous).fill(theme.palette.cardBg))
        .overlay(RoundedRectangle(cornerRadius: Spacing.radius, style: .continuous).strokeBorder(theme.palette.cardBorder))
    }
}

/// Tactile press: scale + dim, spring return.
struct PressableStyle: ButtonStyle {
    func makeBody(configuration: Configuration) -> some View {
        configuration.label
            .scaleEffect(configuration.isPressed ? 0.97 : 1)
            .opacity(configuration.isPressed ? 0.85 : 1)
            .animation(.spring(duration: 0.25, bounce: 0.3), value: configuration.isPressed)
    }
}
