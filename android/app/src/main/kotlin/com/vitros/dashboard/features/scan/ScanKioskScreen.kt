package com.vitros.dashboard.features.scan

import android.Manifest
import android.content.pm.PackageManager
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.annotation.OptIn
import androidx.camera.core.CameraSelector
import androidx.camera.core.ExperimentalGetImage
import androidx.camera.core.ImageAnalysis
import androidx.camera.core.Preview
import androidx.camera.lifecycle.ProcessCameraProvider
import androidx.camera.view.PreviewView
import androidx.compose.animation.AnimatedVisibility
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.*
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.hapticfeedback.HapticFeedbackType
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.LocalHapticFeedback
import androidx.compose.ui.platform.LocalLifecycleOwner
import androidx.compose.ui.text.input.KeyboardCapitalization
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.compose.ui.viewinterop.AndroidView
import androidx.core.content.ContextCompat
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import com.google.mlkit.vision.barcode.BarcodeScanning
import com.google.mlkit.vision.common.InputImage
import com.vitros.dashboard.LocalInventory
import com.vitros.dashboard.design.*
import com.vitros.dashboard.domain.Transaction
import com.vitros.dashboard.domain.TransactionMode
import com.vitros.dashboard.features.dashboard.TransactionRow
import com.vitros.dashboard.features.dashboard.fmt
import com.vitros.dashboard.features.shell.Screen
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch
import java.time.Instant
import java.util.UUID
import java.util.concurrent.Executors

@Composable
fun ScanKioskScreen() {
    Screen("Scan Kiosk") { item { ScanKioskBody() } }
}

private data class Toast(val text: String, val ok: Boolean, val id: Long = System.nanoTime())

/** Mirrors ScanKiosk.tsx. Writes go through `inventoryActions:scanStockTransition` with a fresh correlationId. */
@Composable
fun ScanKioskBody(fixedMode: TransactionMode? = null) {
    val p = LocalPalette.current
    val store = LocalInventory.current
    val s by store.state.collectAsStateWithLifecycle()
    val scope = rememberCoroutineScope()
    val haptics = LocalHapticFeedback.current
    var mode by remember { mutableStateOf(TransactionMode.OUT) }
    var partNumber by remember { mutableStateOf("") }
    var qty by remember { mutableIntStateOf(1) }
    var serial by remember { mutableStateOf("") }
    var showCamera by remember { mutableStateOf(false) }
    var submitting by remember { mutableStateOf(false) }
    var toast by remember { mutableStateOf<Toast?>(null) }
    val recent = remember { mutableStateListOf<Transaction>() }
    val active = fixedMode ?: mode
    val matched = s.part(partNumber)
    val gradient = when (active) { TransactionMode.OUT, TransactionMode.STOCKOUT -> BrandGradient.RED; TransactionMode.IN, TransactionMode.RECEIVE -> BrandGradient.EMERALD; TransactionMode.ADJUST -> BrandGradient.AMBER }
    val canSubmit = partNumber.isNotBlank() && (if (active == TransactionMode.ADJUST) qty >= 0 else active == TransactionMode.STOCKOUT || qty > 0) && !submitting
    LaunchedEffect(toast) { if (toast != null) { delay(2500); toast = null } }

    Column(verticalArrangement = Arrangement.spacedBy(Spacing.lg)) {
        if (fixedMode == null) PillSegment(listOf(TransactionMode.OUT, TransactionMode.IN, TransactionMode.RECEIVE, TransactionMode.ADJUST, TransactionMode.STOCKOUT), mode, { it.label }) { mode = it }

        VitrosCard(accent = gradient) {
            Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(Spacing.sm)) {
                OutlinedTextField(partNumber, { partNumber = it.uppercase() }, Modifier.weight(1f), placeholder = { Text("Part number", color = p.textMuted) }, singleLine = true,
                    textStyle = Fonts.mono.copy(fontSize = 20.sp), keyboardOptions = KeyboardOptions(capitalization = KeyboardCapitalization.Characters),
                    trailingIcon = { if (partNumber.isNotEmpty()) IconButton({ partNumber = "" }) { Icon(Icons.Filled.Cancel, "Clear", tint = p.textMuted) } },
                    shape = RoundedCornerShape(Spacing.radiusSmall),
                    colors = OutlinedTextFieldDefaults.colors(focusedContainerColor = p.inputBg, unfocusedContainerColor = p.inputBg, focusedBorderColor = p.accent, unfocusedBorderColor = p.cardBorder, focusedTextColor = p.textPrimary, unfocusedTextColor = p.textPrimary))
                GradientIcon(Icons.Filled.QrCodeScanner, BrandGradient.INDIGO, 48.dp, Modifier.pressable { showCamera = true })
            }
            Spacer(Modifier.height(Spacing.md))
            AnimatedVisibility(matched != null) {
                matched?.let { part ->
                    Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(Spacing.md)) {
                        Box(Modifier.width(4.dp).height(36.dp).clip(RoundedCornerShape(2.dp)).background(p.statusColor(part.status)))
                        Column(Modifier.weight(1f)) {
                            Text(part.description, style = Fonts.label, color = p.textPrimary, maxLines = 1, overflow = TextOverflow.Ellipsis)
                            Text("${part.binLocation.ifEmpty { "No bin" }} · min ${part.minQty} · max ${part.maxQty}", style = Fonts.caption, color = p.textMuted)
                        }
                        Column(horizontalAlignment = Alignment.End) { Text(part.qoh.fmt(), style = Fonts.kpi, color = p.textPrimary); StatusBadge(part.status) }
                    }
                }
            }
            if (matched == null && partNumber.isNotBlank() && s.parts.isNotEmpty()) Row(horizontalArrangement = Arrangement.spacedBy(6.dp)) { Icon(Icons.Filled.HelpOutline, null, tint = p.statusLow, modifier = Modifier.size(16.dp)); Text("Unknown part — the server will reject it if it does not exist.", style = Fonts.caption, color = p.statusLow) }
            Spacer(Modifier.height(Spacing.md))
            Row(verticalAlignment = Alignment.CenterVertically) {
                Text(if (active == TransactionMode.ADJUST) "Set quantity to" else "Quantity", style = Fonts.label, color = p.textSecondary, modifier = Modifier.weight(1f))
                Stepper(qty, enabled = active != TransactionMode.STOCKOUT) { qty = it.coerceIn(0, 99_999) }
            }
            if (active == TransactionMode.OUT) {
                Spacer(Modifier.height(Spacing.md))
                OutlinedTextField(serial, { serial = it.uppercase() }, Modifier.fillMaxWidth(), placeholder = { Text("Analyzer serial (optional)", color = p.textMuted) }, singleLine = true, textStyle = Fonts.mono, shape = RoundedCornerShape(Spacing.radiusSmall),
                    colors = OutlinedTextFieldDefaults.colors(focusedContainerColor = p.inputBg, unfocusedContainerColor = p.inputBg, focusedBorderColor = p.accent, unfocusedBorderColor = p.cardBorder, focusedTextColor = p.textPrimary, unfocusedTextColor = p.textPrimary))
            }
            Spacer(Modifier.height(Spacing.lg))
            val label = when (active) { TransactionMode.OUT -> "Consume $qty"; TransactionMode.IN -> "Stock In $qty"; TransactionMode.RECEIVE -> "Receive $qty"; TransactionMode.ADJUST -> "Adjust to $qty"; TransactionMode.STOCKOUT -> "Report Stock-Out" }
            PrimaryButton(label, gradient, enabled = canSubmit, loading = submitting, icon = Icons.Filled.CheckCircle) {
                submitting = true
                val pn = partNumber.trim()
                val before = matched?.qoh ?: 0
                scope.launch {
                    try {
                        store.scan(pn, active, if (active == TransactionMode.STOCKOUT) 0 else qty, serial)
                        val after = store.state.value.part(pn)?.qoh ?: before
                        recent.add(0, Transaction(UUID.randomUUID().toString(), Instant.now(), "", active.name, pn, matched?.description ?: "", qty, before, after, "pending"))
                        haptics.performHapticFeedback(HapticFeedbackType.LongPress)
                        toast = Toast("${active.label} posted · $pn", true)
                        partNumber = ""; serial = ""; if (active != TransactionMode.ADJUST) qty = 1
                    } catch (e: Exception) {
                        toast = Toast(e.message ?: "Failed", false)
                    }
                    submitting = false
                }
            }
        }

        toast?.let { t ->
            Row(Modifier.fillMaxWidth().clip(CircleShape).background((if (t.ok) BrandGradient.EMERALD else BrandGradient.RED).brush).padding(horizontal = Spacing.lg, vertical = Spacing.md), verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                Icon(if (t.ok) Icons.Filled.Verified else Icons.Filled.Warning, null, tint = Color.White); Text(t.text, style = Fonts.label, color = Color.White)
            }
        }

        if (recent.isNotEmpty()) {
            SectionHeader("This session", "${recent.size} posted")
            VitrosCard(padding = 0.dp) { recent.forEach { tx -> TransactionRow(tx); HorizontalDivider(color = p.cardBorder) } }
        }
    }

    if (showCamera) BarcodeScannerDialog(onDismiss = { showCamera = false }) { value -> partNumber = value.uppercase(); showCamera = false; haptics.performHapticFeedback(HapticFeedbackType.LongPress) }
}

@Composable
private fun Stepper(value: Int, enabled: Boolean, onChange: (Int) -> Unit) {
    val p = LocalPalette.current
    Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(Spacing.sm)) {
        FilledTonalIconButton({ onChange(value - 1) }, enabled = enabled && value > 0) { Icon(Icons.Filled.Remove, "Decrease") }
        Text(value.fmt(), style = Fonts.kpi, color = p.textPrimary, modifier = Modifier.widthIn(min = 56.dp), textAlign = androidx.compose.ui.text.style.TextAlign.Center)
        FilledTonalIconButton({ onChange(value + 1) }, enabled = enabled) { Icon(Icons.Filled.Add, "Increase") }
    }
}

/** Full-screen CameraX preview with ML Kit barcode analysis. */
@OptIn(ExperimentalGetImage::class)
@Composable
fun BarcodeScannerDialog(onDismiss: () -> Unit, onScan: (String) -> Unit) {
    val context = LocalContext.current
    val lifecycle = LocalLifecycleOwner.current
    var granted by remember { mutableStateOf(ContextCompat.checkSelfPermission(context, Manifest.permission.CAMERA) == PackageManager.PERMISSION_GRANTED) }
    val launcher = rememberLauncherForActivityResult(ActivityResultContracts.RequestPermission()) { granted = it }
    LaunchedEffect(Unit) { if (!granted) launcher.launch(Manifest.permission.CAMERA) }
    val executor = remember { Executors.newSingleThreadExecutor() }
    DisposableEffect(Unit) { onDispose { executor.shutdown() } }

    androidx.compose.ui.window.Dialog(onDismissRequest = onDismiss, properties = androidx.compose.ui.window.DialogProperties(usePlatformDefaultWidth = false)) {
        Box(Modifier.fillMaxSize().background(Color.Black)) {
            if (granted) {
                AndroidView(factory = { ctx ->
                    val view = PreviewView(ctx)
                    val scanner = BarcodeScanning.getClient()
                    var lastValue: String? = null
                    var lastTime = 0L
                    ProcessCameraProvider.getInstance(ctx).apply {
                        addListener({
                            val provider = get()
                            val preview = Preview.Builder().build().also { it.surfaceProvider = view.surfaceProvider }
                            val analysis = ImageAnalysis.Builder().setBackpressureStrategy(ImageAnalysis.STRATEGY_KEEP_ONLY_LATEST).build()
                            analysis.setAnalyzer(executor) { proxy ->
                                val media = proxy.image
                                if (media == null) { proxy.close(); return@setAnalyzer }
                                scanner.process(InputImage.fromMediaImage(media, proxy.imageInfo.rotationDegrees))
                                    .addOnSuccessListener { codes ->
                                        val value = codes.firstNotNullOfOrNull { it.rawValue?.trim()?.takeIf { v -> v.isNotEmpty() } }
                                        if (value != null && (value != lastValue || System.currentTimeMillis() - lastTime > 1500)) {
                                            lastValue = value; lastTime = System.currentTimeMillis()
                                            view.post { onScan(value) }
                                        }
                                    }
                                    .addOnCompleteListener { proxy.close() }
                            }
                            provider.unbindAll()
                            provider.bindToLifecycle(lifecycle, CameraSelector.DEFAULT_BACK_CAMERA, preview, analysis)
                        }, ContextCompat.getMainExecutor(ctx))
                    }
                    view
                }, modifier = Modifier.fillMaxSize())
                Text("Align the barcode inside the frame", style = Fonts.caption, color = Color.White, modifier = Modifier.align(Alignment.BottomCenter).padding(bottom = 48.dp).clip(CircleShape).background(Color.Black.copy(alpha = 0.55f)).padding(10.dp))
            } else {
                Column(Modifier.align(Alignment.Center), horizontalAlignment = Alignment.CenterHorizontally) {
                    Icon(Icons.Filled.NoPhotography, null, tint = Color.White, modifier = Modifier.size(40.dp))
                    Text("Camera permission is required to scan.", color = Color.White, style = Fonts.label)
                }
            }
            IconButton(onDismiss, Modifier.align(Alignment.TopEnd).padding(Spacing.md)) { Icon(Icons.Filled.Close, "Close", tint = Color.White) }
        }
    }
}
