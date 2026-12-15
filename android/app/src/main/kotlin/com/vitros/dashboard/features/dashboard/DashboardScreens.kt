package com.vitros.dashboard.features.dashboard

import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.layout.*
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.*
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Text
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import com.vitros.dashboard.LocalInventory
import com.vitros.dashboard.LocalRem
import com.vitros.dashboard.LocalSession
import com.vitros.dashboard.design.*
import com.vitros.dashboard.domain.InventoryRules
import com.vitros.dashboard.domain.Route
import com.vitros.dashboard.domain.Transaction
import com.vitros.dashboard.features.shell.LocalNav
import com.vitros.dashboard.features.shell.MenuTile
import com.vitros.dashboard.features.shell.Screen
import com.vitros.dashboard.store.LoadPhase
import java.text.NumberFormat
import java.time.Duration
import java.time.Instant

fun Int.fmt(): String = NumberFormat.getIntegerInstance().format(this)
fun Long.fmt(): String = NumberFormat.getIntegerInstance().format(this)
fun Double.money(): String = NumberFormat.getCurrencyInstance(java.util.Locale.US).apply { maximumFractionDigits = 0 }.format(this)
fun Instant.relative(): String {
    val d = Duration.between(this, Instant.now())
    return when {
        d.toMinutes() < 1 -> "just now"
        d.toHours() < 1 -> "${d.toMinutes()}m ago"
        d.toDays() < 1 -> "${d.toHours()}h ago"
        d.toDays() < 30 -> "${d.toDays()}d ago"
        else -> java.time.format.DateTimeFormatter.ofPattern("MMM d, yyyy").withZone(java.time.ZoneId.systemDefault()).format(this)
    }
}
fun Instant.short(): String = java.time.format.DateTimeFormatter.ofPattern("MMM d, HH:mm").withZone(java.time.ZoneId.systemDefault()).format(this)
fun Instant.dateOnly(): String = java.time.format.DateTimeFormatter.ofPattern("MMM d, yyyy").withZone(java.time.ZoneId.systemDefault()).format(this)

private data class Module(val title: String, val value: String, val subtitle: String, val icon: ImageVector, val gradient: BrandGradient, val route: Route)

/** Mirrors ExecutiveDashboard.tsx: 12 KPI modules + scope toggle. */
@Composable
fun ExecutiveDashboardScreen() {
    val p = LocalPalette.current
    val nav = LocalNav.current
    val store = LocalInventory.current
    val s by store.state.collectAsStateWithLifecycle()
    var scope by remember { mutableStateOf(InventoryRules.Scope.ALL) }
    val k = remember(s, scope) { InventoryRules.kpis(s.parts, s.transactions, s.kits, s.sapRecords, scope) }
    val modules = listOf(
        Module("SKUs", k.skus.fmt(), "${k.totalUnits.fmt()} in stock", Icons.Filled.Layers, BrandGradient.BLUE, Route.STOCK_SUMMARY),
        Module("Health", "${k.healthPct}%", "${k.okCount} healthy", Icons.Filled.MonitorHeart, BrandGradient.GREEN, Route.STOCK_SUMMARY),
        Module("Stock-Outs", k.outCount.fmt(), "${k.requiredOut} Required", Icons.Filled.Cancel, BrandGradient.RED, Route.REORDER_STOCKOUT),
        Module("Reorder", k.reorderCount.fmt(), "${k.reorderUnits.fmt()} units", Icons.Filled.Warning, BrandGradient.AMBER, Route.REORDER_STOCKOUT),
        Module("Low Stock", k.lowCount.fmt(), "Below min qty", Icons.Filled.TrendingDown, BrandGradient.ORANGE, Route.REORDER_STOCKOUT),
        Module("On Plan", k.onPlanCount.fmt(), "${k.onPlanHealthPct}% OK · ${k.onPlanOut} out", Icons.Filled.VerifiedUser, BrandGradient.SKY_INDIGO, Route.STOCK_SUMMARY),
        Module("Activity", k.activity.fmt(), "${k.outTx} OUT · ${k.inTx} IN", Icons.Filled.Timeline, BrandGradient.VIOLET, Route.TRANSACTION_SEARCH),
        Module("Kits", k.kits.fmt(), "${k.kitComponents} components", Icons.Filled.Build, BrandGradient.PINK, Route.KIT_ANALYSIS),
        Module("Today", k.today.fmt(), "${k.today} scanned today", Icons.Filled.Today, BrandGradient.CYAN, Route.TRANSACTION_SEARCH),
        Module("SAP Ready", k.sapReady.fmt(), "${k.sapReady} staged", Icons.Filled.LocalShipping, BrandGradient.TEAL, Route.SAP_STAGING),
        Module("SAP Posted", k.sapPosted.fmt(), "exported", Icons.Filled.Inventory, BrandGradient.EMERALD, Route.SAP_STAGING),
        Module("SAP Errors", k.sapErrors.fmt(), if (k.sapErrors == 0) "None" else "Needs attention", Icons.Filled.Report, BrandGradient.RED, Route.SAP_STAGING),
    )
    Screen("Executive Dashboard", onRefresh = { store.load() }) {
        item { PillSegment(InventoryRules.Scope.entries, scope, { it.label }) { scope = it } }
        when (val ph = s.phase) {
            LoadPhase.Idle, LoadPhase.Loading -> item { SkeletonRows(4) }
            is LoadPhase.Failed -> item { ErrorState(ph.message) }
            LoadPhase.Loaded -> {
                items(modules.chunked(2).size) { i ->
                    Row(horizontalArrangement = Arrangement.spacedBy(Spacing.sm)) {
                        modules.chunked(2)[i].forEach { m -> KpiCard(m.title, m.value, m.subtitle, m.icon, m.gradient, Modifier.weight(1f)) { nav.navigate(m.route.path) } }
                    }
                }
                item { SectionHeader("Stock health", "Distribution by status") }
                item {
                    val parts = InventoryRules.scoped(s.parts, scope)
                    VitrosCard {
                        DonutChart(com.vitros.dashboard.domain.StockStatus.entries.map { st -> Slice(st.label, parts.count { it.status == st }.toDouble(), p.statusColor(st)) }.filter { it.value > 0 }, parts.size.fmt(), "parts")
                    }
                }
                item { SectionHeader("Recent activity") { Text("All", style = Fonts.caption, color = p.accent, modifier = Modifier.pressable { nav.navigate(Route.TRANSACTION_SEARCH.path) }) } }
                item {
                    VitrosCard(padding = 0.dp) {
                        if (s.transactions.isEmpty()) EmptyState(title = "No activity yet")
                        s.transactions.take(6).forEachIndexed { i, tx -> TransactionRow(tx) { nav.navigate("tx/${tx.id}") }; if (i < 5) HorizontalDivider(color = p.cardBorder) }
                    }
                }
            }
        }
    }
}

@Composable
fun TransactionRow(tx: Transaction, onClick: (() -> Unit)? = null) {
    val p = LocalPalette.current
    val gradient = when (tx.mode) { "OUT", "STOCKOUT" -> BrandGradient.RED; "IN", "RECEIVE" -> BrandGradient.EMERALD; "ADJUST" -> BrandGradient.AMBER; else -> BrandGradient.SLATE }
    val icon = when (tx.mode) { "OUT" -> Icons.Filled.NorthEast; "ADJUST" -> Icons.Filled.Tune; else -> Icons.Filled.SouthWest }
    Row(Modifier.fillMaxWidth().let { if (onClick != null) it.pressable(onClick) else it }.padding(horizontal = Spacing.lg, vertical = Spacing.md), verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(Spacing.md)) {
        GradientIcon(icon, gradient, 34.dp)
        Column(Modifier.weight(1f)) {
            Text(tx.partNumber, style = Fonts.mono, color = p.textPrimary)
            Text(tx.description.ifEmpty { tx.mode }, style = Fonts.caption, color = p.textMuted, maxLines = 1, overflow = TextOverflow.Ellipsis)
        }
        Column(horizontalAlignment = Alignment.End) {
            Text("${if (tx.mode == "OUT") "−" else "+"}${tx.qty}", style = Fonts.mono, color = gradient.start)
            Text(tx.timestamp.relative(), style = Fonts.caption, color = p.textMuted)
        }
    }
}

@Composable
fun EngineerDashboardScreen() {
    val p = LocalPalette.current
    val nav = LocalNav.current
    val store = LocalInventory.current
    val remStore = LocalRem.current
    val s by store.state.collectAsStateWithLifecycle()
    val r by remStore.state.collectAsStateWithLifecycle()
    val auth by LocalSession.current.state.collectAsStateWithLifecycle()
    val name = auth.user?.name
    val mine = if (name.isNullOrBlank()) s.transactions else s.transactions.filter { it.user.contains(name, true) }
    val k = InventoryRules.kpis(s.parts, s.transactions, s.kits, s.sapRecords, InventoryRules.Scope.ALL)
    Screen("Engineer Dashboard", onRefresh = { store.load(); remStore.load() }) {
        item { Text("Welcome, ${name ?: "Engineer"}", style = Fonts.title, color = p.textPrimary) }
        item { SectionHeader("Quick actions") }
        val quick = listOf(Route.SCAN_KIOSK, Route.CYCLE_COUNT, Route.STOCK_SUMMARY, Route.REM_KANBAN, Route.INCOMING_STOCK, Route.REM_ANALYZERS).filter { it.isAccessible(auth.role) }
        items(quick.chunked(2)) { row -> Row(horizontalArrangement = Arrangement.spacedBy(Spacing.sm)) { row.forEach { rt -> Box(Modifier.weight(1f)) { MenuTile(rt) { nav.navigate(rt.path) } } } } }
        item { SectionHeader("Today") }
        item {
            Column(verticalArrangement = Arrangement.spacedBy(Spacing.sm)) {
                Row(horizontalArrangement = Arrangement.spacedBy(Spacing.sm)) {
                    KpiCard("Scans today", k.today.fmt(), "${k.outTx} OUT · ${k.inTx} IN", Icons.Filled.QrCodeScanner, BrandGradient.INDIGO, Modifier.weight(1f))
                    KpiCard("WIP analyzers", r.wip.size.fmt(), "${r.wip.count { it.isOverSla }} over SLA", Icons.Filled.Settings, BrandGradient.TEAL, Modifier.weight(1f))
                }
                Row(horizontalArrangement = Arrangement.spacedBy(Spacing.sm)) {
                    KpiCard("Stock-outs", k.outCount.fmt(), "${k.requiredOut} Required", Icons.Filled.Cancel, BrandGradient.RED, Modifier.weight(1f))
                    KpiCard("Low stock", k.lowCount.fmt(), "Below min qty", Icons.Filled.TrendingDown, BrandGradient.AMBER, Modifier.weight(1f))
                }
            }
        }
        item { SectionHeader("My recent activity") }
        item {
            VitrosCard(padding = 0.dp) {
                if (mine.isEmpty()) EmptyState(Icons.Filled.History, "No activity yet", "Scans you perform appear here.")
                mine.take(8).forEach { tx -> TransactionRow(tx) { nav.navigate("tx/${tx.id}") }; HorizontalDivider(color = p.cardBorder) }
            }
        }
    }
}
