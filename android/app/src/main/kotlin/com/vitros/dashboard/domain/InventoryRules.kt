package com.vitros.dashboard.domain

import java.time.Duration
import java.time.Instant
import java.time.LocalDate
import java.time.ZoneId
import kotlin.math.roundToInt

/** Canonical inventory formulas (mirrors web getStatus + ExecutiveDashboard KPIs). Composables never compute these. */
object InventoryRules {
    fun status(qoh: Int, minQty: Int, maxQty: Int): StockStatus = when {
        qoh <= 0 -> StockStatus.OUT
        qoh < minQty -> StockStatus.LOW
        qoh > maxQty -> StockStatus.OVER
        else -> StockStatus.OK
    }

    enum class Scope(val label: String) { ALL("All Parts"), STOCKING_PLAN("Stocking Plan") }
    fun scoped(parts: List<Part>, scope: Scope) = if (scope == Scope.ALL) parts else parts.filter { it.onPlan }

    data class KpiSnapshot(
        val skus: Int, val totalUnits: Int, val healthPct: Int, val okCount: Int, val lowCount: Int, val outCount: Int,
        val requiredOut: Int, val reorderCount: Int, val reorderUnits: Int, val onPlanCount: Int, val onPlanHealthPct: Int,
        val onPlanOut: Int, val activity: Int, val outTx: Int, val inTx: Int, val kits: Int, val kitComponents: Int,
        val today: Int, val sapReady: Int, val sapPosted: Int, val sapErrors: Int,
    )

    fun kpis(allParts: List<Part>, transactions: List<Transaction>, kits: List<Kit>, sap: List<SapRecord>, scope: Scope, now: Instant = Instant.now()): KpiSnapshot {
        val parts = scoped(allParts, scope)
        val total = maxOf(parts.size, 1)
        val ok = parts.count { it.status == StockStatus.OK }
        val reorder = parts.filter { it.qoh < it.minQty }
        val onPlan = allParts.filter { it.onPlan }
        val onPlanOk = onPlan.count { it.status == StockStatus.OK }
        val startOfDay = LocalDate.now(ZoneId.systemDefault()).atStartOfDay(ZoneId.systemDefault()).toInstant()
        return KpiSnapshot(
            skus = parts.size,
            totalUnits = parts.sumOf { it.qoh },
            healthPct = (ok * 100.0 / total).roundToInt(),
            okCount = ok,
            lowCount = parts.count { it.status == StockStatus.LOW },
            outCount = parts.count { it.status == StockStatus.OUT },
            requiredOut = parts.count { it.qoh == 0 && it.type == "Required" },
            reorderCount = reorder.size,
            reorderUnits = reorder.sumOf { maxOf(0, it.maxQty - it.qoh) },
            onPlanCount = onPlan.size,
            onPlanHealthPct = if (onPlan.isEmpty()) 0 else (onPlanOk * 100.0 / onPlan.size).roundToInt(),
            onPlanOut = onPlan.count { it.status == StockStatus.OUT },
            activity = transactions.size,
            outTx = transactions.count { it.mode == "OUT" },
            inTx = transactions.count { it.mode == "IN" || it.mode == "RECEIVE" },
            kits = kits.size,
            kitComponents = kits.sumOf { it.components.size },
            today = transactions.count { it.timestamp >= startOfDay },
            sapReady = sap.count { it.exportStatus == "ready" },
            sapPosted = sap.count { it.exportStatus == "exported" },
            sapErrors = sap.count { it.status.uppercase().contains("ERROR") },
        )
    }

    enum class AbcClass { A, B, C }
    data class AbcRow(val part: Part, val cls: AbcClass, val cumulativePct: Double)

    fun abc(parts: List<Part>): List<AbcRow> {
        val sorted = parts.sortedByDescending { it.extendedValue }
        val total = sorted.sumOf { it.extendedValue }
        if (total <= 0) return sorted.map { AbcRow(it, AbcClass.C, 0.0) }
        var running = 0.0
        return sorted.map { p ->
            running += p.extendedValue
            val pct = running / total
            AbcRow(p, if (pct <= 0.80) AbcClass.A else if (pct <= 0.95) AbcClass.B else AbcClass.C, pct)
        }
    }

    enum class AgeBucket(val label: String) { FRESH("0–30d"), RECENT("31–90d"), STALE("91–180d"), AGED("181–365d"), DORMANT("365d+"), UNKNOWN("No activity") }

    fun ageBucket(part: Part, now: Instant = Instant.now()): AgeBucket {
        val last = part.lastActivity ?: return AgeBucket.UNKNOWN
        val days = Duration.between(last, now).toDays()
        return when {
            days < 31 -> AgeBucket.FRESH
            days < 91 -> AgeBucket.RECENT
            days < 181 -> AgeBucket.STALE
            days < 366 -> AgeBucket.AGED
            else -> AgeBucket.DORMANT
        }
    }

    fun turnover(parts: List<Part>, transactions: List<Transaction>, windowDays: Int = 90, now: Instant = Instant.now()): Double {
        val cutoff = now.minus(Duration.ofDays(windowDays.toLong()))
        val consumed = transactions.filter { it.mode == "OUT" && it.timestamp >= cutoff }.sumOf { it.qty }
        val onHand = parts.sumOf { it.qoh }
        return if (onHand > 0) consumed * (365.0 / windowDays) / onHand else 0.0
    }

    fun buildableKits(kit: Kit, parts: List<Part>): Int {
        val byPart = parts.associate { it.partNumber.uppercase() to it.qoh }
        var limit = Int.MAX_VALUE
        for (c in kit.components) if (c.qtyRequired > 0) limit = minOf(limit, (byPart[c.partNumber.uppercase()] ?: 0) / c.qtyRequired)
        return if (limit == Int.MAX_VALUE) 0 else limit
    }
}
