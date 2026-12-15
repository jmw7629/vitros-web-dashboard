package com.vitros.dashboard

import android.os.Bundle
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.activity.enableEdgeToEdge
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.runtime.*
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import com.vitros.dashboard.core.auth.AuthSession
import com.vitros.dashboard.design.LocalPalette
import com.vitros.dashboard.design.ThemeMode
import com.vitros.dashboard.design.VitrosTheme
import com.vitros.dashboard.features.auth.DeploymentSetupScreen
import com.vitros.dashboard.features.auth.RoleLoginScreen
import com.vitros.dashboard.features.auth.SplashScreen
import com.vitros.dashboard.features.shell.RootShell
import com.vitros.dashboard.store.InventoryStore
import com.vitros.dashboard.store.RemStore

val LocalSession = staticCompositionLocalOf<AuthSession> { error("No session") }
val LocalInventory = staticCompositionLocalOf<InventoryStore> { error("No inventory store") }
val LocalRem = staticCompositionLocalOf<RemStore> { error("No REM store") }
val LocalThemeController = staticCompositionLocalOf<(ThemeMode) -> Unit> { {} }

class MainActivity : ComponentActivity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        enableEdgeToEdge()
        super.onCreate(savedInstanceState)
        val app = application as VitrosApplication
        val prefs = getSharedPreferences("vitros", MODE_PRIVATE)
        setContent {
            var mode by remember { mutableStateOf(prefs.getString("themeMode", null)?.let { m -> ThemeMode.entries.firstOrNull { it.name == m } } ?: ThemeMode.DARK) }
            val setMode: (ThemeMode) -> Unit = { mode = it; prefs.edit().putString("themeMode", it.name).apply() }
            VitrosTheme(mode) {
                CompositionLocalProvider(
                    LocalSession provides app.session, LocalInventory provides app.inventory, LocalRem provides app.rem, LocalThemeController provides setMode,
                ) { RootView() }
            }
        }
    }
}

@Composable
private fun RootView() {
    val session = LocalSession.current
    val state by session.state.collectAsStateWithLifecycle()
    LaunchedEffect(Unit) { session.restore() }
    androidx.compose.foundation.layout.Box(Modifier.fillMaxSize().background(LocalPalette.current.pageBg)) {
        when {
            state.isRestoring -> SplashScreen()
            !state.isConfigured -> DeploymentSetupScreen()
            !state.isAuthenticated -> RoleLoginScreen()
            else -> RootShell()
        }
    }
}
