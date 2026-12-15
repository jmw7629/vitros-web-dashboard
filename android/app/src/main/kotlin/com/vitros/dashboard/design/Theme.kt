package com.vitros.dashboard.design

import androidx.compose.foundation.isSystemInDarkTheme
import androidx.compose.material3.ColorScheme
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Typography
import androidx.compose.material3.darkColorScheme
import androidx.compose.material3.lightColorScheme
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.staticCompositionLocalOf
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.sp
import com.vitros.dashboard.domain.StockStatus

/** Mirrors src/contexts/ThemeContext.tsx THEME_PALETTES. */
enum class ThemeMode(val label: String) { DARK("Dark"), LIGHT("Light"), MIDNIGHT("Midnight"), OCEAN("Ocean");
    val isDark get() = this != LIGHT
    val palette: Palette get() = when (this) {
        DARK -> Palette(0x0c111b, 0x1a2035, 0x1e293b, 0xf1f5f9, 0x94a3b8, 0x64748b, 0x12a573, 0xEB9C26, 0xef4545, 0x14b8d4, 0x6366f1, 0x8b5cf6, listOf(0x21bda6, 0xf59e14, 0x14b8d4, 0xf54f66, 0x84cc16), 0x0f172a, 0x111827)
        LIGHT -> Palette(0xf8fafc, 0xffffff, 0xe2e8f0, 0x1e293b, 0x475569, 0x94a3b8, 0x16a34a, 0xd97706, 0xdc2626, 0x0891b2, 0x4f46e5, 0x7c3aed, listOf(0x14b8a6, 0xf59e0b, 0x06b6d4, 0xef4444, 0x84cc16), 0xffffff, 0xf1f5f9)
        MIDNIGHT -> Palette(0x0f0a1e, 0x1a1333, 0x2d2250, 0xe8e0f7, 0xa78bdb, 0x6d5b95, 0x10b981, 0xf59e0b, 0xef4444, 0x06b6d4, 0x818cf8, 0xa78bfa, listOf(0x34d399, 0xfbbf24, 0x22d3ee, 0xf87171, 0xa3e635), 0x120d24, 0x150f2a)
        OCEAN -> Palette(0x0a1628, 0x0f2440, 0x1a3a5c, 0xe0f2fe, 0x7dd3fc, 0x4a8ab5, 0x10b981, 0xf59e0b, 0xef4444, 0x22d3ee, 0x38bdf8, 0x818cf8, listOf(0x2dd4bf, 0xfbbf24, 0x38bdf8, 0xfb7185, 0xa3e635), 0x0c1a30, 0x0d1e38)
    }
}

fun hex(v: Long) = Color(0xFF000000 or v)

class Palette(
    pageBg: Long, cardBg: Long, cardBorder: Long, textPrimary: Long, textSecondary: Long, textMuted: Long,
    statusOk: Long, statusLow: Long, statusOut: Long, statusOver: Long, accent: Long, iconPurple: Long,
    chart: List<Long>, navBg: Long, inputBg: Long,
) {
    val pageBg = hex(pageBg); val cardBg = hex(cardBg); val cardBorder = hex(cardBorder)
    val textPrimary = hex(textPrimary); val textSecondary = hex(textSecondary); val textMuted = hex(textMuted)
    val statusOk = hex(statusOk); val statusLow = hex(statusLow); val statusOut = hex(statusOut); val statusOver = hex(statusOver)
    val accent = hex(accent); val iconPurple = hex(iconPurple)
    val chart = chart.map(::hex)
    val navBg = hex(navBg); val inputBg = hex(inputBg)

    fun statusColor(s: StockStatus) = when (s) { StockStatus.OK -> statusOk; StockStatus.LOW -> statusLow; StockStatus.OUT -> statusOut; StockStatus.OVER -> statusOver }
    fun chartColor(i: Int) = chart[Math.floorMod(i, chart.size)]
}

/** Tailwind-derived gradient tokens (from-X-500 to-X-700). */
enum class BrandGradient(start: Long, end: Long) {
    INDIGO(0x6366f1, 0x4338ca), INDIGO_LIGHT(0x818cf8, 0x4f46e5), VIOLET(0x8b5cf6, 0x6d28d9), SKY_INDIGO(0x0ea5e9, 0x4f46e5),
    SKY(0x38bdf8, 0x0284c7), AMBER(0xf59e0b, 0xb45309), EMERALD(0x10b981, 0x047857), EMERALD_DEEP(0x059669, 0x065f46),
    RED(0xef4444, 0xb91c1c), ORANGE(0xf97316, 0xc2410c), TEAL(0x14b8a6, 0x0f766e), PINK(0xec4899, 0xbe185d),
    CYAN(0x06b6d4, 0x0e7490), SLATE(0x64748b, 0x334155), BLUE(0x60a5fa, 0x2563eb), GREEN(0x34d399, 0x16a34a),
    PURPLE(0xa78bfa, 0x7c3aed), YELLOW(0xfacc15, 0xf97316);

    val start = hex(start); val end = hex(end)
    val brush: Brush get() = Brush.linearGradient(listOf(this.start, this.end))
    fun wash(dark: Boolean): Brush = Brush.linearGradient(listOf(Color.Transparent, this.start.copy(alpha = if (dark) 0.18f else 0.10f)))
}

val LocalPalette = staticCompositionLocalOf { ThemeMode.DARK.palette }
val LocalThemeMode = staticCompositionLocalOf { ThemeMode.DARK }

object Fonts {
    val display = TextStyle(fontSize = 34.sp, fontWeight = FontWeight.Bold, letterSpacing = (-0.5).sp)
    val kpi = TextStyle(fontSize = 26.sp, fontWeight = FontWeight.Bold, letterSpacing = (-0.5).sp)
    val title = TextStyle(fontSize = 22.sp, fontWeight = FontWeight.Bold)
    val heading = TextStyle(fontSize = 16.sp, fontWeight = FontWeight.SemiBold)
    val body = TextStyle(fontSize = 15.sp)
    val label = TextStyle(fontSize = 14.sp, fontWeight = FontWeight.Medium)
    val caption = TextStyle(fontSize = 12.sp, fontWeight = FontWeight.Medium)
    val eyebrow = TextStyle(fontSize = 11.sp, fontWeight = FontWeight.SemiBold, letterSpacing = 0.8.sp)
    val mono = TextStyle(fontSize = 13.sp, fontWeight = FontWeight.Medium, fontFamily = FontFamily.Monospace)
}

@Composable
fun VitrosTheme(mode: ThemeMode, content: @Composable () -> Unit) {
    val p = mode.palette
    val scheme: ColorScheme = if (mode.isDark) darkColorScheme(
        primary = p.accent, onPrimary = Color.White, background = p.pageBg, onBackground = p.textPrimary,
        surface = p.cardBg, onSurface = p.textPrimary, surfaceVariant = p.inputBg, onSurfaceVariant = p.textSecondary,
        outline = p.cardBorder, error = p.statusOut, secondary = p.iconPurple, tertiary = p.chart[0],
    ) else lightColorScheme(
        primary = p.accent, onPrimary = Color.White, background = p.pageBg, onBackground = p.textPrimary,
        surface = p.cardBg, onSurface = p.textPrimary, surfaceVariant = p.inputBg, onSurfaceVariant = p.textSecondary,
        outline = p.cardBorder, error = p.statusOut, secondary = p.iconPurple, tertiary = p.chart[0],
    )
    CompositionLocalProvider(LocalPalette provides p, LocalThemeMode provides mode) {
        MaterialTheme(colorScheme = scheme, typography = Typography(), content = content)
    }
}
