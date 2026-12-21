package com.vitros.dashboard.domain

import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.*
import androidx.compose.material.icons.outlined.*
import androidx.compose.ui.graphics.vector.ImageVector
import com.vitros.dashboard.core.auth.UserRole
import com.vitros.dashboard.design.BrandGradient

/** One registry for routes, labels, icons, gradients and role access (mirrors configDefaults + dashboardRoutes). */
enum class Route(val path: String, val label: String, val icon: ImageVector, val gradient: BrandGradient) {
    SCAN_KIOSK("/scan-kiosk", "Scan Kiosk", Icons.Filled.QrCodeScanner, BrandGradient.INDIGO),
    USER_DASHBOARD("/user-dashboard", "User Dashboard", Icons.Filled.Groups, BrandGradient.VIOLET),
    EXECUTIVE_DASHBOARD("/dashboard", "Executive Dashboard", Icons.Filled.BarChart, BrandGradient.SKY_INDIGO),
    ENGINEER_DASHBOARD("/engineer-dashboard", "Engineer Dashboard", Icons.Filled.Handyman, BrandGradient.SLATE),
    STOCK_SUMMARY("/stock-summary", "Stock Summary", Icons.Filled.Inventory2, BrandGradient.AMBER),
    INCOMING_STOCK("/incoming-stock", "Incoming Stock Intake", Icons.Filled.MoveToInbox, BrandGradient.EMERALD),
    REORDER_STOCKOUT("/reorder-stockout", "Reorder / Stock-Out", Icons.Filled.NotificationsActive, BrandGradient.RED),
    TRANSACTION_SEARCH("/transaction-search", "Transaction Search", Icons.Filled.Search, BrandGradient.INDIGO_LIGHT),
    AGED_INVENTORY("/aged-inventory", "Aged Inventory", Icons.Filled.HourglassBottom, BrandGradient.ORANGE),
    WIP_CYCLE_TIME("/wip-cycle-time", "WIP & Cycle Time", Icons.Filled.Settings, BrandGradient.SLATE),
    INVENTORY_TURNOVER("/inventory-turnover", "Inventory Turnover", Icons.Filled.Autorenew, BrandGradient.TEAL),
    INVENTORY_ACCURACY("/inventory-accuracy", "Inventory Accuracy", Icons.Filled.TrackChanges, BrandGradient.PINK),
    ANALYZER_ANALYSIS("/analyzer-analysis", "Analyzer Analysis", Icons.Filled.Biotech, BrandGradient.VIOLET),
    ABC_ANALYSIS("/abc-analysis", "ABC Analysis", Icons.Filled.ShowChart, BrandGradient.SKY),
    KIT_ANALYSIS("/kit-analysis", "Kit Analysis", Icons.Filled.Shield, BrandGradient.INDIGO),
    SAP_STAGING("/sap-staging", "SAP Staging", Icons.Filled.Assignment, BrandGradient.AMBER),
    SAP_ANALYTICS("/sap-analytics", "SAP Analytics", Icons.Filled.Functions, BrandGradient.EMERALD),
    CYCLE_COUNT("/cycle-count", "Cycle Count", Icons.Filled.CheckCircle, BrandGradient.EMERALD_DEEP),
    HEALTH_HEATMAP("/health-heatmap", "Health Heatmap", Icons.Filled.Map, BrandGradient.RED),
    REM_DASHBOARD("/rem/dashboard", "REM Dashboard", Icons.Filled.Factory, BrandGradient.TEAL),
    REM_MORNING("/rem/morning-snapshot", "Morning Snapshot", Icons.Filled.WbTwilight, BrandGradient.ORANGE),
    REM_KANBAN("/rem/kanban", "REM Kanban", Icons.Filled.ViewKanban, BrandGradient.TEAL),
    REM_GANTT("/rem/gantt", "REM Gantt", Icons.Filled.ViewTimeline, BrandGradient.TEAL),
    REM_ANALYZERS("/rem/analyzers", "VITROS", Icons.Filled.Science, BrandGradient.INDIGO_LIGHT),
    REM_VISION("/rem/vision", "VISION", Icons.Filled.Visibility, BrandGradient.VIOLET),
    REM_LVCC("/rem/lvcc", "LVCC Tracker", Icons.Filled.Computer, BrandGradient.CYAN),
    REM_PRODUCTION_PLAN("/rem/production-plan", "Production Plan", Icons.Filled.CalendarMonth, BrandGradient.AMBER),
    REM_FIELD_STATUS("/rem/field-status", "Field Status", Icons.Filled.Public, BrandGradient.EMERALD),
    REM_STAFF("/rem/staff", "Staff & Training", Icons.Filled.Engineering, BrandGradient.VIOLET),
    REM_NOTES("/rem/notes", "Weekly Notes", Icons.Filled.StickyNote2, BrandGradient.SKY),
    REM_REPORTS("/rem/reports", "REM Reports", Icons.Filled.Description, BrandGradient.SKY),
    SETTINGS("/settings", "Settings", Icons.Filled.Settings, BrandGradient.SLATE);

    enum class Section(val title: String) { INVENTORY("Inventory"), REM("REM"), SYSTEM("System") }

    val section: Section get() = when {
        path.startsWith("/rem/") -> Section.REM
        this == SETTINGS -> Section.SYSTEM
        else -> Section.INVENTORY
    }

    /** Presentation-only gating; server RBAC is the authority. */
    fun isAccessible(role: UserRole): Boolean = when (role) {
        UserRole.SUPERUSER -> true
        UserRole.ENGINEER -> this !in engineerBlocked
        UserRole.VIEWER -> this !in viewerBlocked
    }

    val isTabRoot get() = this in setOf(SCAN_KIOSK, EXECUTIVE_DASHBOARD, ENGINEER_DASHBOARD, CYCLE_COUNT, REM_DASHBOARD, SETTINGS)

    companion object {
        private val engineerBlocked = setOf(SAP_STAGING, SAP_ANALYTICS)
        private val viewerBlocked = setOf(SCAN_KIOSK, INCOMING_STOCK, REORDER_STOCKOUT, CYCLE_COUNT, SAP_STAGING, REM_KANBAN, REM_GANTT, REM_STAFF, REM_NOTES)
        fun defaultDashboard(role: UserRole) = if (role == UserRole.ENGINEER) ENGINEER_DASHBOARD else EXECUTIVE_DASHBOARD
        fun menu(section: Section, role: UserRole) = entries.filter { it.section == section && it.isAccessible(role) && !it.isTabRoot }
        fun byPath(path: String) = entries.firstOrNull { it.path == path }
    }
}
