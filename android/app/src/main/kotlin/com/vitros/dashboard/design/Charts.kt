package com.vitros.dashboard.design

import androidx.compose.foundation.Canvas
import androidx.compose.foundation.layout.*
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.Path
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import kotlin.math.max

data class Slice(val label: String, val value: Double, val color: Color)

/** Donut with centre label and legend. Pure Canvas, no chart dependency. */
@Composable
fun DonutChart(slices: List<Slice>, centerTitle: String, centerSubtitle: String, size: Dp = 140.dp) {
    val p = LocalPalette.current
    val total = slices.sumOf { it.value }.takeIf { it > 0 } ?: 1.0
    Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(Spacing.lg)) {
        Box(Modifier.size(size), contentAlignment = Alignment.Center) {
            Canvas(Modifier.fillMaxSize()) {
                val stroke = this.size.minDimension * 0.19f
                var start = -90f
                slices.forEach { s ->
                    val sweep = (s.value / total * 360.0).toFloat()
                    drawArc(s.color, start + 1.5f, max(0f, sweep - 3f), false, Offset(stroke / 2, stroke / 2),
                        Size(this.size.width - stroke, this.size.height - stroke), style = Stroke(stroke, cap = StrokeCap.Round))
                    start += sweep
                }
            }
            Column(horizontalAlignment = Alignment.CenterHorizontally) {
                Text(centerTitle, style = Fonts.kpi, color = p.textPrimary)
                Text(centerSubtitle, style = Fonts.caption, color = p.textMuted)
            }
        }
        Column(verticalArrangement = Arrangement.spacedBy(Spacing.sm), modifier = Modifier.weight(1f)) {
            slices.forEach { s -> LegendRow(s.color, s.label, s.value.toLong().toString()) }
        }
    }
}

@Composable
fun LegendRow(color: Color, label: String, value: String) {
    val p = LocalPalette.current
    Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
        Canvas(Modifier.size(10.dp)) { drawCircle(color) }
        Text(label, style = Fonts.label, color = p.textSecondary, modifier = Modifier.weight(1f))
        Text(value, style = Fonts.mono, color = p.textPrimary)
    }
}

data class Bar(val label: String, val value: Double, val color: Color, val threshold: Double? = null)

@Composable
fun BarChart(bars: List<Bar>, height: Dp = 180.dp, horizontal: Boolean = false) {
    val p = LocalPalette.current
    val maxValue = bars.maxOfOrNull { max(it.value, it.threshold ?: 0.0) }?.takeIf { it > 0 } ?: 1.0
    if (horizontal) {
        Column(verticalArrangement = Arrangement.spacedBy(6.dp)) {
            bars.forEach { b ->
                Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    Text(b.label, style = Fonts.caption, color = p.textSecondary, maxLines = 1, modifier = Modifier.width(96.dp))
                    Canvas(Modifier.weight(1f).height(14.dp)) {
                        drawRoundRect(p.cardBorder, size = size, cornerRadius = androidx.compose.ui.geometry.CornerRadius(7f, 7f))
                        drawRoundRect(b.color, size = Size((size.width * (b.value / maxValue)).toFloat().coerceAtLeast(4f), size.height), cornerRadius = androidx.compose.ui.geometry.CornerRadius(7f, 7f))
                        b.threshold?.let { t -> val x = (size.width * (t / maxValue)).toFloat(); drawLine(p.textMuted, Offset(x, 0f), Offset(x, size.height), 2f) }
                    }
                    Text(b.value.toLong().toString(), style = Fonts.mono, color = p.textPrimary, modifier = Modifier.width(40.dp))
                }
            }
        }
    } else {
        Column {
            Canvas(Modifier.fillMaxWidth().height(height)) {
                val gap = size.width / bars.size * 0.3f
                val w = size.width / bars.size - gap
                bars.forEachIndexed { i, b ->
                    val h = (size.height * (b.value / maxValue)).toFloat()
                    drawRoundRect(b.color, Offset(i * (w + gap) + gap / 2, size.height - h), Size(w, h), androidx.compose.ui.geometry.CornerRadius(10f, 10f))
                }
            }
            Row(Modifier.fillMaxWidth()) {
                bars.forEach { Text(it.label, style = Fonts.caption.copy(fontSize = 10.sp), color = p.textMuted, maxLines = 1, modifier = Modifier.weight(1f), textAlign = androidx.compose.ui.text.style.TextAlign.Center) }
            }
        }
    }
}

data class Series(val label: String, val points: List<Pair<Double, Double>>, val color: Color, val fill: Boolean = false)

@Composable
fun LineChart(series: List<Series>, height: Dp = 180.dp, yMax: Double? = null) {
    val p = LocalPalette.current
    val xs = series.flatMap { s -> s.points.map { it.first } }
    val ys = series.flatMap { s -> s.points.map { it.second } }
    if (xs.isEmpty()) return
    val minX = xs.min(); val maxX = xs.max().takeIf { it > minX } ?: (minX + 1)
    val maxY = yMax ?: (ys.maxOrNull()?.takeIf { it > 0 } ?: 1.0)
    Column {
        Canvas(Modifier.fillMaxWidth().height(height)) {
            repeat(4) { i -> val y = size.height * i / 4f; drawLine(p.cardBorder, Offset(0f, y), Offset(size.width, y), 1f) }
            series.forEach { s ->
                val pts = s.points.sortedBy { it.first }.map { (x, y) -> Offset(((x - minX) / (maxX - minX) * size.width).toFloat(), (size.height - y / maxY * size.height).toFloat()) }
                if (pts.size < 2) return@forEach
                val path = Path().apply { moveTo(pts[0].x, pts[0].y); pts.drop(1).forEach { lineTo(it.x, it.y) } }
                if (s.fill) {
                    val area = Path().apply { addPath(path); lineTo(pts.last().x, size.height); lineTo(pts.first().x, size.height); close() }
                    drawPath(area, androidx.compose.ui.graphics.Brush.verticalGradient(listOf(s.color.copy(alpha = 0.3f), Color.Transparent)))
                }
                drawPath(path, s.color, style = Stroke(3f, cap = StrokeCap.Round))
            }
        }
        Row(horizontalArrangement = Arrangement.spacedBy(Spacing.lg), modifier = Modifier.padding(top = Spacing.sm)) {
            series.forEach { s -> Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(6.dp)) { Canvas(Modifier.size(8.dp)) { drawCircle(s.color) }; Text(s.label, style = Fonts.caption, color = p.textSecondary) } }
        }
    }
}

private val Int.sp get() = androidx.compose.ui.unit.TextUnit(this.toFloat(), androidx.compose.ui.unit.TextUnitType.Sp)
