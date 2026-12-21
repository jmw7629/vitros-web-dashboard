import SwiftUI

/// One registry for routes, labels, icons, gradients and role access.
/// Mirrors convex/configDefaults.ts NAV_DEFAULTS and src/lib/dashboardRoutes.ts.
enum Route: String, CaseIterable, Identifiable, Hashable, Sendable {
    // Inventory
    case scanKiosk = "/scan-kiosk"
    case userDashboard = "/user-dashboard"
    case executiveDashboard = "/dashboard"
    case engineerDashboard = "/engineer-dashboard"
    case stockSummary = "/stock-summary"
    case incomingStock = "/incoming-stock"
    case reorderStockout = "/reorder-stockout"
    case transactionSearch = "/transaction-search"
    case agedInventory = "/aged-inventory"
    case wipCycleTime = "/wip-cycle-time"
    case inventoryTurnover = "/inventory-turnover"
    case inventoryAccuracy = "/inventory-accuracy"
    case analyzerAnalysis = "/analyzer-analysis"
    case abcAnalysis = "/abc-analysis"
    case kitAnalysis = "/kit-analysis"
    case sapStaging = "/sap-staging"
    case sapAnalytics = "/sap-analytics"
    case cycleCount = "/cycle-count"
    case healthHeatmap = "/health-heatmap"
    // REM
    case remDashboard = "/rem/dashboard"
    case remMorningSnapshot = "/rem/morning-snapshot"
    case remKanban = "/rem/kanban"
    case remGantt = "/rem/gantt"
    case remAnalyzers = "/rem/analyzers"
    case remVision = "/rem/vision"
    case remLvcc = "/rem/lvcc"
    case remProductionPlan = "/rem/production-plan"
    case remFieldStatus = "/rem/field-status"
    case remStaff = "/rem/staff"
    case remNotes = "/rem/notes"
    case remReports = "/rem/reports"
    // System
    case settings = "/settings"

    var id: String { rawValue }

    enum Section: String, CaseIterable, Identifiable {
        case inventory = "Inventory", rem = "REM", system = "System"
        var id: String { rawValue }
    }

    var section: Section {
        if rawValue.hasPrefix("/rem/") { return .rem }
        if self == .settings { return .system }
        return .inventory
    }

    var label: String {
        switch self {
        case .scanKiosk: return "Scan Kiosk"
        case .userDashboard: return "User Dashboard"
        case .executiveDashboard: return "Executive Dashboard"
        case .engineerDashboard: return "Engineer Dashboard"
        case .stockSummary: return "Stock Summary"
        case .incomingStock: return "Incoming Stock Intake"
        case .reorderStockout: return "Reorder / Stock-Out"
        case .transactionSearch: return "Transaction Search"
        case .agedInventory: return "Aged Inventory"
        case .wipCycleTime: return "WIP & Cycle Time"
        case .inventoryTurnover: return "Inventory Turnover"
        case .inventoryAccuracy: return "Inventory Accuracy"
        case .analyzerAnalysis: return "Analyzer Analysis"
        case .abcAnalysis: return "ABC Analysis"
        case .kitAnalysis: return "Kit Analysis"
        case .sapStaging: return "SAP Staging"
        case .sapAnalytics: return "SAP Analytics"
        case .cycleCount: return "Cycle Count"
        case .healthHeatmap: return "Health Heatmap"
        case .remDashboard: return "REM Dashboard"
        case .remMorningSnapshot: return "Morning Snapshot"
        case .remKanban: return "REM Kanban"
        case .remGantt: return "REM Gantt"
        case .remAnalyzers: return "VITROS"
        case .remVision: return "VISION"
        case .remLvcc: return "LVCC Tracker"
        case .remProductionPlan: return "Production Plan"
        case .remFieldStatus: return "Field Status"
        case .remStaff: return "Staff & Training"
        case .remNotes: return "Weekly Notes"
        case .remReports: return "REM Reports"
        case .settings: return "Settings"
        }
    }

    /// SF Symbol standing in for the web emoji icon.
    var symbol: String {
        switch self {
        case .scanKiosk: return "barcode.viewfinder"
        case .userDashboard: return "person.2.fill"
        case .executiveDashboard: return "chart.bar.xaxis"
        case .engineerDashboard: return "wrench.and.screwdriver.fill"
        case .stockSummary: return "shippingbox.fill"
        case .incomingStock: return "tray.and.arrow.down.fill"
        case .reorderStockout: return "bell.badge.fill"
        case .transactionSearch: return "magnifyingglass"
        case .agedInventory: return "hourglass"
        case .wipCycleTime: return "gearshape.2.fill"
        case .inventoryTurnover: return "arrow.triangle.2.circlepath"
        case .inventoryAccuracy: return "scope"
        case .analyzerAnalysis: return "microbe.fill"
        case .abcAnalysis: return "chart.line.uptrend.xyaxis"
        case .kitAnalysis: return "shield.lefthalf.filled"
        case .sapStaging: return "list.clipboard.fill"
        case .sapAnalytics: return "function"
        case .cycleCount: return "checkmark.circle.fill"
        case .healthHeatmap: return "map.fill"
        case .remDashboard: return "building.2.fill"
        case .remMorningSnapshot: return "sunrise.fill"
        case .remKanban: return "rectangle.split.3x1.fill"
        case .remGantt: return "chart.bar.doc.horizontal.fill"
        case .remAnalyzers: return "testtube.2"
        case .remVision: return "eye.fill"
        case .remLvcc: return "laptopcomputer"
        case .remProductionPlan: return "calendar"
        case .remFieldStatus: return "globe.americas.fill"
        case .remStaff: return "person.badge.shield.checkmark.fill"
        case .remNotes: return "note.text"
        case .remReports: return "doc.text.fill"
        case .settings: return "gearshape.fill"
        }
    }

    /// Multicolor gradient tokens mirroring Tailwind `iconBg` values from NAV_DEFAULTS.
    var gradient: BrandGradient {
        switch self {
        case .scanKiosk, .kitAnalysis: return .indigo
        case .userDashboard, .analyzerAnalysis, .remVision, .remStaff: return .violet
        case .executiveDashboard: return .skyIndigo
        case .engineerDashboard, .wipCycleTime: return .slate
        case .stockSummary, .sapStaging, .remProductionPlan: return .amber
        case .incomingStock, .sapAnalytics, .remFieldStatus: return .emerald
        case .reorderStockout, .healthHeatmap: return .red
        case .transactionSearch, .remAnalyzers: return .indigoLight
        case .agedInventory, .remMorningSnapshot: return .orange
        case .inventoryTurnover, .remDashboard, .remGantt, .remKanban: return .teal
        case .inventoryAccuracy: return .pink
        case .abcAnalysis, .remNotes, .remReports: return .sky
        case .cycleCount: return .emeraldDeep
        case .remLvcc: return .cyan
        case .settings: return .slate
        }
    }

    // MARK: Role gating (presentation only; server RBAC is the authority)

    private static let engineerBlocked: Set<Route> = [.sapStaging, .sapAnalytics]
    private static let viewerBlocked: Set<Route> = [.scanKiosk, .incomingStock, .reorderStockout, .cycleCount, .sapStaging, .remKanban, .remGantt, .remStaff, .remNotes]

    func isAccessible(by role: UserRole) -> Bool {
        switch role {
        case .superuser: return true
        case .engineer: return !Self.engineerBlocked.contains(self)
        case .viewer: return !Self.viewerBlocked.contains(self)
        }
    }

    static func defaultDashboard(for role: UserRole) -> Route {
        role == .engineer ? .engineerDashboard : .executiveDashboard
    }

    static func menu(for section: Section, role: UserRole) -> [Route] {
        allCases.filter { $0.section == section && $0.isAccessible(by: role) && !$0.isTabRoot }
    }

    /// Routes mounted directly as tabs; excluded from the "More" menu.
    var isTabRoot: Bool {
        [.scanKiosk, .executiveDashboard, .engineerDashboard, .cycleCount, .remDashboard, .settings].contains(self)
    }
}
