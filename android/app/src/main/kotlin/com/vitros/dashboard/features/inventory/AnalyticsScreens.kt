package com.vitros.dashboard.features.inventory

import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.*
import androidx.compose.material3.Icon
import androidx.compose.material3.Text
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import com.vitros.dashboard.LocalInventory
import com.vitros.dashboard.LocalRem
import com.vitros.dashboard.design.*
import com.vitros.dashboard.domain.InventoryRules
import com.vitros.dashboard.features.dashboard.*
import com.vitros.dashboard.features.shell.LocalNav
import com.vitros.dashboard.features.shell.Screen
import java.time.ZoneId
import kotlin.math.roundToInt

@Composable
fun AgedInventoryScreen() {
    val p = LocalPalette.current
    val nav = LocalNav.current
    val store = LocalInventory.current
    val s by store.state.collectAsStateWithLifecycle()
    var selected by remember { mutableStateOf<InventoryRules.AgeBucket?>(null) }
    val grouped = s.parts.groupBy { InventoryRules.ageBucket(it) }
    val buckets = InventoryRules.AgeBucket.entries.map { it to (grouped[it] ?: emptyList()) }
    Screen("Aged Inventory", onRefresh = { store.load() }) {
        item { VitrosCard { BarChart(buckets.mapIndexed { i, (b, parts) -> Bar(b.label, parts.size.toDouble(), p.chartColor(i).copy(alpha = if (selected == null || selected == b) 1f else 0.35f)) }) } }
        buckets.forEachIndexed { i, (bucket, parts) ->
            item {
                VitrosCard(onClick = { selected = if (selected == bucket) null else bucket }) {
                    Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(Spacing.sm)) {
                        Box(Modifier.size(10.dp).clip(RoundedCornerShape(5.dp)).background(p.chartColor(i)))
                        Text(bucket.label, style = Fonts.label, color = p.textPrimary, modifier = Modifier.weight(1f))
                        Text("${parts.size} parts · ${parts.sumOf { it.extendedValue }.money()}", style = Fonts.mono, color = p.textSecondary)
                        Icon(if (selected == bucket) Icons.Filled.ExpandLess else Icons.Filled.ExpandMore, null, tint = p.textMuted)
                    }
                }
            }
            if (selected == bucket) items(parts.sortedByDescending { it.extendedValue }.take(25), key = { it.id }) { part -> PartRow(part) { nav.navigate("part/${part.partNumber}") } }
        }
    }
}

@Composable
fun AbcAnalysisScreen() {
    val p = LocalPalette.current
    val nav = LocalNav.current
    val store = LocalInventory.current
    val s by store.state.collectAsStateWithLifecycle()
    val rows = remember(s.parts) { InventoryRules.abc(s.parts) }
    val total = rows.sumOf { it.part.extendedValue }
    fun color(c: InventoryRules.AbcClass) = when (c) { InventoryRules.AbcClass.A -> p.chart[0]; InventoryRules.AbcClass.B -> p.chart[1]; InventoryRules.AbcClass.C -> p.chart[2] }
    Screen("ABC Analysis", onRefresh = { store.load() }) {
        item {
            Row(horizontalArrangement = Arrangement.spacedBy(Spacing.sm)) {
                InventoryRules.AbcClass.entries.forEach { cls ->
                    val items = rows.filter { it.cls == cls }
                    val value = items.sumOf { it.part.extendedValue }
                    KpiCard("Class ${cls.name}", items.size.fmt(), if (total > 0) "${(value / total * 100).roundToInt()}% of value" else "—", Icons.Filled.Label, when (cls) { InventoryRules.AbcClass.A -> BrandGradient.TEAL; InventoryRules.AbcClass.B -> BrandGradient.AMBER; else -> BrandGradient.CYAN }, Modifier.weight(1f))
                }
            }
        }
        item {
            VitrosCard {
                Text("Pareto curve", style = Fonts.heading, color = p.textPrimary); Spacer(Modifier.height(Spacing.sm))
                LineChart(listOf(Series("Cumulative % of value", rows.mapIndexed { i, r -> (i + 1).toDouble() to r.cumulativePct * 100 }, p.accent, fill = true)), yMax = 100.0)
            }
        }
        item { SectionHeader("Top value parts") }
        items(rows.take(40), key = { it.part.id }) { row ->
            VitrosCard(padding = Spacing.md, onClick = { nav.navigate("part/${row.part.partNumber}") }) {
                Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(Spacing.md)) {
                    Box(Modifier.size(32.dp).clip(RoundedCornerShape(8.dp)).background(color(row.cls)), contentAlignment = Alignment.Center) { Text(row.cls.name, style = Fonts.heading, color = Color.White) }
                    Column(Modifier.weight(1f)) { Text(row.part.partNumber, style = Fonts.mono, color = p.textPrimary); Text(row.part.description, style = Fonts.caption, color = p.textMuted, maxLines = 1, overflow = TextOverflow.Ellipsis) }
                    Text(row.part.extendedValue.money(), style = Fonts.mono, color = p.textSecondary)
                }
            }
        }
    }
}

@Composable
fun KitAnalysisScreen() {
    val p = LocalPalette.current
    val nav = LocalNav.current
    val store = LocalInventory.current
    val s by store.state.collectAsStateWithLifecycle()
    Screen("Kit Analysis", onRefresh = { store.load() }) {
        item {
            Row(horizontalArrangement = Arrangement.spacedBy(Spacing.sm)) {
                KpiCard("Kits", s.kits.size.fmt(), "${s.kits.sumOf { it.components.size }} components", Icons.Filled.Shield, BrandGradient.INDIGO, Modifier.weight(1f))
                KpiCard("Buildable", s.kits.count { InventoryRules.buildableKits(it, s.parts) > 0 }.fmt(), "with current stock", Icons.Filled.Construction, BrandGradient.EMERALD, Modifier.weight(1f))
            }
        }
        if (s.kits.isEmpty()) item { EmptyState(Icons.Filled.Shield, "No kits", "Kit definitions are managed server-side.") }
        items(s.kits, key = { it.id }) { kit ->
            val n = InventoryRules.buildableKits(kit, s.parts)
            VitrosCard(accent = BrandGradient.INDIGO, onClick = { nav.navigate("kit/${kit.id}") }) {
                Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(Spacing.md)) {
                    GradientIcon(Icons.Filled.Inventory, BrandGradient.INDIGO)
                    Column(Modifier.weight(1f)) { Text(kit.name.ifEmpty { kit.kitId }, style = Fonts.heading, color = p.textPrimary); Text("${kit.basePartNumber} · Rev ${kit.revision} · ${kit.components.size} components", style = Fonts.caption, color = p.textMuted) }
                    Column(horizontalAlignment = Alignment.CenterHorizontally) { Text(n.fmt(), style = Fonts.kpi, color = if (n > 0) p.statusOk else p.statusOut); Text("buildable", style = Fonts.caption, color = p.textMuted) }
                }
            }
        }
    }
}

@Composable
fun KitDetailScreen(id: String) {
    val p = LocalPalette.current
    val s by LocalInventory.current.state.collectAsStateWithLifecycle()
    val kit = s.kits.firstOrNull { it.id == id }
    Screen(kit?.name?.ifEmpty { kit.kitId } ?: "Kit") {
        if (kit == null) item { EmptyState(title = "Kit not found") }
        else items(kit.components) { c ->
            val available = s.part(c.partNumber)?.qoh ?: 0
            val short = available < c.qtyRequired
            VitrosCard {
                Row(verticalAlignment = Alignment.CenterVertically) {
                    Column(Modifier.weight(1f)) { Text(c.partNumber, style = Fonts.mono, color = p.textPrimary); Text(c.description, style = Fonts.caption, color = p.textMuted, maxLines = 1, overflow = TextOverflow.Ellipsis) }
                    Column(horizontalAlignment = Alignment.End) { Text("$available / ${c.qtyRequired}", style = Fonts.mono, color = if (short) p.statusOut else p.statusOk); Text(if (short) "short ${c.qtyRequired - available}" else "ok", style = Fonts.caption, color = p.textMuted) }
                }
            }
        }
    }
}

@Composable
fun InventoryTurnoverScreen() {
    val p = LocalPalette.current
    val store = LocalInventory.current
    val s by store.state.collectAsStateWithLifecycle()
    val monthly = s.transactions.groupBy { java.time.YearMonth.from(it.timestamp.atZone(ZoneId.systemDefault())) }.toSortedMap().entries.toList().takeLast(12)
    Screen("Inventory Turnover", onRefresh = { store.load() }) {
        item {
            Row(horizontalArrangement = Arrangement.spacedBy(Spacing.sm)) {
                KpiCard("Turns / yr", "%.2f".format(InventoryRules.turnover(s.parts, s.transactions)), "90-day annualized", Icons.Filled.Autorenew, BrandGradient.TEAL, Modifier.weight(1f))
                KpiCard("On hand", s.parts.sumOf { it.qoh }.fmt(), "units", Icons.Filled.Inventory2, BrandGradient.AMBER, Modifier.weight(1f))
            }
        }
        item {
            VitrosCard {
                Text("Monthly movement", style = Fonts.heading, color = p.textPrimary); Spacer(Modifier.height(Spacing.sm))
                if (monthly.isEmpty()) EmptyState(title = "No transactions") else LineChart(listOf(
                    Series("Consumed", monthly.mapIndexed { i, e -> i.toDouble() to e.value.filter { it.mode == "OUT" }.sumOf { it.qty }.toDouble() }, p.chart[3], fill = true),
                    Series("Received", monthly.mapIndexed { i, e -> i.toDouble() to e.value.filter { it.mode == "IN" || it.mode == "RECEIVE" }.sumOf { it.qty }.toDouble() }, p.chart[0]),
                ))
                Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween) { monthly.firstOrNull()?.let { Text(it.key.toString(), style = Fonts.caption, color = p.textMuted) }; monthly.lastOrNull()?.let { Text(it.key.toString(), style = Fonts.caption, color = p.textMuted) } }
            }
        }
    }
}

@Composable
fun InventoryAccuracyScreen() {
    val p = LocalPalette.current
    val store = LocalInventory.current
    val s by store.state.collectAsStateWithLifecycle()
    val results = s.cycleResults
    val exact = results.count { it.variance == 0 }
    val pct = if (results.isEmpty()) 0 else (exact * 100.0 / results.size).roundToInt()
    Screen("Inventory Accuracy", onRefresh = { store.load() }) {
        item {
            Row(horizontalArrangement = Arrangement.spacedBy(Spacing.sm)) {
                KpiCard("Accuracy", "$pct%", "$exact of ${results.size} exact", Icons.Filled.TrackChanges, BrandGradient.PINK, Modifier.weight(1f))
                KpiCard("Net variance", "%+d".format(results.sumOf { it.variance }), "units", Icons.Filled.Exposure, BrandGradient.AMBER, Modifier.weight(1f))
            }
        }
        if (results.isEmpty()) item { EmptyState(Icons.Filled.Checklist, "No count results yet", "Accuracy is computed from completed cycle counts.") }
        items(results.take(50), key = { it.id }) { r ->
            VitrosCard {
                Row(verticalAlignment = Alignment.CenterVertically) {
                    Column(Modifier.weight(1f)) { Text(r.partNumber, style = Fonts.mono, color = p.textPrimary); r.completedAt?.let { Text(it.dateOnly(), style = Fonts.caption, color = p.textMuted) } }
                    Text("${r.counted} / ${r.expected}", style = Fonts.mono, color = p.textSecondary); Spacer(Modifier.width(Spacing.md))
                    Text("%+d".format(r.variance), style = Fonts.heading, color = if (r.variance == 0) p.statusOk else p.statusOut, modifier = Modifier.width(52.dp))
                }
            }
        }
    }
}

@Composable
fun WipCycleTimeScreen() {
    val p = LocalPalette.current
    val remStore = LocalRem.current
    val r by remStore.state.collectAsStateWithLifecycle()
    val wip = r.wip
    val withDays = wip.mapNotNull { it.daysInStage }
    Screen("WIP & Cycle Time", onRefresh = { remStore.load() }) {
        item {
            Row(horizontalArrangement = Arrangement.spacedBy(Spacing.sm)) {
                KpiCard("WIP", wip.size.fmt(), "analyzers in progress", Icons.Filled.Settings, BrandGradient.SLATE, Modifier.weight(1f))
                KpiCard("Avg days/stage", if (withDays.isEmpty()) "—" else "%.1f".format(withDays.average()), "${wip.count { it.isOverSla }} over SLA", Icons.Filled.Schedule, BrandGradient.ORANGE, Modifier.weight(1f))
            }
        }
        item { VitrosCard { BarChart(wip.sortedByDescending { it.daysInStage ?: 0 }.take(15).map { Bar(it.serialNumber, (it.daysInStage ?: 0).toDouble(), if (it.isOverSla) p.statusOut else p.chart[0], it.slaDays?.toDouble()) }, horizontal = true) } }
    }
}

@Composable
fun AnalyzerAnalysisScreen() {
    val p = LocalPalette.current
    val remStore = LocalRem.current
    val r by remStore.state.collectAsStateWithLifecycle()
    val breakdown = r.typeBreakdown()
    Screen("Analyzer Analysis", onRefresh = { remStore.load() }) {
        item { VitrosCard { DonutChart(breakdown.mapIndexed { i, (t, c) -> Slice(t, c.toDouble(), p.chartColor(i)) }, r.analyzers.size.fmt(), "analyzers") } }
        items(breakdown.size) { i ->
            val (type, count) = breakdown[i]
            VitrosCard { LegendRow(p.chartColor(i), type, "$count · ${r.analyzers.count { it.analyzerType == type && it.isComplete }} complete") }
        }
    }
}

@Composable
fun HealthHeatmapScreen() {
    val p = LocalPalette.current
    val store = LocalInventory.current
    val s by store.state.collectAsStateWithLifecycle()
    val byModule = s.parts.groupBy { it.module.ifEmpty { "Unassigned" } }.entries.sortedByDescending { it.value.size }
    Screen("Health Heatmap", onRefresh = { store.load() }) {
        item { Text("Each tile is a module. Colour is the share of parts that are healthy.", style = Fonts.caption, color = p.textMuted) }
        items(byModule.chunked(3)) { row ->
            Row(horizontalArrangement = Arrangement.spacedBy(Spacing.sm)) {
                row.forEach { (module, parts) ->
                    val ok = parts.count { it.status == com.vitros.dashboard.domain.StockStatus.OK }.toDouble() / maxOf(1, parts.size)
                    val color = if (ok > 0.8) p.statusOk else if (ok > 0.5) p.statusLow else p.statusOut
                    Column(Modifier.weight(1f).heightIn(min = 110.dp).clip(RoundedCornerShape(Spacing.radius)).background(Brush.linearGradient(listOf(color, color.copy(alpha = 0.7f)))).padding(Spacing.md), verticalArrangement = Arrangement.SpaceBetween) {
                        Text(module, style = Fonts.caption, color = Color.White, maxLines = 2, overflow = TextOverflow.Ellipsis)
                        Column { Text("${(ok * 100).roundToInt()}%", style = Fonts.kpi, color = Color.White); Text("${parts.size} parts", style = Fonts.caption, color = Color.White.copy(alpha = 0.8f)) }
                    }
                }
                repeat(3 - row.size) { Spacer(Modifier.weight(1f)) }
            }
        }
    }
}

@Composable
fun SapAnalyticsScreen() {
    val p = LocalPalette.current
    val store = LocalInventory.current
    val s by store.state.collectAsStateWithLifecycle()
    val groups = s.sapRecords.groupBy { it.exportStatus }.map { it.key to it.value.size }.sortedByDescending { it.second }
    val movement = s.sapRecords.groupBy { it.movementType }.map { it.key to it.value.size }.sortedByDescending { it.second }
    Screen("SAP Analytics", onRefresh = { store.load() }) {
        item { VitrosCard { BarChart(groups.mapIndexed { i, (k, v) -> Bar(k.replaceFirstChar { c -> c.uppercase() }, v.toDouble(), p.chartColor(i)) }) } }
        item { SectionHeader("Movement types") }
        items(movement) { (k, v) -> VitrosCard { MetricRow("Movement $k", v.fmt()) } }
    }
}
