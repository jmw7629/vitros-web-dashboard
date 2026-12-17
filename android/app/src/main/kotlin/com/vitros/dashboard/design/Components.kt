package com.vitros.dashboard.design

import androidx.compose.ui.composed
import androidx.compose.animation.animateContentSize
import androidx.compose.animation.core.animateFloatAsState
import androidx.compose.animation.core.spring
import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.foundation.interaction.collectIsPressedAsState
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.ErrorOutline
import androidx.compose.material.icons.filled.Inbox
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.scale
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import com.vitros.dashboard.domain.StockStatus

object Spacing { val xs = 4.dp; val sm = 8.dp; val md = 12.dp; val lg = 16.dp; val xl = 24.dp; val xxl = 32.dp; val radius = 14.dp; val radiusSmall = 10.dp }

/** Base surface: palette card background, hairline border, optional gradient wash. */
@Composable
fun VitrosCard(modifier: Modifier = Modifier, accent: BrandGradient? = null, padding: Dp = Spacing.lg, onClick: (() -> Unit)? = null, content: @Composable ColumnScope.() -> Unit) {
    val p = LocalPalette.current
    val dark = LocalThemeMode.current.isDark
    val shape = RoundedCornerShape(Spacing.radius)
    var m = modifier.fillMaxWidth().clip(shape).background(p.cardBg)
    if (accent != null) m = m.background(accent.wash(dark))
    m = m.border(1.dp, p.cardBorder, shape)
    if (onClick != null) m = m.pressable(onClick)
    Column(m.padding(padding), content = content)
}

/** Tactile press: scale + dim with spring return. */
fun Modifier.pressable(onClick: () -> Unit): Modifier = composed {
    val interaction = remember { MutableInteractionSource() }
    val pressed by interaction.collectIsPressedAsState()
    val scale by animateFloatAsState(if (pressed) 0.97f else 1f, spring(dampingRatio = 0.6f), label = "press")
    this.scale(scale).clickable(interactionSource = interaction, indication = null, onClick = onClick)
}

@Composable
fun SectionHeader(title: String, subtitle: String? = null, trailing: @Composable (() -> Unit)? = null) {
    val p = LocalPalette.current
    Row(Modifier.fillMaxWidth().padding(horizontal = Spacing.xs), verticalAlignment = Alignment.CenterVertically) {
        Column(Modifier.weight(1f)) {
            Text(title, style = Fonts.heading, color = p.textPrimary)
            if (subtitle != null) Text(subtitle, style = Fonts.caption, color = p.textMuted)
        }
        trailing?.invoke()
    }
}

/** 3D-style gradient icon tile, the signature VITROS affordance. */
@Composable
fun GradientIcon(icon: ImageVector, gradient: BrandGradient, size: Dp = 40.dp, modifier: Modifier = Modifier) {
    Box(
        modifier.size(size).clip(RoundedCornerShape(size * 0.28f)).background(gradient.brush)
            .border(1.dp, Color.White.copy(alpha = 0.25f), RoundedCornerShape(size * 0.28f)),
        contentAlignment = Alignment.Center,
    ) {
        Icon(icon, contentDescription = null, tint = Color.White, modifier = Modifier.size(size * 0.5f))
    }
}

@Composable
fun StatusBadge(status: StockStatus) {
    val p = LocalPalette.current
    val c = p.statusColor(status)
    Text(
        status.name, style = Fonts.caption, color = c,
        modifier = Modifier.clip(CircleShape).background(c.copy(alpha = 0.14f)).border(1.dp, c.copy(alpha = 0.4f), CircleShape).padding(horizontal = 8.dp, vertical = 3.dp),
    )
}

@Composable
fun TagPill(text: String, color: Color? = null) {
    val p = LocalPalette.current
    val c = color ?: p.textSecondary
    Text(text, style = Fonts.caption, color = c, maxLines = 1, overflow = TextOverflow.Ellipsis,
        modifier = Modifier.clip(CircleShape).background((color ?: p.textMuted).copy(alpha = 0.12f)).padding(horizontal = 8.dp, vertical = 3.dp))
}

@Composable
fun ProgressRail(value: Double, gradient: BrandGradient = BrandGradient.TEAL, height: Dp = 8.dp, modifier: Modifier = Modifier) {
    val p = LocalPalette.current
    val target = value.coerceIn(0.0, 1.0).toFloat()
    val animated by animateFloatAsState(target, spring(stiffness = 300f), label = "rail")
    Box(modifier.fillMaxWidth().height(height).clip(CircleShape).background(p.cardBorder)) {
        Box(Modifier.fillMaxHeight().fillMaxWidth(animated.coerceAtLeast(0.02f)).clip(CircleShape).background(gradient.brush))
    }
}

@Composable
fun KpiCard(title: String, value: String, subtitle: String? = null, icon: ImageVector, gradient: BrandGradient, modifier: Modifier = Modifier, onClick: (() -> Unit)? = null) {
    val p = LocalPalette.current
    val dark = LocalThemeMode.current.isDark
    val shape = RoundedCornerShape(Spacing.radius)
    var m = modifier.clip(shape).background(p.cardBg).background(gradient.wash(dark)).border(1.dp, p.cardBorder, shape)
    if (onClick != null) m = m.pressable(onClick)
    Row(m.padding(Spacing.md), horizontalArrangement = Arrangement.spacedBy(Spacing.md)) {
        Box(Modifier.width(4.dp).height(72.dp).clip(RoundedCornerShape(2.dp)).background(gradient.brush))
        Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(Spacing.sm)) {
            Row(verticalAlignment = Alignment.CenterVertically) {
                Text(title.uppercase(), style = Fonts.eyebrow, color = p.textMuted, maxLines = 1, modifier = Modifier.weight(1f))
                GradientIcon(icon, gradient, 30.dp)
            }
            Text(value, style = Fonts.kpi, color = p.textPrimary, maxLines = 1)
            if (subtitle != null) Text(subtitle, style = Fonts.caption, color = p.textSecondary, maxLines = 1, overflow = TextOverflow.Ellipsis)
        }
    }
}

@Composable
fun MetricRow(label: String, value: String, color: Color? = null) {
    val p = LocalPalette.current
    Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween) {
        Text(label, style = Fonts.label, color = p.textSecondary)
        Text(value, style = Fonts.mono, color = color ?: p.textPrimary)
    }
}

/** Segmented pill control. */
@Composable
fun <T> PillSegment(options: List<T>, selected: T, label: (T) -> String, onSelect: (T) -> Unit) {
    val p = LocalPalette.current
    Row(Modifier.fillMaxWidth().clip(CircleShape).background(p.inputBg).padding(3.dp), horizontalArrangement = Arrangement.spacedBy(4.dp)) {
        options.forEach { option ->
            val active = option == selected
            Box(
                Modifier.weight(1f).clip(CircleShape).background(if (active) p.accent else Color.Transparent)
                    .clickable { onSelect(option) }.padding(vertical = 7.dp),
                contentAlignment = Alignment.Center,
            ) { Text(label(option), style = Fonts.caption, color = if (active) Color.White else p.textSecondary, maxLines = 1) }
        }
    }
}

@Composable
fun EmptyState(icon: ImageVector = Icons.Filled.Inbox, title: String, message: String? = null) {
    val p = LocalPalette.current
    Column(Modifier.fillMaxWidth().padding(Spacing.xl).heightIn(min = 160.dp), horizontalAlignment = Alignment.CenterHorizontally, verticalArrangement = Arrangement.Center) {
        Icon(icon, null, tint = p.textMuted, modifier = Modifier.size(36.dp))
        Spacer(Modifier.height(Spacing.sm))
        Text(title, style = Fonts.heading, color = p.textPrimary)
        if (message != null) Text(message, style = Fonts.caption, color = p.textSecondary)
    }
}

@Composable
fun ErrorState(message: String, retry: (() -> Unit)? = null) {
    val p = LocalPalette.current
    Column(Modifier.fillMaxWidth().padding(Spacing.xl), horizontalAlignment = Alignment.CenterHorizontally, verticalArrangement = Arrangement.spacedBy(Spacing.sm)) {
        Icon(Icons.Filled.ErrorOutline, null, tint = p.statusLow, modifier = Modifier.size(32.dp))
        Text("Something went wrong", style = Fonts.heading, color = p.textPrimary)
        Text(message, style = Fonts.caption, color = p.textSecondary)
        if (retry != null) Button(onClick = retry) { Text("Retry") }
    }
}

@Composable
fun SkeletonRows(count: Int = 6) {
    val p = LocalPalette.current
    Column(verticalArrangement = Arrangement.spacedBy(Spacing.sm)) {
        repeat(count) { Box(Modifier.fillMaxWidth().height(56.dp).clip(RoundedCornerShape(Spacing.radiusSmall)).background(p.cardBg)) }
    }
}

@Composable
fun PrimaryButton(text: String, gradient: BrandGradient, enabled: Boolean = true, loading: Boolean = false, icon: ImageVector? = null, onClick: () -> Unit) {
    val shape = RoundedCornerShape(Spacing.radiusSmall)
    Box(
        Modifier.fillMaxWidth().clip(shape).background(gradient.brush).let { if (enabled) it.pressable(onClick) else it }
            .padding(vertical = 14.dp).animateContentSize(),
        contentAlignment = Alignment.Center,
    ) {
        Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            if (loading) CircularProgressIndicator(Modifier.size(18.dp), color = Color.White, strokeWidth = 2.dp)
            else if (icon != null) Icon(icon, null, tint = Color.White, modifier = Modifier.size(20.dp))
            Text(text, style = Fonts.heading, color = Color.White.copy(alpha = if (enabled) 1f else 0.6f))
        }
    }
}
