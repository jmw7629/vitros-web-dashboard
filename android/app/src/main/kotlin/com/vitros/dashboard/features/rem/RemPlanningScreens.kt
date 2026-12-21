package com.vitros.dashboard.features.rem

import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.*
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Text
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import com.vitros.dashboard.LocalRem
import com.vitros.dashboard.design.*
import com.vitros.dashboard.domain.RemKind
import com.vitros.dashboard.features.dashboard.dateOnly
import com.vitros.dashboard.features.dashboard.fmt
import com.vitros.dashboard.features.shell.Screen
import java.time.Instant
import kotlin.math.roundToInt

@Composable
fun ProductionPlanScreen() {
    val p = LocalPalette.current
    val store = LocalRem.current
    val r by store.state.collectAsStateWithLifecycle()
    val products = r.trackerWeeks.map { it.product }.distinct().sorted()
    var product by remember(products) { mutableStateOf(products.firstOrNull() ?: "") }
    val weeks = r.trackerWeeks.filter { it.product == product }.sortedWith(compareBy({ it.year }, { it.weekNumber }))
    val plan = weeks.sumOf { it.plan }
    val actual = weeks.sumOf { it.actual ?: 0 }
    Screen("Production Plan", onRefresh = { store.load() }) {
        if (products.isNotEmpty()) item { PillSegment(products, product, { it }) { product = it } }
        item {
            Row(horizontalArrangement = Arrangement.spacedBy(Spacing.sm)) {
                KpiCard("Plan", plan.fmt(), "${weeks.size} weeks", Icons.Filled.Factory, BrandGradient.TEAL, Modifier.weight(1f))
                KpiCard("Actual", actual.fmt(), if (plan > 0) "${(actual * 100.0 / plan).roundToInt()}% attainment" else "—", Icons.Filled.CheckCircle, if (actual >= plan) BrandGradient.EMERALD else BrandGradient.AMBER, Modifier.weight(1f))
            }
        }
        item {
            VitrosCard {
                Text("Plan vs actual by week", style = Fonts.heading, color = p.textPrimary); Spacer(Modifier.height(Spacing.sm))
                if (weeks.isEmpty()) EmptyState(Icons.Filled.Factory, "No tracker data") else {
                    LineChart(listOf(
                        Series("Plan", weeks.mapIndexed { i, w -> i.toDouble() to w.plan.toDouble() }, p.chart[1]),
                        Series("Actual", weeks.mapIndexed { i, w -> i.toDouble() to (w.actual ?: 0).toDouble() }, p.chart[0], fill = true),
                        Series("Forecast", weeks.mapIndexed { i, w -> i.toDouble() to (w.weeklyForecast ?: 0).toDouble() }, p.chart[2]),
                    ))
                    Row(horizontalArrangement = Arrangement.spacedBy(Spacing.md)) { LegendRow(p.chart[1], "Plan", ""); LegendRow(p.chart[0], "Actual", ""); LegendRow(p.chart[2], "Forecast", "") }
                }
            }
        }
        item { SectionHeader("Weekly") }
        items(weeks.asReversed(), key = { it.id }) { w ->
            val a = w.actual ?: 0
            VitrosCard(padding = Spacing.md) {
                Row(verticalAlignment = Alignment.CenterVertically) {
                    Column(Modifier.weight(1f)) { Text("W${w.weekNumber} ${w.quarter} ${w.year}", style = Fonts.label, color = p.textPrimary); w.weekStart?.let { Text(it.dateOnly(), style = Fonts.caption, color = p.textMuted) } }
                    Column(horizontalAlignment = Alignment.End) { Text("$a / ${w.plan}", style = Fonts.mono, color = if (a >= w.plan) p.statusOk else if (w.actual == null) p.textMuted else p.statusLow); w.accumulatedForecast?.let { Text("acc. fcst $it", style = Fonts.caption, color = p.textMuted) } }
                }
            }
        }
    }
}

@Composable
fun FieldStatusScreen() {
    val p = LocalPalette.current
    val store = LocalRem.current
    val r by store.state.collectAsStateWithLifecycle()
    val weeks = r.buildPlan.sortedWith(compareBy({ it.year }, { it.weekNumber }))
    val products = weeks.flatMap { it.delivery.keys + it.capacity.keys + it.actuals.keys }.distinct().sorted()
    Screen("Field Status", onRefresh = { store.load() }) {
        item { Text("Build plan: delivery commitments, capacity and actuals per product per week.", style = Fonts.caption, color = p.textMuted) }
        if (weeks.isEmpty()) item { EmptyState(Icons.Filled.Public, "No build plan rows") }
        items(products) { product ->
            val delivery = weeks.sumOf { it.delivery[product] ?: 0 }
            val capacity = weeks.sumOf { it.capacity[product] ?: 0 }
            val actual = weeks.sumOf { it.actuals[product] ?: 0 }
            VitrosCard {
                Text(product, style = Fonts.heading, color = p.textPrimary); Spacer(Modifier.height(Spacing.sm))
                Row(horizontalArrangement = Arrangement.spacedBy(Spacing.lg)) {
                    Column { Text("Delivery", style = Fonts.eyebrow, color = p.textMuted); Text(delivery.fmt(), style = Fonts.kpi, color = p.chart[1]) }
                    Column { Text("Capacity", style = Fonts.eyebrow, color = p.textMuted); Text(capacity.fmt(), style = Fonts.kpi, color = p.chart[2]) }
                    Column { Text("Actual", style = Fonts.eyebrow, color = p.textMuted); Text(actual.fmt(), style = Fonts.kpi, color = p.chart[0]) }
                }
                Spacer(Modifier.height(Spacing.sm))
                ProgressRail(if (delivery > 0) actual.toDouble() / delivery else 0.0, BrandGradient.TEAL, 6.dp)
                Spacer(Modifier.height(Spacing.md))
                BarChart(weeks.takeLast(12).map { w -> Bar("W${w.weekNumber}", (w.actuals[product] ?: 0).toDouble(), p.chart[0], (w.delivery[product] ?: 0).toDouble()) }, height = 120.dp)
            }
        }
    }
}

@Composable
fun StaffTrainingScreen() {
    val p = LocalPalette.current
    val store = LocalRem.current
    val r by store.state.collectAsStateWithLifecycle()
    val now = Instant.now()
    val training = r.staff.filter { (it.trainingUntil ?: Instant.EPOCH) > now }
    Screen("Staff & Training", onRefresh = { store.load() }) {
        item {
            Row(horizontalArrangement = Arrangement.spacedBy(Spacing.sm)) {
                KpiCard("Staff", r.staff.size.fmt(), "%.1f FTE".format(r.staff.sumOf { it.fte ?: 0.0 }), Icons.Filled.Engineering, BrandGradient.INDIGO, Modifier.weight(1f))
                KpiCard("In training", training.size.fmt(), "active plans", Icons.Filled.School, BrandGradient.AMBER, Modifier.weight(1f))
            }
        }
        if (r.staff.isEmpty()) item { EmptyState(Icons.Filled.Groups, "No staff records") }
        items(r.staff.sortedBy { it.name }, key = { it.id }) { s ->
            val inTraining = (s.trainingUntil ?: Instant.EPOCH) > now
            VitrosCard {
                Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(Spacing.md)) {
                    Box(Modifier.size(40.dp).clip(CircleShape).background(BrandGradient.INDIGO.brush), contentAlignment = Alignment.Center) { Text(s.name.split(" ").mapNotNull { it.firstOrNull() }.take(2).joinToString(""), style = Fonts.label, color = androidx.compose.ui.graphics.Color.White) }
                    Column(Modifier.weight(1f)) {
                        Row(horizontalArrangement = Arrangement.spacedBy(6.dp), verticalAlignment = Alignment.CenterVertically) { Text(s.name, style = Fonts.heading, color = p.textPrimary); if (inTraining) TagPill("Training", p.statusLow) }
                        Text(listOfNotNull(s.role, s.fte?.let { "%.1f FTE".format(it) }, s.started?.let { "since ${it.dateOnly()}" }).joinToString(" · "), style = Fonts.caption, color = p.textMuted)
                    }
                }
                if (s.skills.isNotEmpty() || s.certifications.isNotEmpty()) {
                    Spacer(Modifier.height(Spacing.sm)); HorizontalDivider(color = p.cardBorder); Spacer(Modifier.height(Spacing.sm))
                    Column(verticalArrangement = Arrangement.spacedBy(4.dp)) {
                        s.skills.forEach { MetricRow(it.name, it.value) }
                        s.certifications.forEach { MetricRow("Cert · ${it.name}", it.value, p.statusOk) }
                    }
                }
                s.comment?.takeIf { it.isNotBlank() }?.let { Spacer(Modifier.height(Spacing.sm)); Text(it, style = Fonts.caption, color = p.textSecondary) }
            }
        }
    }
}

@Composable
fun WeeklyNotesScreen() {
    val p = LocalPalette.current
    val store = LocalRem.current
    val r by store.state.collectAsStateWithLifecycle()
    val notes = r.weeklyNotes.sortedByDescending { it.weekStart ?: Instant.EPOCH }
    Screen("Weekly Notes", onRefresh = { store.load() }) {
        if (notes.isEmpty()) item { EmptyState(Icons.Filled.StickyNote2, "No weekly notes") }
        items(notes, key = { it.id }) { n ->
            VitrosCard(accent = BrandGradient.AMBER) {
                Row(verticalAlignment = Alignment.CenterVertically) {
                    Text("Week ${n.weekNumber} · ${n.quarter}", style = Fonts.heading, color = p.textPrimary, modifier = Modifier.weight(1f))
                    n.weekStart?.let { Text(it.dateOnly(), style = Fonts.caption, color = p.textMuted) }
                }
                Spacer(Modifier.height(Spacing.sm))
                n.notes.forEach { e ->
                    Column(Modifier.padding(vertical = 4.dp)) { Text(e.product.uppercase(), style = Fonts.eyebrow, color = p.accent); Text(e.content, style = Fonts.body, color = p.textSecondary) }
                }
            }
        }
    }
}

@Composable
fun RemReportsScreen() {
    val p = LocalPalette.current
    val store = LocalRem.current
    val r by store.state.collectAsStateWithLifecycle()
    val byType = r.typeBreakdown()
    val completedByType = r.completed.groupBy { it.analyzerType }.mapValues { it.value.size }
    val avgDays = r.wip.mapNotNull { it.daysInStage }.takeIf { it.isNotEmpty() }?.average()
    Screen("Reports", onRefresh = { store.load() }) {
        item {
            Row(horizontalArrangement = Arrangement.spacedBy(Spacing.sm)) {
                KpiCard("Throughput", r.completed.size.fmt(), "completed analyzers", Icons.Filled.Description, BrandGradient.EMERALD, Modifier.weight(1f))
                KpiCard("Avg stage age", avgDays?.let { "%.1fd".format(it) } ?: "—", "${r.wip.size} in WIP", Icons.Filled.Schedule, BrandGradient.ORANGE, Modifier.weight(1f))
            }
        }
        item { SectionHeader("Completion by type") }
        item {
            VitrosCard {
                Column(verticalArrangement = Arrangement.spacedBy(Spacing.sm)) {
                    byType.forEachIndexed { i, (type, total) ->
                        val done = completedByType[type] ?: 0
                        Column(verticalArrangement = Arrangement.spacedBy(4.dp)) {
                            Row { Text(type, style = Fonts.label, color = p.textPrimary, modifier = Modifier.weight(1f)); Text("$done / $total", style = Fonts.mono, color = p.textSecondary) }
                            ProgressRail(if (total > 0) done.toDouble() / total else 0.0, if (i % 2 == 0) BrandGradient.TEAL else BrandGradient.INDIGO, 6.dp)
                        }
                    }
                }
            }
        }
        item { SectionHeader("Stage distribution", "VISION") }
        item { VitrosCard { BarChart(r.wipByStage(RemKind.VISION).mapIndexed { i, (s, list) -> Bar(s.label, list.size.toDouble(), p.chartColor(i)) }, height = 150.dp) } }
        item { SectionHeader("Targets") }
        items(r.targets.sortedByDescending { it.year }, key = { it.id }) { t ->
            VitrosCard(padding = Spacing.md) { MetricRow("${t.year} ${t.targetType}${t.product?.let { " · $it" } ?: ""}", "${t.actualValue.roundToInt()} / ${t.targetValue.roundToInt()}", if (t.attainment >= 1) p.statusOk else null) }
        }
    }
}
