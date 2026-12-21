package com.vitros.dashboard.features.settings

import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.*
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.unit.dp
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import com.vitros.dashboard.BuildConfig
import com.vitros.dashboard.LocalInventory
import com.vitros.dashboard.LocalSession
import com.vitros.dashboard.LocalThemeController
import com.vitros.dashboard.design.*
import com.vitros.dashboard.features.dashboard.fmt
import com.vitros.dashboard.features.dashboard.short
import com.vitros.dashboard.features.shell.Screen
import kotlinx.coroutines.launch

@Composable
fun SettingsScreen() {
    val p = LocalPalette.current
    val mode = LocalThemeMode.current
    val setMode = LocalThemeController.current
    val session = LocalSession.current
    val auth by session.state.collectAsStateWithLifecycle()
    val inv by LocalInventory.current.state.collectAsStateWithLifecycle()
    val scope = rememberCoroutineScope()
    var confirmSignOut by remember { mutableStateOf(false) }
    var editing by remember { mutableStateOf(false) }
    var draft by remember { mutableStateOf("") }
    var urlError by remember { mutableStateOf<String?>(null) }

    Screen("Settings") {
        item { SectionHeader("Appearance", "Mirrors the web theme palettes") }
        items(ThemeMode.entries.chunked(2)) { row ->
            Row(horizontalArrangement = Arrangement.spacedBy(Spacing.sm)) {
                row.forEach { m ->
                    val pal = m.palette; val active = m == mode
                    Row(Modifier.weight(1f).clip(RoundedCornerShape(Spacing.radius)).background(p.cardBg).border(if (active) 2.dp else 1.dp, if (active) p.accent else p.cardBorder, RoundedCornerShape(Spacing.radius)).pressable { setMode(m) }.padding(Spacing.md), verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(Spacing.sm)) {
                        Row(horizontalArrangement = Arrangement.spacedBy(3.dp)) { listOf(pal.pageBg, pal.accent, pal.statusOk, pal.chart[1]).forEach { c -> Box(Modifier.size(14.dp).clip(CircleShape).background(c).border(1.dp, pal.cardBorder, CircleShape)) } }
                        Text(m.label, style = Fonts.label, color = p.textPrimary, modifier = Modifier.weight(1f))
                        if (active) Icon(Icons.Filled.CheckCircle, null, tint = p.accent, modifier = Modifier.size(18.dp))
                    }
                }
            }
        }
        item { SectionHeader("Account") }
        item { VitrosCard { Column(verticalArrangement = Arrangement.spacedBy(Spacing.sm)) { MetricRow("Name", auth.user?.name ?: "—"); MetricRow("Role", auth.role.title); auth.user?.email?.let { MetricRow("Email", it) } } } }
        item { OutlinedButton({ confirmSignOut = true }, Modifier.fillMaxWidth(), colors = ButtonDefaults.outlinedButtonColors(contentColor = p.statusOut)) { Icon(Icons.Filled.Logout, null); Spacer(Modifier.width(8.dp)); Text("Sign out") } }
        item { SectionHeader("Connection") }
        item {
            VitrosCard {
                Column(verticalArrangement = Arrangement.spacedBy(Spacing.sm)) {
                    MetricRow("Deployment", auth.deploymentUrl?.removePrefix("https://") ?: "—")
                    inv.lastLoaded?.let { MetricRow("Last sync", it.short()) }
                    MetricRow("Parts cached", inv.parts.size.fmt())
                    if (editing) {
                        OutlinedTextField(draft, { draft = it; urlError = null }, Modifier.fillMaxWidth(), singleLine = true, isError = urlError != null, textStyle = Fonts.mono, placeholder = { Text("https://…convex.cloud", color = p.textMuted) })
                        urlError?.let { Text(it, style = Fonts.caption, color = p.statusOut) }
                        Row(horizontalArrangement = Arrangement.spacedBy(Spacing.sm)) {
                            Button({ scope.launch { val message = session.connect(draft); if (message == null) { editing = false; session.signOut() } else urlError = message } }) { Text("Save") }
                            OutlinedButton({ editing = false; urlError = null }) { Text("Cancel") }
                        }
                        Text("Changing the deployment signs you out.", style = Fonts.caption, color = p.textMuted)
                    } else TextButton({ draft = auth.deploymentUrl ?: ""; editing = true }) { Text("Change deployment URL", style = Fonts.caption) }
                }
            }
        }
        item { SectionHeader("About") }
        item { VitrosCard { Column(verticalArrangement = Arrangement.spacedBy(Spacing.sm)) { MetricRow("App", "VITROS for Android"); MetricRow("Version", "${BuildConfig.VERSION_NAME} (${BuildConfig.VERSION_CODE})"); MetricRow("Invariants", "Ledger · No SAP posting · Server RBAC") } } }
    }
    if (confirmSignOut) AlertDialog(onDismissRequest = { confirmSignOut = false }, title = { Text("Sign out of VITROS?") },
        confirmButton = { TextButton({ confirmSignOut = false; scope.launch { session.signOut() } }) { Text("Sign out", color = p.statusOut) } },
        dismissButton = { TextButton({ confirmSignOut = false }) { Text("Cancel") } })
}
