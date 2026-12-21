package com.vitros.dashboard.features.inventory

import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.*
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import com.vitros.dashboard.LocalInventory
import com.vitros.dashboard.design.*
import com.vitros.dashboard.domain.Part
import com.vitros.dashboard.domain.StockStatus
import com.vitros.dashboard.features.dashboard.*
import com.vitros.dashboard.features.shell.LocalNav
import com.vitros.dashboard.features.shell.Screen
import com.vitros.dashboard.store.LoadPhase

@Composable
fun SearchField(value: String, onChange: (String) -> Unit, placeholder: String) {
    val p = LocalPalette.current
    OutlinedTextField(value, onChange, Modifier.fillMaxWidth(), placeholder = { Text(placeholder, color = p.textMuted) }, singleLine = true,
        leadingIcon = { Icon(Icons.Filled.Search, null, tint = p.textMuted) },
        trailingIcon = { if (value.isNotEmpty()) IconButton({ onChange("") }) { Icon(Icons.Filled.Close, "Clear", tint = p.textMuted) } },
        shape = RoundedCornerShape(Spacing.radiusSmall),
        colors = OutlinedTextFieldDefaults.colors(focusedContainerColor = p.inputBg, unfocusedContainerColor = p.inputBg, focusedBorderColor = p.accent, unfocusedBorderColor = p.cardBorder, focusedTextColor = p.textPrimary, unfocusedTextColor = p.textPrimary))
}

@Composable
fun PartRow(part: Part, onClick: () -> Unit) {
    val p = LocalPalette.current
    VitrosCard(padding = Spacing.md, onClick = onClick) {
        Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(Spacing.md)) {
            Box(Modifier.width(4.dp).height(40.dp).clip(RoundedCornerShape(2.dp)).background(p.statusColor(part.status)))
            Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(3.dp)) {
                Row(horizontalArrangement = Arrangement.spacedBy(6.dp), verticalAlignment = Alignment.CenterVertically) {
                    Text(part.partNumber, style = Fonts.mono, color = p.textPrimary)
                    if (part.onPlan) TagPill("SP", p.accent)
                }
                Text(part.description, style = Fonts.caption, color = p.textMuted, maxLines = 1, overflow = TextOverflow.Ellipsis)
                if (part.binLocation.isNotEmpty()) Text(part.binLocation, style = Fonts.caption, color = p.textMuted)
            }
            Column(horizontalAlignment = Alignment.End, verticalArrangement = Arrangement.spacedBy(4.dp)) {
                Text(part.qoh.fmt(), style = Fonts.kpi, color = p.textPrimary)
                Text("min ${part.minQty} · max ${part.maxQty}", style = Fonts.caption, color = p.textMuted)
                StatusBadge(part.status)
            }
        }
    }
}

private enum class StatusFilter(val label: String) { ALL("All"), OK("OK"), LOW("LOW"), OUT("OUT"), OVER("OVER") }
private enum class Sort(val label: String) { PART("Part #"), QTY("Qty"), STATUS("Status"), VALUE("Value") }

@Composable
fun StockSummaryScreen() {
    val p = LocalPalette.current
    val nav = LocalNav.current
    val store = LocalInventory.current
    val s by store.state.collectAsStateWithLifecycle()
    var query by remember { mutableStateOf("") }
    var filter by remember { mutableStateOf(StatusFilter.ALL) }
    var planOnly by remember { mutableStateOf(false) }
    var sort by remember { mutableStateOf(Sort.PART) }
    var sortMenu by remember { mutableStateOf(false) }
    val filtered = remember(s.parts, query, filter, planOnly, sort) {
        var list = s.parts
        if (planOnly) list = list.filter { it.onPlan }
        if (filter != StatusFilter.ALL) list = list.filter { it.status.name == filter.name }
        if (query.isNotBlank()) list = list.filter { it.partNumber.contains(query, true) || it.description.contains(query, true) || it.binLocation.contains(query, true) }
        when (sort) {
            Sort.PART -> list.sortedBy { it.partNumber }
            Sort.QTY -> list.sortedByDescending { it.qoh }
            Sort.STATUS -> list.sortedByDescending { it.status.ordinal }
            Sort.VALUE -> list.sortedByDescending { it.extendedValue }
        }
    }
    Screen("Stock Summary", onRefresh = { store.load() }) {
        item { SearchField(query, { query = it }, "Part number, description, bin") }
        item { PillSegment(StatusFilter.entries, filter, { it.label }) { filter = it } }
        item {
            Row(verticalAlignment = Alignment.CenterVertically) {
                Switch(planOnly, { planOnly = it }, colors = SwitchDefaults.colors(checkedTrackColor = p.accent))
                Spacer(Modifier.width(Spacing.sm)); Text("Stocking plan only", style = Fonts.caption, color = p.textSecondary, modifier = Modifier.weight(1f))
                Box {
                    TextButton({ sortMenu = true }) { Icon(Icons.Filled.SwapVert, null, tint = p.textSecondary, modifier = Modifier.size(16.dp)); Spacer(Modifier.width(4.dp)); Text(sort.label, style = Fonts.caption, color = p.textSecondary) }
                    DropdownMenu(sortMenu, { sortMenu = false }) { Sort.entries.forEach { o -> DropdownMenuItem({ Text(o.label) }, { sort = o; sortMenu = false }) } }
                }
            }
        }
        item { Text("${filtered.size.fmt()} parts · ${filtered.sumOf { it.qoh }.fmt()} units", style = Fonts.caption, color = p.textMuted) }
        if (s.phase == LoadPhase.Loading) item { SkeletonRows() }
        else if (filtered.isEmpty()) item { EmptyState(Icons.Filled.Inventory2, "No parts match") }
        else items(filtered, key = { it.id }) { part -> Box(Modifier.padding(bottom = Spacing.sm).offset(y = (-Spacing.sm))) { PartRow(part) { nav.navigate("part/${part.partNumber}") } } }
    }
}

@Composable
fun PartDetailScreen(number: String) {
    val p = LocalPalette.current
    val nav = LocalNav.current
    val s by LocalInventory.current.state.collectAsStateWithLifecycle()
    val part = s.part(number)
    if (part == null) { Screen(number) { item { EmptyState(title = "Part not found") } }; return }
    val history = s.transactions.filter { it.partNumber.equals(part.partNumber, true) }
    val accent = when (part.status) { StockStatus.OK -> BrandGradient.EMERALD; StockStatus.OUT -> BrandGradient.RED; else -> BrandGradient.AMBER }
    Screen(part.partNumber) {
        item {
            VitrosCard(accent = accent) {
                Row(verticalAlignment = Alignment.CenterVertically) { Text(part.description, style = Fonts.heading, color = p.textPrimary, modifier = Modifier.weight(1f)); StatusBadge(part.status) }
                Spacer(Modifier.height(Spacing.md))
                Row(verticalAlignment = Alignment.Bottom, horizontalArrangement = Arrangement.spacedBy(6.dp)) { Text(part.qoh.fmt(), style = Fonts.display, color = p.textPrimary); Text("on hand", style = Fonts.caption, color = p.textMuted, modifier = Modifier.padding(bottom = 6.dp)) }
                Spacer(Modifier.height(Spacing.md))
                ProgressRail(if (part.maxQty > 0) part.qoh.toDouble() / part.maxQty else 0.0, accent)
                Spacer(Modifier.height(Spacing.xs))
                Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween) { Text("Min ${part.minQty}", style = Fonts.caption, color = p.textMuted); Text("Max ${part.maxQty}", style = Fonts.caption, color = p.textMuted) }
            }
        }
        item {
            VitrosCard {
                Column(verticalArrangement = Arrangement.spacedBy(Spacing.sm)) {
                    MetricRow("Type", part.type); MetricRow("Bin", part.binLocation.ifEmpty { "—" }); MetricRow("Module", part.module.ifEmpty { "—" })
                    MetricRow("System side", part.systemSide); MetricRow("Stocking plan", if (part.onPlan) "Yes" else "No")
                    MetricRow("Unit cost", part.unitCost.money()); MetricRow("Extended value", part.extendedValue.money())
                    part.lastActivity?.let { MetricRow("Last activity", it.short()) }
                }
            }
        }
        item { SectionHeader("History", "${history.size} transactions") }
        item {
            VitrosCard(padding = 0.dp) {
                if (history.isEmpty()) EmptyState(Icons.Filled.History, "No transactions")
                history.take(30).forEach { tx -> TransactionRow(tx) { nav.navigate("tx/${tx.id}") }; HorizontalDivider(color = p.cardBorder) }
            }
        }
    }
}

private enum class ReorderTab(val label: String) { STOCKOUT("Stock-Out"), REORDER("Reorder") }

@Composable
fun ReorderStockoutScreen() {
    val nav = LocalNav.current
    val store = LocalInventory.current
    val s by store.state.collectAsStateWithLifecycle()
    var tab by remember { mutableStateOf(ReorderTab.STOCKOUT) }
    val list = if (tab == ReorderTab.STOCKOUT) s.parts.filter { it.status == StockStatus.OUT }.sortedWith(compareBy({ if (it.type == "Required") 0 else 1 }, { it.partNumber }))
    else s.parts.filter { it.qoh in 1 until it.minQty }.sortedByDescending { it.maxQty - it.qoh }
    Screen("Reorder / Stock-Out", onRefresh = { store.load() }) {
        item { PillSegment(ReorderTab.entries, tab, { it.label }) { tab = it } }
        item {
            Row(horizontalArrangement = Arrangement.spacedBy(Spacing.sm)) {
                KpiCard("Items", list.size.fmt(), if (tab == ReorderTab.STOCKOUT) "${list.count { it.type == "Required" }} Required" else "below min", if (tab == ReorderTab.STOCKOUT) Icons.Filled.Cancel else Icons.Filled.NotificationsActive, if (tab == ReorderTab.STOCKOUT) BrandGradient.RED else BrandGradient.AMBER, Modifier.weight(1f))
                KpiCard("Units to max", list.sumOf { maxOf(0, it.maxQty - it.qoh) }.fmt(), "replenishment", Icons.Filled.VerticalAlignTop, BrandGradient.TEAL, Modifier.weight(1f))
            }
        }
        if (s.phase == LoadPhase.Loading) item { SkeletonRows() }
        else if (list.isEmpty()) item { EmptyState(Icons.Filled.Verified, "Nothing to action", "All parts in this view are within range.") }
        else items(list, key = { it.id }) { part -> PartRow(part) { nav.navigate("part/${part.partNumber}") } }
    }
}

private enum class ModeFilter(val label: String) { ALL("All"), OUT("OUT"), IN("IN"), RECEIVE("RECEIVE"), ADJUST("ADJUST") }
private enum class RangeFilter(val label: String, val days: Long?) { TODAY("Today", 0), WEEK("7d", 7), MONTH("30d", 30), ALL("All", null) }

@Composable
fun TransactionSearchScreen() {
    val p = LocalPalette.current
    val nav = LocalNav.current
    val store = LocalInventory.current
    val s by store.state.collectAsStateWithLifecycle()
    var query by remember { mutableStateOf("") }
    var mode by remember { mutableStateOf(ModeFilter.ALL) }
    var range by remember { mutableStateOf(RangeFilter.ALL) }
    val cutoff = range.days?.let { d -> if (d == 0L) java.time.LocalDate.now().atStartOfDay(java.time.ZoneId.systemDefault()).toInstant() else java.time.Instant.now().minus(java.time.Duration.ofDays(d)) }
    val results = s.transactions.filter { tx -> (mode == ModeFilter.ALL || tx.mode == mode.name) && (cutoff == null || tx.timestamp >= cutoff) && (query.isBlank() || tx.partNumber.contains(query, true) || tx.description.contains(query, true) || tx.user.contains(query, true)) }
    Screen("Transaction Search", onRefresh = { store.load() }) {
        item { SearchField(query, { query = it }, "Part, description, user") }
        item { PillSegment(ModeFilter.entries, mode, { it.label }) { mode = it } }
        item { PillSegment(RangeFilter.entries, range, { it.label }) { range = it } }
        item { Text("${results.size.fmt()} transactions", style = Fonts.caption, color = p.textMuted) }
        item {
            VitrosCard(padding = 0.dp) {
                if (results.isEmpty()) EmptyState(Icons.Filled.Search, "No matches")
                results.take(300).forEach { tx -> TransactionRow(tx) { nav.navigate("tx/${tx.id}") }; HorizontalDivider(color = p.cardBorder) }
            }
        }
    }
}

@Composable
fun TransactionDetailScreen(id: String) {
    val s by LocalInventory.current.state.collectAsStateWithLifecycle()
    val tx = s.transactions.firstOrNull { it.id == id }
    Screen(tx?.mode ?: "Transaction") {
        item {
            if (tx == null) EmptyState(title = "Transaction not found")
            else VitrosCard {
                Column(verticalArrangement = Arrangement.spacedBy(Spacing.sm)) {
                    MetricRow("Part", tx.partNumber); MetricRow("Description", tx.description); MetricRow("Quantity", tx.qty.fmt())
                    MetricRow("Before → After", "${tx.qtyBefore} → ${tx.qtyAfter}"); MetricRow("User", tx.user)
                    MetricRow("Time", tx.timestamp.short()); MetricRow("SAP status", tx.sapStatus); MetricRow("Ledger ID", tx.id)
                }
            }
        }
    }
}
