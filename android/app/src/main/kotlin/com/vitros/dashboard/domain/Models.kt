package com.vitros.dashboard.domain

import com.vitros.dashboard.core.network.arr
import com.vitros.dashboard.core.network.bool
import com.vitros.dashboard.core.network.dbl
import com.vitros.dashboard.core.network.first
import com.vitros.dashboard.core.network.get
import com.vitros.dashboard.core.network.instant
import com.vitros.dashboard.core.network.int
import com.vitros.dashboard.core.network.obj
import com.vitros.dashboard.core.network.str
import kotlinx.serialization.json.JsonElement
import java.time.Instant

enum class StockStatus(val label: String) { OK("Healthy"), LOW("Low"), OUT("Out"), OVER("Over") }

data class Part(
    val id: String, val partNumber: String, val description: String, val type: String,
    val qoh: Int, val minQty: Int, val maxQty: Int, val onPlan: Boolean, val binLocation: String,
    val module: String, val systemSide: String, val unitCost: Double, val lastActivity: Instant?,
) {
    val status: StockStatus get() = InventoryRules.status(qoh, minQty, maxQty)
    val extendedValue: Double get() = qoh * unitCost
}

enum class TransactionMode(val label: String) {
    RECEIVE("Receive"), IN("Stock In"), OUT("Consume"), ADJUST("Adjust"), STOCKOUT("Stock-Out")
}

data class Transaction(
    val id: String, val timestamp: Instant, val user: String, val mode: String, val partNumber: String,
    val description: String, val qty: Int, val qtyBefore: Int, val qtyAfter: Int, val sapStatus: String,
)

data class SapRecord(
    val id: String, val timestamp: Instant, val mode: String, val partNumber: String, val description: String,
    val qty: Int, val movementType: String, val plantCode: String, val storageLocation: String,
    val status: String, val exportStatus: String, val correlationId: String?,
)

data class KitComponent(val partNumber: String, val description: String, val qtyRequired: Int, val module: String?)
data class Kit(val id: String, val kitId: String, val name: String, val basePartNumber: String, val revision: String, val components: List<KitComponent>)

data class CycleSchedule(val id: String, val name: String, val frequency: String, val nextDue: Instant?, val partCount: Int)
data class CycleResult(val id: String, val completedAt: Instant?, val partNumber: String, val expected: Int, val counted: Int) {
    val variance get() = counted - expected
}

// REM

enum class RemKind { ANALYZER, VISION, LVCC }
data class RemStage(val key: String, val label: String)

/** Mirrors convex/remProgressContract.ts. */
object RemStages {
    val analyzer = listOf(
        RemStage("procurementPct", "Procurement"), RemStage("cleaningPct", "Cleaning"), RemStage("servicePct", "Service"),
        RemStage("finalLinePct", "Final Line"), RemStage("releaseTestingPct", "Release Testing"), RemStage("packagingPct", "Packaging"),
        RemStage("qaReleasePct", "QA Release"), RemStage("sapReleasePct", "SAP Release"),
    )
    val vision = listOf(analyzer[2], analyzer[3], analyzer[5], analyzer[4], analyzer[6], analyzer[7])
    val lvcc = listOf(
        RemStage("buildPct", "Build"), RemStage("testPct", "Test"), RemStage("packagingPct", "Packaging"),
        RemStage("qaReleasePct", "QA Release"), RemStage("sapReleasePct", "SAP Release"),
    )
    fun stages(kind: RemKind) = when (kind) { RemKind.ANALYZER -> analyzer; RemKind.VISION -> vision; RemKind.LVCC -> lvcc }
    fun kindFor(analyzerType: String) = if (analyzerType.equals("VISION", true)) RemKind.VISION else RemKind.ANALYZER
}

data class PendingNote(val stage: String, val count: Int)

data class Analyzer(
    val id: String, val serialNumber: String, val analyzerType: String, val currentStage: String, val startDate: Instant?,
    val productionOrder: Int?, val stageProgress: Map<String, Double>, val overallPct: Double?, val currentPct: Double?,
    val isComplete: Boolean, val daysInStage: Int?, val slaDays: Int?, val progressEngineerName: String?,
    val progressUpdatedAt: Instant?, val pendingNotes: List<PendingNote>,
) {
    val kind get() = RemStages.kindFor(analyzerType)
    val isOverSla get() = daysInStage != null && slaDays != null && daysInStage > slaDays
}

data class LvccItem(
    val id: String, val serialNumber: String, val batchNumber: String?, val itemType: String?, val currentStage: String?,
    val startDate: Instant?, val endDate: Instant?, val isComplete: Boolean, val stageProgress: Map<String, Double>, val pendingNotes: List<PendingNote>,
)

data class WeeklyNoteEntry(val product: String, val content: String)
data class WeeklyNote(val id: String, val weekStart: Instant?, val weekNumber: Int, val quarter: String, val notes: List<WeeklyNoteEntry>)

data class TrackerWeek(val id: String, val year: Int, val product: String, val quarter: String, val weekNumber: Int, val weekStart: Instant?, val plan: Int, val actual: Int?, val weeklyForecast: Int?, val accumulatedForecast: Int?)
data class BuildPlanWeek(val id: String, val year: Int, val quarter: String, val weekNumber: Int, val weekStart: Instant?, val delivery: Map<String, Int>, val capacity: Map<String, Int>, val actuals: Map<String, Int>)
data class NamedValue(val name: String, val value: String)
data class StaffMember(val id: String, val name: String, val role: String?, val wwid: String?, val fte: Double?, val started: Instant?, val completeAfter: Instant?, val trainingUntil: Instant?, val comment: String?, val skills: List<NamedValue>, val certifications: List<NamedValue>)
data class AnnualTarget(val id: String, val year: Int, val targetType: String, val product: String?, val targetValue: Double, val actualValue: Double) {
    val attainment get() = if (targetValue > 0) actualValue / targetValue else 0.0
}

/** Row mappers mirroring src/hooks/useConvexData.tsx and convex/remReadActions.ts. */
object Mapping {
    fun part(r: JsonElement): Part? = r.first("id", "_id").str?.let { id ->
        Part(id, r["part_number"].str ?: "", r["description"].str ?: "", r["type"].str ?: "Required",
            r["qty_on_hand"].int ?: 0, r["min_qty"].int ?: 0, r["max_qty"].int ?: 0, r["on_plan"].bool ?: false,
            r["bin_location"].str ?: "", r["module"].str ?: "", r["system_side"].str ?: "Not mapped",
            r["unit_cost"].dbl ?: 0.0, r.first("last_activity", "updated_at").instant())
    }

    fun transaction(r: JsonElement): Transaction? = r.first("id", "_id").str?.let { id ->
        val nv = r["new_value"]
        Transaction(id, r["created_at"].instant() ?: Instant.EPOCH, r["user_name"].str ?: "", r["action"].str ?: "",
            r["part_number"].str ?: "", nv["description"].str ?: "", nv["qty"].int ?: 0,
            nv.first("qty_before", "qtyBefore").int ?: 0, nv.first("qty_after", "qtyAfter").int ?: 0, nv["sap_status"].str ?: "NOT_PUSHED")
    }

    fun sap(r: JsonElement): SapRecord? = r.first("id", "_id").str?.let { id ->
        SapRecord(id, r["created_at"].instant() ?: Instant.EPOCH, r["mode"].str ?: "RECEIVE", r["part_number"].str ?: "",
            r["description"].str ?: "", r["qty"].int ?: 0, r["movement_type"].str ?: "101", r["plant_code"].str ?: "US08",
            r["storage_location"].str ?: "MAIN", r["status"].str ?: "NOT_PUSHED", r["export_status"].str ?: "pending", r["correlation_id"].str)
    }

    fun kit(r: JsonElement): Kit? = r.first("id", "_id").str?.let { id ->
        Kit(id, r.first("kit_id", "base_part_number").str ?: id, r["name"].str ?: "", r["base_part_number"].str ?: "", r["revision"].str ?: "1",
            r["components"].arr.map { c ->
                KitComponent(c.first("partNumber", "part_number").str ?: "", c["description"].str ?: "",
                    c.first("qtyRequired", "qty_required", "qty").int ?: 0, c["module"].str)
            })
    }

    fun cycleSchedule(r: JsonElement): CycleSchedule? = r.first("id", "_id").str?.let { id ->
        CycleSchedule(id, r.first("name", "title").str ?: "Schedule", r["frequency"].str ?: "",
            r.first("next_due", "nextDue", "due_date").instant(),
            r.first("part_count", "partCount").int ?: r.first("parts", "part_numbers").arr.size)
    }

    fun cycleResult(r: JsonElement): CycleResult? = r.first("id", "_id").str?.let { id ->
        CycleResult(id, r.first("completed_at", "completedAt", "created_at").instant(), r.first("part_number", "partNumber").str ?: "",
            r.first("expected_qty", "expected", "system_qty").int ?: 0, r.first("counted_qty", "counted", "actual_qty").int ?: 0)
    }

    private fun progress(e: JsonElement?) = e.obj.mapNotNull { (k, v) -> v.dbl?.let { k to it } }.toMap()
    private fun notes(e: JsonElement?) = e.arr.mapNotNull { n -> n["stage"].str?.let { PendingNote(it, n["count"].int ?: 0) } }
    private fun intMap(e: JsonElement?) = e.obj.mapNotNull { (k, v) -> v.int?.let { k to it } }.toMap()
    private fun named(e: JsonElement?) = e.arr.map { NamedValue(it["name"].str ?: "", it["value"].str ?: "") }

    fun analyzer(r: JsonElement): Analyzer? = r["_id"].str?.let { id ->
        Analyzer(id, r["serialNumber"].str ?: "", r["analyzerType"].str ?: "", r["currentStage"].str ?: "", r["startDate"].instant(),
            r["productionOrder"].int, progress(r["stageProgress"]), r["overallPct"].dbl, r["currentPct"].dbl, r["isComplete"].bool ?: false,
            r["daysInStage"].int, r["slaDays"].int, r["progressEngineerName"].str, r["progressUpdatedAt"].instant(), notes(r["pendingNotes"]))
    }

    fun lvcc(r: JsonElement): LvccItem? = r["_id"].str?.let { id ->
        LvccItem(id, r["serialNumber"].str ?: "", r["batchNumber"].str, r["itemType"].str, r["currentStage"].str, r["startDate"].instant(),
            r["endDate"].instant(), r["isComplete"].bool ?: false, progress(r["stageProgress"]), notes(r["pendingNotes"]))
    }

    fun weeklyNote(r: JsonElement): WeeklyNote? = r["_id"].str?.let { id ->
        WeeklyNote(id, r["weekStart"].instant(), r["weekNumber"].int ?: 0, r["quarter"].str ?: "",
            r["notes"].arr.map { WeeklyNoteEntry(it["product"].str ?: "", it["content"].str ?: "") })
    }

    fun trackerWeek(r: JsonElement): TrackerWeek? = r["_id"].str?.let { id ->
        TrackerWeek(id, r["year"].int ?: 0, r["product"].str ?: "", r["quarter"].str ?: "", r["weekNumber"].int ?: 0, r["weekStart"].instant(),
            r["plan"].int ?: 0, r["actual"].int, r["weeklyForecast"].int, r["accumulatedForecast"].int)
    }

    fun buildPlanWeek(r: JsonElement): BuildPlanWeek? = r["_id"].str?.let { id ->
        BuildPlanWeek(id, r["year"].int ?: 0, r["quarter"].str ?: "", r["weekNumber"].int ?: 0, r["weekStart"].instant(),
            intMap(r["delivery"]), intMap(r["capacity"]), intMap(r["actuals"]))
    }

    fun staff(r: JsonElement): StaffMember? = r["_id"].str?.let { id ->
        StaffMember(id, r["name"].str ?: "", r["role"].str, r["wwid"].str, r["fte"].dbl, r["started"].instant(), r["completeAfter"].instant(),
            r["trainingUntil"].instant(), r["comment"].str, named(r["skills"]), named(r["certifications"]))
    }

    fun target(r: JsonElement): AnnualTarget? = r["_id"].str?.let { id ->
        AnnualTarget(id, r["year"].int ?: 0, r["targetType"].str ?: "", r["product"].str, r["targetValue"].dbl ?: 0.0, r["actualValue"].dbl ?: 0.0)
    }
}
