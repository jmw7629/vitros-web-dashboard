package com.vitros.dashboard.features.rem

import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.background
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.*
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.Text
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import com.vitros.dashboard.LocalRem
import com.vitros.dashboard.design.*
import com.vitros.dashboard.domain.*
import com.vitros.dashboard.features.dashboard.dateOnly
import com.vitros.dashboard.features.dashboard.fmt
import com.vitros.dashboard.features.dashboard.relative
import com.vitros.dashboard.features.shell.LocalNav
import com.vitros.dashboard.features.shell.Screen
import com.vitros.dashboard.store.LoadPhase
import java.time.Duration
import java.time.Instant
import kotlin.math.roundToInt
import kotlinx.coroutines.launch

private fun Double.pct() = "${(this * 100).roundToInt()}%"
private fun kindGradient(kind: RemKind) = when (kind) { RemKind.ANALYZER -> BrandGradient.TEAL; RemKind.VISION -> BrandGradient.INDIGO; RemKind.LVCC -> BrandGradient.PINK }

@Composable
fun AnalyzerRow(a: Analyzer, onClick: () -> Unit) {
    val p = LocalPalette.current
    val g = kindGradient(a.kind)
    VitrosCard(padding = Spacing.md, accent = if (a.isOverSla) BrandGradient.RED else null, onClick = onClick) {
        Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(Spacing.md)) {
            GradientIcon(if (a.kind == RemKind.VISION) Icons.Filled.Visibility else Icons.Filled.Biotech, g, 36.dp)
            Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(3.dp)) {
                Row(horizontalArrangement = Arrangement.spacedBy(6.dp), verticalAlignment = Alignment.CenterVertically) {
                    Text(a.serialNumber, style = Fonts.mono, color = p.textPrimary)
                    TagPill(a.analyzerType.ifEmpty { "—" }, g.start)
                    if (a.isComplete) TagPill("Complete", p.statusOk)
                    else if (a.isOverSla) TagPill("Over SLA", p.statusOut)
                }
                Text(a.currentStage.ifEmpty { "No stage" } + (a.daysInStage?.let { " · ${it}d in stage" } ?: ""), style = Fonts.caption, color = p.textMuted)
                ProgressRail(a.overallPct ?: 0.0, g, 5.dp)
            }
            Text((a.overallPct ?: 0.0).pct(), style = Fonts.heading, color = p.textSecondary)
        }
    }
}

@Composable
fun RemDashboardScreen() {
    val p = LocalPalette.current
    val scope = rememberCoroutineScope()
    val nav = LocalNav.current
    val store = LocalRem.current
    val r by store.state.collectAsStateWithLifecycle()
    val overSla = r.wip.filter { it.isOverSla }
    val pending = r.analyzers.sumOf { a -> a.pendingNotes.sumOf { it.count } }
    val weekAgo = Instant.now().minus(Duration.ofDays(7))
    val completedThisWeek = r.completed.count { (it.progressUpdatedAt ?: Instant.EPOCH) >= weekAgo }
    Screen("REM Dashboard", onRefresh = { store.load() }) {
        (r.phase as? LoadPhase.Failed)?.let { f -> item { ErrorState(f.message, retry = { scope.launch { store.load() } }) } }
        item {
            Row(horizontalArrangement = Arrangement.spacedBy(Spacing.sm)) {
                KpiCard("WIP", r.wip.size.fmt(), "${r.wip.count { it.kind == RemKind.VISION }} VISION", Icons.Filled.Settings, BrandGradient.TEAL, Modifier.weight(1f)) { nav.navigate(Route.REM_ANALYZERS.path) }
                KpiCard("Over SLA", overSla.size.fmt(), "need attention", Icons.Filled.Warning, if (overSla.isEmpty()) BrandGradient.EMERALD else BrandGradient.RED, Modifier.weight(1f)) { nav.navigate(Route.REM_KANBAN.path) }
            }
        }
        item {
            Row(horizontalArrangement = Arrangement.spacedBy(Spacing.sm)) {
                KpiCard("Completed 7d", completedThisWeek.fmt(), "${r.completed.size} all time", Icons.Filled.CheckCircle, BrandGradient.EMERALD, Modifier.weight(1f))
                KpiCard("Pending notes", pending.fmt(), "across stages", Icons.Filled.StickyNote2, BrandGradient.AMBER, Modifier.weight(1f)) { nav.navigate(Route.REM_NOTES.path) }
                KpiCard("LVCC", r.lvccItems.count { !it.isComplete }.fmt(), "in progress", Icons.Filled.Science, BrandGradient.PINK, Modifier.weight(1f)) { nav.navigate(Route.REM_LVCC.path) }
            }
        }
        item { SectionHeader("Stage load", "Analyzer WIP by stage") }
        item { VitrosCard { BarChart(r.wipByStage(RemKind.ANALYZER).mapIndexed { i, (s, list) -> Bar(s.label, list.size.toDouble(), p.chartColor(i)) }) } }
        item { SectionHeader("Needs attention", "${overSla.size} over SLA", trailing = { Text("Kanban", style = Fonts.caption, color = p.accent, modifier = Modifier.pressable { nav.navigate(Route.REM_KANBAN.path) }) }) }
        if (overSla.isEmpty()) item { EmptyState(Icons.Filled.Verified, "Everything within SLA") }
        items(overSla.sortedByDescending { it.daysInStage ?: 0 }.take(8), key = { it.id }) { a -> AnalyzerRow(a) { nav.navigate("analyzer/${a.id}") } }
        item { SectionHeader("Targets", "Annual attainment") }
        items(r.targets.sortedByDescending { it.year }.take(6), key = { it.id }) { t ->
            VitrosCard(padding = Spacing.md) {
                Row(verticalAlignment = Alignment.CenterVertically) {
                    Column(Modifier.weight(1f)) { Text("${t.targetType}${t.product?.let { " · $it" } ?: ""}", style = Fonts.label, color = p.textPrimary); Text("${t.year} · ${t.actualValue.roundToInt()} of ${t.targetValue.roundToInt()}", style = Fonts.caption, color = p.textMuted) }
                    Text(t.attainment.pct(), style = Fonts.heading, color = if (t.attainment >= 1) p.statusOk else p.textSecondary)
                }
                Spacer(Modifier.height(Spacing.sm)); ProgressRail(t.attainment, BrandGradient.TEAL, 5.dp)
            }
        }
    }
}

@Composable
fun MorningSnapshotScreen() {
    val p = LocalPalette.current
    val nav = LocalNav.current
    val store = LocalRem.current
    val r by store.state.collectAsStateWithLifecycle()
    val yesterday = Instant.now().minus(Duration.ofDays(1))
    val moved = r.analyzers.filter { (it.progressUpdatedAt ?: Instant.EPOCH) >= yesterday }.sortedByDescending { it.progressUpdatedAt }
    val stalled = r.wip.filter { (it.daysInStage ?: 0) >= 5 }.sortedByDescending { it.daysInStage }
    Screen("Morning Snapshot", onRefresh = { store.load() }) {
        item { Text(Instant.now().dateOnly(), style = Fonts.eyebrow, color = p.textMuted) }
        item {
            Row(horizontalArrangement = Arrangement.spacedBy(Spacing.sm)) {
                KpiCard("Moved 24h", moved.size.fmt(), "progress updates", Icons.Filled.WbTwilight, BrandGradient.ORANGE, Modifier.weight(1f))
                KpiCard("Stalled", stalled.size.fmt(), "≥5 days in stage", Icons.Filled.HourglassBottom, BrandGradient.AMBER, Modifier.weight(1f))
            }
        }
        item { SectionHeader("Updated in the last 24 hours") }
        if (moved.isEmpty()) item { EmptyState(Icons.Filled.NightsStay, "Quiet night", "No progress updates since yesterday.") }
        items(moved.take(15), key = { it.id }) { a -> AnalyzerRow(a) { nav.navigate("analyzer/${a.id}") } }
        item { SectionHeader("Stalled") }
        if (stalled.isEmpty()) item { EmptyState(Icons.Filled.Verified, "Nothing stalled") }
        items(stalled.take(15), key = { "s" + it.id }) { a -> AnalyzerRow(a) { nav.navigate("analyzer/${a.id}") } }
    }
}

@Composable
fun RemKanbanScreen() {
    val p = LocalPalette.current
    val nav = LocalNav.current
    val store = LocalRem.current
    val r by store.state.collectAsStateWithLifecycle()
    var kind by remember { mutableStateOf(RemKind.ANALYZER) }
    val columns = r.wipByStage(kind)
    Screen("Kanban", onRefresh = { store.load() }) {
        item { PillSegment(listOf(RemKind.ANALYZER, RemKind.VISION), kind, { it.name }) { kind = it } }
        item {
            Row(Modifier.horizontalScroll(rememberScrollState()), horizontalArrangement = Arrangement.spacedBy(Spacing.md)) {
                columns.forEachIndexed { i, (stage, list) ->
                    Column(Modifier.width(240.dp), verticalArrangement = Arrangement.spacedBy(Spacing.sm)) {
                        Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                            Box(Modifier.size(8.dp).clip(CircleShape).background(p.chartColor(i)))
                            Text(stage.label.uppercase(), style = Fonts.eyebrow, color = p.textSecondary, modifier = Modifier.weight(1f))
                            Text(list.size.toString(), style = Fonts.caption, color = p.textMuted)
                        }
                        if (list.isEmpty()) Box(Modifier.fillMaxWidth().height(64.dp).clip(RoundedCornerShape(Spacing.radiusSmall)).background(p.cardBg.copy(alpha = 0.5f)), contentAlignment = Alignment.Center) { Text("Empty", style = Fonts.caption, color = p.textMuted) }
                        list.sortedByDescending { it.daysInStage ?: 0 }.forEach { a ->
                            VitrosCard(padding = Spacing.md, accent = if (a.isOverSla) BrandGradient.RED else null, onClick = { nav.navigate("analyzer/${a.id}") }) {
                                Text(a.serialNumber, style = Fonts.mono, color = p.textPrimary)
                                Text("${a.analyzerType} · ${a.daysInStage ?: 0}d${a.slaDays?.let { " / ${it}d SLA" } ?: ""}", style = Fonts.caption, color = if (a.isOverSla) p.statusOut else p.textMuted)
                                Spacer(Modifier.height(6.dp)); ProgressRail(a.currentPct ?: 0.0, kindGradient(kind), 4.dp)
                            }
                        }
                    }
                }
            }
        }
    }
}

@Composable
fun RemGanttScreen() {
    val p = LocalPalette.current
    val nav = LocalNav.current
    val store = LocalRem.current
    val r by store.state.collectAsStateWithLifecycle()
    val rows = r.wip.filter { it.startDate != null }.sortedBy { it.startDate }
    val now = Instant.now()
    val minStart = rows.minOfOrNull { it.startDate!! } ?: now
    val spanDays = maxOf(14.0, Duration.between(minStart, now).toDays().toDouble() + 3)
    Screen("Gantt", onRefresh = { store.load() }) {
        item { Text("Bars run from analyzer start to today. Fill shows overall completion.", style = Fonts.caption, color = p.textMuted) }
        if (rows.isEmpty()) item { EmptyState(Icons.Filled.ViewTimeline, "No active analyzers with a start date") }
        items(rows, key = { it.id }) { a ->
            val offset = (Duration.between(minStart, a.startDate).toDays() / spanDays).toFloat().coerceIn(0f, 0.95f)
            val width = ((Duration.between(a.startDate, now).toDays() + 1) / spanDays).toFloat().coerceIn(0.03f, 1f - offset)
            Row(Modifier.fillMaxWidth().pressable { nav.navigate("analyzer/${a.id}") }, verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(Spacing.sm)) {
                Column(Modifier.width(96.dp)) { Text(a.serialNumber, style = Fonts.mono, color = p.textPrimary, maxLines = 1, overflow = TextOverflow.Ellipsis); Text(a.currentStage, style = Fonts.caption, color = p.textMuted, maxLines = 1, overflow = TextOverflow.Ellipsis) }
                Box(Modifier.weight(1f).height(22.dp).clip(RoundedCornerShape(6.dp)).background(p.cardBg)) {
                    Row(Modifier.fillMaxSize()) {
                        Spacer(Modifier.fillMaxWidth(offset))
                        Box(Modifier.fillMaxWidth(width / (1f - offset)).fillMaxHeight().clip(RoundedCornerShape(6.dp)).background(kindGradient(a.kind).start.copy(alpha = 0.35f))) {
                            Box(Modifier.fillMaxWidth((a.overallPct ?: 0.0).toFloat().coerceIn(0f, 1f)).fillMaxHeight().background(kindGradient(a.kind).brush))
                        }
                    }
                }
                Text((a.overallPct ?: 0.0).pct(), style = Fonts.caption, color = p.textSecondary, modifier = Modifier.width(36.dp))
            }
        }
    }
}

@Composable
fun RemAnalyzersScreen(kind: RemKind) {
    val p = LocalPalette.current
    val nav = LocalNav.current
    val store = LocalRem.current
    val r by store.state.collectAsStateWithLifecycle()
    var showComplete by remember { mutableStateOf(false) }
    var query by remember { mutableStateOf("") }
    val list = r.analyzers.filter { it.kind == kind && (showComplete || !it.isComplete) && (query.isBlank() || it.serialNumber.contains(query, true) || it.currentStage.contains(query, true)) }
        .sortedWith(compareBy({ it.isComplete }, { -(it.daysInStage ?: 0) }))
    Screen(if (kind == RemKind.VISION) "VISION Analyzers" else "Analyzers", onRefresh = { store.load() }) {
        item { com.vitros.dashboard.features.inventory.SearchField(query, { query = it }, "Serial or stage") }
        item { PillSegment(listOf(false, true), showComplete, { if (it) "All" else "In progress" }) { showComplete = it } }
        item { Text("${list.size} analyzers", style = Fonts.caption, color = p.textMuted) }
        if (r.phase == LoadPhase.Loading) item { SkeletonRows() }
        else if (list.isEmpty()) item { EmptyState(Icons.Filled.Biotech, "No analyzers") }
        else items(list, key = { it.id }) { a -> AnalyzerRow(a) { nav.navigate("analyzer/${a.id}") } }
    }
}

@Composable
fun AnalyzerDetailScreen(id: String) {
    val p = LocalPalette.current
    val r by LocalRem.current.state.collectAsStateWithLifecycle()
    val a = r.analyzers.firstOrNull { it.id == id }
    if (a == null) { Screen("Analyzer") { item { EmptyState(title = "Analyzer not found") } }; return }
    val g = kindGradient(a.kind)
    Screen(a.serialNumber) {
        item {
            VitrosCard(accent = g) {
                Row(verticalAlignment = Alignment.CenterVertically) {
                    Column(Modifier.weight(1f)) { Text(a.analyzerType, style = Fonts.heading, color = p.textPrimary); Text(a.currentStage.ifEmpty { "No stage" }, style = Fonts.caption, color = p.textMuted) }
                    if (a.isComplete) TagPill("Complete", p.statusOk) else if (a.isOverSla) TagPill("Over SLA", p.statusOut)
                }
                Spacer(Modifier.height(Spacing.md))
                Row(verticalAlignment = Alignment.Bottom, horizontalArrangement = Arrangement.spacedBy(6.dp)) { Text((a.overallPct ?: 0.0).pct(), style = Fonts.display, color = p.textPrimary); Text("overall", style = Fonts.caption, color = p.textMuted, modifier = Modifier.padding(bottom = 6.dp)) }
                Spacer(Modifier.height(Spacing.sm)); ProgressRail(a.overallPct ?: 0.0, g)
            }
        }
        item { SectionHeader("Stages") }
        item {
            VitrosCard {
                Column(verticalArrangement = Arrangement.spacedBy(Spacing.md)) {
                    RemStages.stages(a.kind).forEachIndexed { i, s ->
                        val v = (a.stageProgress[s.key] ?: 0.0)
                        val current = s.label.equals(a.currentStage, true)
                        Column(verticalArrangement = Arrangement.spacedBy(4.dp)) {
                            Row(verticalAlignment = Alignment.CenterVertically) {
                                Box(Modifier.size(8.dp).clip(CircleShape).background(if (v >= 1) p.statusOk else if (current) p.chartColor(i) else p.cardBorder))
                                Spacer(Modifier.width(8.dp))
                                Text(s.label, style = if (current) Fonts.label else Fonts.caption, color = if (current) p.textPrimary else p.textSecondary, modifier = Modifier.weight(1f))
                                Text(v.pct(), style = Fonts.mono, color = p.textSecondary)
                            }
                            ProgressRail(v, if (v >= 1) BrandGradient.EMERALD else g, 4.dp)
                        }
                    }
                }
            }
        }
        item {
            VitrosCard {
                Column(verticalArrangement = Arrangement.spacedBy(Spacing.sm)) {
                    a.startDate?.let { MetricRow("Started", it.dateOnly()) }
                    a.productionOrder?.let { MetricRow("Production order", it.toString()) }
                    MetricRow("Days in stage", a.daysInStage?.toString() ?: "—", if (a.isOverSla) p.statusOut else null)
                    MetricRow("SLA", a.slaDays?.let { "$it days" } ?: "—")
                    a.progressEngineerName?.let { MetricRow("Engineer", it) }
                    a.progressUpdatedAt?.let { MetricRow("Last update", it.relative()) }
                }
            }
        }
        if (a.pendingNotes.isNotEmpty()) {
            item { SectionHeader("Pending notes") }
            items(a.pendingNotes) { n -> VitrosCard(padding = Spacing.md) { MetricRow(n.stage, "${n.count} pending", p.statusLow) } }
        }
    }
}

@Composable
fun LvccTrackerScreen() {
    val p = LocalPalette.current
    val store = LocalRem.current
    val r by store.state.collectAsStateWithLifecycle()
    var showComplete by remember { mutableStateOf(false) }
    val list = r.lvccItems.filter { showComplete || !it.isComplete }.sortedWith(compareBy({ it.isComplete }, { it.serialNumber }))
    val byStage = RemStages.lvcc.map { s -> s to r.lvccItems.count { !it.isComplete && (it.currentStage ?: "").equals(s.label, true) } }
    Screen("LVCC Tracker", onRefresh = { store.load() }) {
        item {
            Row(horizontalArrangement = Arrangement.spacedBy(Spacing.sm)) {
                KpiCard("In progress", r.lvccItems.count { !it.isComplete }.fmt(), "LVCC units", Icons.Filled.Science, BrandGradient.PINK, Modifier.weight(1f))
                KpiCard("Complete", r.lvccItems.count { it.isComplete }.fmt(), "all time", Icons.Filled.CheckCircle, BrandGradient.EMERALD, Modifier.weight(1f))
            }
        }
        item { VitrosCard { BarChart(byStage.mapIndexed { i, (s, n) -> Bar(s.label, n.toDouble(), p.chartColor(i)) }, height = 150.dp) } }
        item { PillSegment(listOf(false, true), showComplete, { if (it) "All" else "In progress" }) { showComplete = it } }
        if (list.isEmpty()) item { EmptyState(Icons.Filled.Science, "No LVCC items") }
        items(list, key = { it.id }) { item ->
            val overall = RemStages.lvcc.map { item.stageProgress[it.key] ?: 0.0 }.average()
            VitrosCard(padding = Spacing.md) {
                Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(Spacing.md)) {
                    GradientIcon(Icons.Filled.Science, BrandGradient.PINK, 36.dp)
                    Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(3.dp)) {
                        Row(horizontalArrangement = Arrangement.spacedBy(6.dp)) { Text(item.serialNumber, style = Fonts.mono, color = p.textPrimary); item.batchNumber?.let { TagPill("Batch $it") }; if (item.isComplete) TagPill("Complete", p.statusOk) }
                        Text(listOfNotNull(item.itemType, item.currentStage).joinToString(" · ").ifEmpty { "—" }, style = Fonts.caption, color = p.textMuted)
                        ProgressRail(overall, BrandGradient.PINK, 5.dp)
                    }
                    Text(overall.pct(), style = Fonts.heading, color = p.textSecondary)
                }
            }
        }
    }
}
