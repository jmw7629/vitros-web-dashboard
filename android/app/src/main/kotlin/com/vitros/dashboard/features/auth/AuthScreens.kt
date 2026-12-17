package com.vitros.dashboard.features.auth

import androidx.compose.animation.AnimatedVisibility
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.ArrowForward
import androidx.compose.material.icons.filled.Badge
import androidx.compose.material.icons.filled.ExpandMore
import androidx.compose.material.icons.filled.LockOpen
import androidx.compose.material.icons.filled.WorkspacePremium
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.input.KeyboardCapitalization
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.text.input.PasswordVisualTransformation
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import com.vitros.dashboard.LocalSession
import com.vitros.dashboard.core.auth.RoleCredential
import com.vitros.dashboard.core.network.Deployment
import com.vitros.dashboard.design.*
import kotlinx.coroutines.launch

/** Multicolor brand mark: four stacked gradient tiles, one per product line. */
@Composable
fun BrandMark(size: Int = 64) {
    val tile = (size * 0.46f).dp
    val gap = (size * 0.08f).dp
    Column(verticalArrangement = Arrangement.spacedBy(gap)) {
        listOf(listOf(BrandGradient.INDIGO, BrandGradient.TEAL), listOf(BrandGradient.AMBER, BrandGradient.PINK)).forEach { row ->
            Row(horizontalArrangement = Arrangement.spacedBy(gap)) {
                row.forEach { g -> Box(Modifier.size(tile).clip(RoundedCornerShape(tile * 0.3f)).background(g.brush)) }
            }
        }
    }
}

@Composable
fun SplashScreen() {
    val p = LocalPalette.current
    Column(Modifier.fillMaxSize(), horizontalAlignment = Alignment.CenterHorizontally, verticalArrangement = Arrangement.Center) {
        BrandMark(88)
        Spacer(Modifier.height(Spacing.lg))
        Text("VITROS", style = Fonts.display.copy(letterSpacing = 6.sp), color = p.textPrimary)
        Spacer(Modifier.height(Spacing.lg))
        CircularProgressIndicator(color = p.accent)
    }
}

@Composable
private fun VitrosTextField(value: String, onValueChange: (String) -> Unit, placeholder: String, modifier: Modifier = Modifier, keyboardOptions: KeyboardOptions = KeyboardOptions.Default, password: Boolean = false, mono: Boolean = false, error: Boolean = false) {
    val p = LocalPalette.current
    OutlinedTextField(
        value, onValueChange, modifier.fillMaxWidth(), placeholder = { Text(placeholder, color = p.textMuted) },
        singleLine = true, keyboardOptions = keyboardOptions, isError = error,
        visualTransformation = if (password) PasswordVisualTransformation() else androidx.compose.ui.text.input.VisualTransformation.None,
        textStyle = if (mono) Fonts.mono.copy(fontSize = 16.sp) else Fonts.body,
        shape = RoundedCornerShape(Spacing.radiusSmall),
        colors = OutlinedTextFieldDefaults.colors(focusedContainerColor = p.inputBg, unfocusedContainerColor = p.inputBg, focusedBorderColor = p.accent, unfocusedBorderColor = p.cardBorder, focusedTextColor = p.textPrimary, unfocusedTextColor = p.textPrimary),
    )
}

/** First-run: the public Convex deployment URL (same as VITE_CONVEX_URL). Not a secret. */
@Composable
fun DeploymentSetupScreen() {
    val p = LocalPalette.current
    val session = LocalSession.current
    val scope = rememberCoroutineScope()
    var url by remember { mutableStateOf(Deployment.PRODUCTION) }
    var error by remember { mutableStateOf<String?>(null) }
    var connecting by remember { mutableStateOf(false) }
    Column(Modifier.fillMaxSize().padding(Spacing.xl).verticalScroll(rememberScrollState()), horizontalAlignment = Alignment.CenterHorizontally, verticalArrangement = Arrangement.Center) {
        BrandMark(80)
        Spacer(Modifier.height(Spacing.xl))
        Text("Connect to VITROS", style = Fonts.title, color = p.textPrimary)
        Spacer(Modifier.height(Spacing.sm))
        Text("Confirm the Convex deployment URL. It is the public VITE_CONVEX_URL of the web dashboard; the production deployment is pre-filled.", style = Fonts.caption, color = p.textSecondary, textAlign = TextAlign.Center)
        Spacer(Modifier.height(Spacing.xl))
        VitrosTextField(url, { url = it; error = null }, "https://your-deployment.convex.cloud", keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Uri), mono = true, error = error != null)
        error?.let { Text(it, style = Fonts.caption, color = p.statusOut, modifier = Modifier.padding(top = Spacing.sm)) }
        Spacer(Modifier.height(Spacing.lg))
        if (connecting) CircularProgressIndicator(color = p.accent, modifier = Modifier.padding(bottom = Spacing.sm))
        PrimaryButton(if (connecting) "Connecting…" else "Continue", BrandGradient.INDIGO, enabled = url.isNotBlank() && !connecting) {
            connecting = true
            scope.launch { error = session.connect(url); connecting = false }
        }
    }
}

/** Mirrors src/pages/RoleLogin.tsx. The server resolves identity and issues the role. */
@Composable
fun RoleLoginScreen() {
    val p = LocalPalette.current
    val session = LocalSession.current
    val state by session.state.collectAsStateWithLifecycle()
    val scope = rememberCoroutineScope()
    var initials by remember { mutableStateOf("") }
    var password by remember { mutableStateOf("") }
    var showSuperuser by remember { mutableStateOf(false) }

    Column(Modifier.fillMaxSize().verticalScroll(rememberScrollState()).padding(Spacing.lg), horizontalAlignment = Alignment.CenterHorizontally, verticalArrangement = Arrangement.spacedBy(Spacing.xl)) {
        Spacer(Modifier.height(Spacing.xxl))
        BrandMark(72)
        Column(horizontalAlignment = Alignment.CenterHorizontally) {
            Text("REM Command Center", style = Fonts.title, color = p.textPrimary)
            Text("Dashboard & Scan Kiosk", style = Fonts.caption, color = p.textMuted)
        }

        VitrosCard(accent = BrandGradient.INDIGO) {
            Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(Spacing.md)) {
                GradientIcon(Icons.Filled.Badge, BrandGradient.INDIGO, 44.dp)
                Column { Text("Engineer", style = Fonts.heading, color = p.textPrimary); Text("Employee identity · No password required", style = Fonts.caption, color = p.textMuted) }
            }
            Spacer(Modifier.height(Spacing.md))
            VitrosTextField(initials, { v -> initials = v.filter { it.isLetter() }.take(4).uppercase() }, "Initials", keyboardOptions = KeyboardOptions(capitalization = KeyboardCapitalization.Characters), mono = true)
            Spacer(Modifier.height(Spacing.md))
            PrimaryButton("Enter as Engineer", BrandGradient.INDIGO, enabled = initials.length >= 2 && !state.isSigningIn, loading = state.isSigningIn, icon = Icons.Filled.ArrowForward) {
                scope.launch { session.signIn(RoleCredential.Engineer(initials)) }
            }
        }

        VitrosCard(accent = BrandGradient.AMBER) {
            Row(Modifier.fillMaxWidth().pressable { showSuperuser = !showSuperuser }, verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(Spacing.md)) {
                GradientIcon(Icons.Filled.WorkspacePremium, BrandGradient.AMBER, 44.dp)
                Column(Modifier.weight(1f)) { Text("Superuser", style = Fonts.heading, color = p.textPrimary); Text("Full configuration and SAP access", style = Fonts.caption, color = p.textMuted) }
                Icon(Icons.Filled.ExpandMore, null, tint = p.textMuted)
            }
            AnimatedVisibility(showSuperuser) {
                Column {
                    Spacer(Modifier.height(Spacing.md))
                    VitrosTextField(password, { password = it }, "Password", keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Password), password = true)
                    Spacer(Modifier.height(Spacing.md))
                    PrimaryButton("Verify & Enter", BrandGradient.AMBER, enabled = password.isNotEmpty() && !state.isSigningIn, loading = state.isSigningIn, icon = Icons.Filled.LockOpen) {
                        scope.launch { session.signIn(RoleCredential.Superuser(password)); password = "" }
                    }
                }
            }
        }

        state.lastError?.let { err ->
            Text(err, style = Fonts.caption, color = p.statusOut, modifier = Modifier.fillMaxWidth().clip(RoundedCornerShape(Spacing.radiusSmall)).background(p.statusOut.copy(alpha = 0.12f)).padding(Spacing.md))
        }
        Column(horizontalAlignment = Alignment.CenterHorizontally) {
            Text(state.deploymentUrl?.removePrefix("https://") ?: "", style = Fonts.mono, color = p.textMuted)
            TextButton({ session.resetDeployment() }) { Text("Change deployment…", style = Fonts.caption, color = p.accent) }
        }
    }
}
