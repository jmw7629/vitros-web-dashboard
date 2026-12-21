package com.vitros.dashboard.features.shell

import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.grid.GridCells
import androidx.compose.foundation.lazy.grid.LazyVerticalGrid
import androidx.compose.foundation.lazy.grid.items
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.ArrowBack
import androidx.compose.material.icons.filled.*
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import androidx.navigation.NavHostController
import androidx.navigation.compose.NavHost
import androidx.navigation.compose.composable
import androidx.navigation.compose.currentBackStackEntryAsState
import androidx.navigation.compose.rememberNavController
import kotlinx.coroutines.launch
import com.vitros.dashboard.LocalInventory
import com.vitros.dashboard.LocalRem
import com.vitros.dashboard.LocalSession
import com.vitros.dashboard.core.auth.UserRole
import com.vitros.dashboard.design.*
import com.vitros.dashboard.domain.Route
import com.vitros.dashboard.features.dashboard.EngineerDashboardScreen
import com.vitros.dashboard.features.dashboard.ExecutiveDashboardScreen
import com.vitros.dashboard.features.inventory.*
import com.vitros.dashboard.features.rem.*
import com.vitros.dashboard.features.scan.ScanKioskScreen
import com.vitros.dashboard.features.settings.SettingsScreen

val LocalNav = staticCompositionLocalOf<NavHostController> { error("No nav") }

private data class Tab(val route: Route, val label: String)

/** Tab shell mirroring src/components/BottomNav.tsx (Scan · Dashboard · Count · REM · More). */
@Composable
fun RootShell() {
    val p = LocalPalette.current
    val session = LocalSession.current
    val inventory = LocalInventory.current
    val rem = LocalRem.current
    val auth by session.state.collectAsStateWithLifecycle()
    val nav = rememberNavController()
    val backStack by nav.currentBackStackEntryAsState()
    val current = backStack?.destination?.route

    LaunchedEffect(Unit) { inventory.load(); rem.load() }

    val dashboard = Route.defaultDashboard(auth.role)
    val tabs = listOfNotNull(
        Tab(Route.SCAN_KIOSK, "Scan").takeIf { Route.SCAN_KIOSK.isAccessible(auth.role) },
        Tab(dashboard, "Dashboard"),
        Tab(Route.CYCLE_COUNT, "Count").takeIf { Route.CYCLE_COUNT.isAccessible(auth.role) },
        Tab(Route.REM_DASHBOARD, "REM"),
        Tab(Route.SETTINGS, "More"),
    )
    val isTabLevel = current == "menu" || tabs.any { it.route.path == current } || current?.startsWith("menu") == true

    CompositionLocalProvider(LocalNav provides nav) {
        Scaffold(
            containerColor = p.pageBg,
            bottomBar = {
                NavigationBar(containerColor = p.navBg, tonalElevation = 0.dp) {
                    tabs.forEach { tab ->
                        val target = if (tab.route == Route.SETTINGS) "menu" else tab.route.path
                        val selected = if (tab.route == Route.SETTINGS) (current == "menu" || current == Route.SETTINGS.path) else current == tab.route.path
                        NavigationBarItem(
                            selected = selected,
                            onClick = { nav.navigate(target) { popUpTo(dashboard.path) { saveState = true }; launchSingleTop = true; restoreState = true } },
                            icon = { Icon(if (tab.route == Route.SETTINGS) Icons.Filled.GridView else tab.route.icon, null) },
                            label = { Text(tab.label, style = Fonts.caption) },
                            colors = NavigationBarItemDefaults.colors(selectedIconColor = p.accent, selectedTextColor = p.accent, indicatorColor = p.accent.copy(alpha = 0.15f), unselectedIconColor = p.textMuted, unselectedTextColor = p.textMuted),
                        )
                    }
                }
            },
        ) { inner ->
            NavHost(nav, startDestination = dashboard.path, modifier = Modifier.padding(inner).background(p.pageBg)) {
                composable("menu") { MoreMenuScreen() }
                Route.entries.forEach { route -> composable(route.path) { RouteDestination(route, isTabLevel = tabs.any { it.route == route }) } }
                composable("part/{number}") { entry -> PartDetailScreen(entry.arguments?.getString("number") ?: "") }
                composable("analyzer/{id}") { entry -> AnalyzerDetailScreen(entry.arguments?.getString("id") ?: "") }
                composable("kit/{id}") { entry -> KitDetailScreen(entry.arguments?.getString("id") ?: "") }
                composable("tx/{id}") { entry -> TransactionDetailScreen(entry.arguments?.getString("id") ?: "") }
            }
        }
    }
}

/** One switch, one registry. */
@Composable
fun RouteDestination(route: Route, isTabLevel: Boolean) {
    when (route) {
        Route.SCAN_KIOSK -> ScanKioskScreen()
        Route.USER_DASHBOARD, Route.ENGINEER_DASHBOARD -> EngineerDashboardScreen()
        Route.EXECUTIVE_DASHBOARD -> ExecutiveDashboardScreen()
        Route.STOCK_SUMMARY -> StockSummaryScreen()
        Route.INCOMING_STOCK -> IncomingStockScreen()
        Route.REORDER_STOCKOUT -> ReorderStockoutScreen()
        Route.TRANSACTION_SEARCH -> TransactionSearchScreen()
        Route.AGED_INVENTORY -> AgedInventoryScreen()
        Route.WIP_CYCLE_TIME -> WipCycleTimeScreen()
        Route.INVENTORY_TURNOVER -> InventoryTurnoverScreen()
        Route.INVENTORY_ACCURACY -> InventoryAccuracyScreen()
        Route.ANALYZER_ANALYSIS -> AnalyzerAnalysisScreen()
        Route.ABC_ANALYSIS -> AbcAnalysisScreen()
        Route.KIT_ANALYSIS -> KitAnalysisScreen()
        Route.SAP_STAGING -> SapStagingScreen()
        Route.SAP_ANALYTICS -> SapAnalyticsScreen()
        Route.CYCLE_COUNT -> CycleCountScreen()
        Route.HEALTH_HEATMAP -> HealthHeatmapScreen()
        Route.REM_DASHBOARD -> RemDashboardScreen()
        Route.REM_MORNING -> MorningSnapshotScreen()
        Route.REM_KANBAN -> RemKanbanScreen()
        Route.REM_GANTT -> RemGanttScreen()
        Route.REM_ANALYZERS -> RemAnalyzersScreen(com.vitros.dashboard.domain.RemKind.ANALYZER)
        Route.REM_VISION -> RemAnalyzersScreen(com.vitros.dashboard.domain.RemKind.VISION)
        Route.REM_LVCC -> LvccTrackerScreen()
        Route.REM_PRODUCTION_PLAN -> ProductionPlanScreen()
        Route.REM_FIELD_STATUS -> FieldStatusScreen()
        Route.REM_STAFF -> StaffTrainingScreen()
        Route.REM_NOTES -> WeeklyNotesScreen()
        Route.REM_REPORTS -> RemReportsScreen()
        Route.SETTINGS -> SettingsScreen()
    }
}

/** Page wrapper: top bar with back affordance, palette background, lazy column with gutters. */
@OptIn(androidx.compose.material3.ExperimentalMaterial3Api::class)
@Composable
fun Screen(title: String, onRefresh: (suspend () -> Unit)? = null, actions: @Composable RowScope.() -> Unit = {}, content: androidx.compose.foundation.lazy.LazyListScope.() -> Unit) {
    val p = LocalPalette.current
    val nav = LocalNav.current
    val scope = rememberCoroutineScope()
    var refreshing by remember { mutableStateOf(false) }
    Column(Modifier.fillMaxSize()) {
        TopAppBar(
            title = { Text(title, style = Fonts.title, color = p.textPrimary, maxLines = 1, overflow = TextOverflow.Ellipsis) },
            navigationIcon = { if (nav.previousBackStackEntry != null) IconButton({ nav.popBackStack() }) { Icon(Icons.AutoMirrored.Filled.ArrowBack, "Back", tint = p.textPrimary) } },
            actions = {
                actions()
                if (onRefresh != null) IconButton(onClick = { scope.launch { refreshing = true; onRefresh(); refreshing = false } }, enabled = !refreshing) {
                    if (refreshing) CircularProgressIndicator(Modifier.size(18.dp), strokeWidth = 2.dp, color = p.accent) else Icon(Icons.Filled.Refresh, "Refresh", tint = p.textSecondary)
                }
            },
            colors = TopAppBarDefaults.topAppBarColors(containerColor = p.pageBg),
        )
        LazyColumn(Modifier.fillMaxSize(), contentPadding = PaddingValues(horizontal = Spacing.lg, vertical = Spacing.md), verticalArrangement = Arrangement.spacedBy(Spacing.lg), content = content)
    }
}

@Composable
fun MenuTile(route: Route, onClick: () -> Unit) {
    val p = LocalPalette.current
    VitrosCard(padding = Spacing.md, onClick = onClick) {
        Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(Spacing.md), modifier = Modifier.heightIn(min = 40.dp)) {
            GradientIcon(route.icon, route.gradient, 36.dp)
            Text(route.label, style = Fonts.label, color = p.textPrimary, maxLines = 2, overflow = TextOverflow.Ellipsis)
        }
    }
}

/** Sidebar equivalent: grouped multicolor tiles for every route the role may open. */
@Composable
fun MoreMenuScreen() {
    val p = LocalPalette.current
    val nav = LocalNav.current
    val auth by LocalSession.current.state.collectAsStateWithLifecycle()
    var query by remember { mutableStateOf("") }
    Screen("Menu") {
        item {
            Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(Spacing.md)) {
                GradientIcon(if (auth.role == UserRole.SUPERUSER) Icons.Filled.WorkspacePremium else Icons.Filled.Person, if (auth.role == UserRole.SUPERUSER) BrandGradient.AMBER else BrandGradient.INDIGO, 44.dp)
                Column(Modifier.weight(1f)) { Text(auth.user?.name ?: auth.role.title, style = Fonts.heading, color = p.textPrimary); Text(auth.role.title, style = Fonts.caption, color = p.textMuted) }
                GradientIcon(Icons.Filled.Settings, BrandGradient.SLATE, 36.dp, Modifier.pressable { nav.navigate(Route.SETTINGS.path) })
            }
        }
        item {
            OutlinedTextField(query, { query = it }, Modifier.fillMaxWidth(), placeholder = { Text("Find a module", color = p.textMuted) }, singleLine = true,
                leadingIcon = { Icon(Icons.Filled.Search, null, tint = p.textMuted) },
                colors = OutlinedTextFieldDefaults.colors(focusedContainerColor = p.inputBg, unfocusedContainerColor = p.inputBg, focusedBorderColor = p.accent, unfocusedBorderColor = p.cardBorder, focusedTextColor = p.textPrimary, unfocusedTextColor = p.textPrimary))
        }
        Route.Section.entries.forEach { section ->
            val routes = Route.menu(section, auth.role).filter { query.isBlank() || it.label.contains(query, true) }
            if (routes.isNotEmpty()) {
                item { SectionHeader(section.title) }
                item {
                    LazyVerticalGrid(GridCells.Fixed(2), Modifier.heightIn(max = 2000.dp), horizontalArrangement = Arrangement.spacedBy(Spacing.sm), verticalArrangement = Arrangement.spacedBy(Spacing.sm), userScrollEnabled = false) {
                        items(routes) { r -> MenuTile(r) { nav.navigate(r.path) } }
                    }
                }
            }
        }
    }
}
