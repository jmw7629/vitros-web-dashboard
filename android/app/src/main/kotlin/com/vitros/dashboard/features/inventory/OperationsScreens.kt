package com.vitros.dashboard.features.inventory

import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.layout.*
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.*
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import com.vitros.dashboard.LocalInventory
import com.vitros.dashboard.LocalSession
import com.vitros.dashboard.core.auth.UserRole
import com.vitros.dashboard.design.*
import com.vitros.dashboard.domain.TransactionMode
import com.vitros.dashboard.features.dashboard.*
import com.vitros.dashboard.features.scan.ScanKioskBody
import com.vitros.dashboard.features.shell.Screen
import kotlinx.coroutines.launch
import java.time.Instant

private enum class SapFilter(val label: String) { PENDING("pending"), READY("ready"), EXPORTED("exported"), ALL("all") }

/** Staging-only. Marks records Ready/Exported through server actions; the app never posts to SAP. */
@Composable
fun SapStagingScreen() {
    val p = LocalPalette.current
    val store = LocalInventory.current
    val s by store.state.collectAsStateWithLifecycle()
    val auth by LocalSession.current.state.collectAsStateWithLifecycle()
    val scope = rememberCoroutineScope()
    var filter by remember { mutableStateOf(SapFilter.PENDING) }
    var selection by remember { mutableStateOf(setOf<String>()) }
    var busy by remember { mutableStateOf(false) }
    var error by remember { mutableStateOf<String?>(null) }
    val canWrite = auth.role == UserRole.SUPERUSER
    val rows = if (filter == SapFilter.ALL) s.sapRecords else s.sapRecords.filter { it.exportStatus == filter.label }
    fun perform(block: suspend () -> Unit) { busy = true; error = null; scope.launch { try { block(); selection = emptySet() } catch (e: Exception) { error = e.message }; busy = false } }

    Screen("SAP Staging", onRefresh = { store.load() }) {
        item { Row(horizontalArrangement = Arrangement.spacedBy(6.dp)) { Icon(Icons.Filled.Info, null, tint = p.textMuted, modifier = Modifier.size(16.dp)); Text("Browser and app never post to SAP. Records are staged for the asynchronous SAP worker.", style = Fonts.caption, color = p.textMuted) } }
        item { PillSegment(SapFilter.entries, filter, { it.label.replaceFirstChar { c -> c.uppercase() } }) { filter = it; selection = emptySet() } }
        if (canWrite && selection.isNotEmpty()) item {
            Row(horizontalArrangement = Arrangement.spacedBy(Spacing.sm)) {
                if (filter == SapFilter.PENDING) Box(Modifier.weight(1f)) { PrimaryButton("Mark ${selection.size} Ready", BrandGradient.AMBER, enabled = !busy, loading = busy, icon = Icons.Filled.CheckCircle) { perform { store.markSapReady(selection.toList()) } } }
                if (filter == SapFilter.READY) Box(Modifier.weight(1f)) { PrimaryButton("Mark ${selection.size} Exported", BrandGradient.EMERALD, enabled = !busy, loading = busy, icon = Icons.Filled.Upload) { perform { store.markSapExported(selection.toList()) } } }
                OutlinedButton({ selection = emptySet() }) { Text("Clear") }
            }
        }
        error?.let { e -> item { Text(e, style = Fonts.caption, color = p.statusOut) } }
        if (rows.isEmpty()) item { EmptyState(Icons.Filled.Assignment, "No ${filter.label} records") }
        items(rows, key = { it.id }) { r ->
            val selectable = canWrite && filter != SapFilter.ALL && filter != SapFilter.EXPORTED
            VitrosCard(padding = Spacing.md, onClick = if (selectable) ({ selection = if (r.id in selection) selection - r.id else selection + r.id }) else null) {
                Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(Spacing.md)) {
                    if (selectable) Icon(if (r.id in selection) Icons.Filled.CheckCircle else Icons.Filled.RadioButtonUnchecked, null, tint = if (r.id in selection) p.accent else p.textMuted)
                    Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(3.dp)) {
                        Row(horizontalArrangement = Arrangement.spacedBy(6.dp), verticalAlignment = Alignment.CenterVertically) {
                            Text(r.partNumber, style = Fonts.mono, color = p.textPrimary); TagPill(r.movementType, p.accent)
                            TagPill(r.exportStatus, when (r.exportStatus) { "exported" -> p.statusOk; "ready" -> p.statusLow; else -> p.textMuted })
                        }
                        Text("${r.mode} · ${r.plantCode}/${r.storageLocation} · ${r.timestamp.short()}", style = Fonts.caption, color = p.textMuted, maxLines = 1, overflow = TextOverflow.Ellipsis)
                    }
                    Text("%+d".format(r.qty), style = Fonts.heading, color = if (r.qty < 0) p.statusOut else p.statusOk)
                }
            }
        }
    }
}

@Composable
fun CycleCountScreen() {
    val p = LocalPalette.current
    val store = LocalInventory.current
    val s by store.state.collectAsStateWithLifecycle()
    val now = Instant.now()
    val due = s.cycleSchedules.filter { (it.nextDue ?: Instant.MAX) <= now }
    Screen("Cycle Count", onRefresh = { store.load() }) {
        item {
            Row(horizontalArrangement = Arrangement.spacedBy(Spacing.sm)) {
                KpiCard("Schedules", s.cycleSchedules.size.fmt(), "${due.size} due now", Icons.Filled.EventRepeat, BrandGradient.EMERALD_DEEP, Modifier.weight(1f))
                KpiCard("Results", s.cycleResults.size.fmt(), "${s.cycleResults.count { it.variance != 0 }} with variance", Icons.Filled.Checklist, BrandGradient.TEAL, Modifier.weight(1f))
            }
        }
        item { SectionHeader("Schedules") }
        if (s.cycleSchedules.isEmpty()) item { EmptyState(Icons.Filled.CalendarMonth, "No schedules", "Create schedules in the web dashboard.") }
        items(s.cycleSchedules, key = { it.id }) { sch ->
            val isDue = (sch.nextDue ?: Instant.MAX) <= now
            VitrosCard(accent = if (isDue) BrandGradient.AMBER else null) {
                Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(Spacing.md)) {
                    GradientIcon(if (isDue) Icons.Filled.Notifications else Icons.Filled.CalendarMonth, if (isDue) BrandGradient.AMBER else BrandGradient.EMERALD_DEEP, 36.dp)
                    Column(Modifier.weight(1f)) { Text(sch.name, style = Fonts.heading, color = p.textPrimary); Text("${sch.frequency.replaceFirstChar { it.uppercase() }} · ${sch.partCount} parts", style = Fonts.caption, color = p.textMuted) }
                    sch.nextDue?.let { Text(it.relative(), style = Fonts.caption, color = if (isDue) p.statusLow else p.textSecondary) }
                }
            }
        }
        item { SectionHeader("Recent results") }
        items(s.cycleResults.take(20), key = { it.id }) { r ->
            VitrosCard {
                Row(verticalAlignment = Alignment.CenterVertically) {
                    Text(r.partNumber, style = Fonts.mono, color = p.textPrimary, modifier = Modifier.weight(1f))
                    Text("${r.counted} / ${r.expected}", style = Fonts.mono, color = p.textSecondary); Spacer(Modifier.width(Spacing.md))
                    Text("%+d".format(r.variance), style = Fonts.heading, color = if (r.variance == 0) p.statusOk else p.statusOut, modifier = Modifier.width(48.dp))
                }
            }
        }
    }
}

/** Receive scanned parts. Packing-list OCR stays in the web client (server-side OpenAI). */
@Composable
fun IncomingStockScreen() {
    val p = LocalPalette.current
    Screen("Incoming Stock Intake") {
        item { Text("Receive parts by scanning or entering a part number. Packing-list OCR review runs in the web dashboard.", style = Fonts.caption, color = p.textMuted) }
        item { ScanKioskBody(fixedMode = TransactionMode.RECEIVE) }
    }
}
