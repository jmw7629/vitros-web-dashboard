package com.vitros.dashboard.store

import com.vitros.dashboard.core.auth.AuthSession
import com.vitros.dashboard.core.network.ConvexException
import com.vitros.dashboard.core.network.arr
import com.vitros.dashboard.core.network.get
import com.vitros.dashboard.domain.*
import kotlinx.coroutines.async
import kotlinx.coroutines.coroutineScope
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.update
import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.buildJsonArray
import kotlinx.serialization.json.buildJsonObject
import java.time.Instant
import java.util.UUID

sealed interface LoadPhase { data object Idle : LoadPhase; data object Loading : LoadPhase; data object Loaded : LoadPhase; data class Failed(val message: String) : LoadPhase }

data class InventoryState(
    val parts: List<Part> = emptyList(), val transactions: List<Transaction> = emptyList(), val sapRecords: List<SapRecord> = emptyList(),
    val kits: List<Kit> = emptyList(), val cycleSchedules: List<CycleSchedule> = emptyList(), val cycleResults: List<CycleResult> = emptyList(),
    val phase: LoadPhase = LoadPhase.Idle, val lastLoaded: Instant? = null,
) {
    fun part(number: String) = parts.firstOrNull { it.partNumber.equals(number.trim(), true) }
}

/** Server-authoritative inventory reads/writes through the same Convex actions the web client uses. */
class InventoryStore(private val session: AuthSession) {
    private val _state = MutableStateFlow(InventoryState())
    val state = _state.asStateFlow()
    private val client get() = session.client

    suspend fun load() {
        if (_state.value.parts.isEmpty()) _state.update { it.copy(phase = LoadPhase.Loading) }
        try {
            coroutineScope {
                val stock = async { client.action("supabaseGateway:listStock").arr }
                val audit = async { runCatching { client.action("supabaseGateway:listAuditLog").arr }.getOrDefault(emptyList()) }
                val sap = async { runCatching { client.action("supabaseGateway:listSapStaging").arr }.getOrDefault(emptyList()) }
                val kits = async { runCatching { client.action("supabaseGateway:listKits").arr }.getOrDefault(emptyList()) }
                val cycle = async { runCatching { client.action("cycleCountActions:loadSummary") }.getOrNull() }
                val parts = stock.await().mapNotNull(Mapping::part)
                val cycleSummary: JsonElement? = cycle.await()
                _state.update {
                    it.copy(
                        parts = parts,
                        transactions = audit.await().mapNotNull(Mapping::transaction).sortedByDescending { t -> t.timestamp },
                        sapRecords = sap.await().mapNotNull(Mapping::sap).sortedByDescending { s -> s.timestamp },
                        kits = kits.await().mapNotNull(Mapping::kit),
                        cycleSchedules = cycleSummary["schedules"].arr.mapNotNull(Mapping::cycleSchedule),
                        cycleResults = cycleSummary["results"].arr.mapNotNull(Mapping::cycleResult),
                        phase = LoadPhase.Loaded, lastLoaded = Instant.now(),
                    )
                }
            }
        } catch (e: ConvexException.Unauthenticated) {
            session.handleUnauthenticated()
        } catch (e: Exception) {
            _state.update { it.copy(phase = LoadPhase.Failed(e.message ?: "Failed to load")) }
        }
    }

    /** Idempotent via a fresh correlationId; the server validates, writes the ledger and stages SAP. */
    suspend fun scan(partNumber: String, mode: TransactionMode, qty: Int, analyzerSerial: String? = null): JsonElement {
        val args = buildJsonObject {
            put("partNumber", JsonPrimitive(partNumber.trim()))
            put("mode", JsonPrimitive(mode.name))
            put("qty", JsonPrimitive(qty))
            put("user", JsonPrimitive(session.state.value.user?.name ?: session.state.value.role.title))
            put("correlationId", JsonPrimitive(UUID.randomUUID().toString()))
            analyzerSerial?.takeIf { it.isNotBlank() }?.let { put("analyzerSerial", JsonPrimitive(it)) }
        }
        val result = client.action("inventoryActions:scanStockTransition", args)
        load()
        return result
    }

    suspend fun markSapReady(ids: List<String>) { client.action("inventoryActions:markSapBatchReady", idsArgs(ids)); load() }
    suspend fun markSapExported(ids: List<String>) { client.action("inventoryActions:markSapBatchExported", idsArgs(ids)); load() }
    private fun idsArgs(ids: List<String>) = buildJsonObject { put("ids", buildJsonArray { ids.forEach { add(JsonPrimitive(it)) } }) }
}

data class RemState(
    val analyzers: List<Analyzer> = emptyList(), val lvccItems: List<LvccItem> = emptyList(), val weeklyNotes: List<WeeklyNote> = emptyList(),
    val trackerWeeks: List<TrackerWeek> = emptyList(), val buildPlan: List<BuildPlanWeek> = emptyList(), val staff: List<StaffMember> = emptyList(),
    val targets: List<AnnualTarget> = emptyList(), val phase: LoadPhase = LoadPhase.Idle,
) {
    val wip get() = analyzers.filter { !it.isComplete }
    val completed get() = analyzers.filter { it.isComplete }
    fun wipByStage(kind: RemKind): List<Pair<RemStage, List<Analyzer>>> {
        val pool = wip.filter { it.kind == kind }
        return RemStages.stages(kind).map { s -> s to pool.filter { it.currentStage.equals(s.label, true) } }
    }
    fun typeBreakdown() = analyzers.groupBy { it.analyzerType.ifEmpty { "Unknown" } }.map { it.key to it.value.size }.sortedByDescending { it.second }
}

class RemStore(private val session: AuthSession) {
    private val _state = MutableStateFlow(RemState())
    val state = _state.asStateFlow()

    suspend fun load() {
        if (_state.value.analyzers.isEmpty()) _state.update { it.copy(phase = LoadPhase.Loading) }
        try {
            coroutineScope {
                val core = async { session.client.action("remReadActions:listCore") }
                val planning = async { session.client.action("remReadActions:listPlanning") }
                val c = core.await(); val p = planning.await()
                _state.update {
                    it.copy(
                        analyzers = c["analyzers"].arr.mapNotNull(Mapping::analyzer),
                        lvccItems = c["lvccItems"].arr.mapNotNull(Mapping::lvcc),
                        weeklyNotes = c["weeklyNotes"].arr.mapNotNull(Mapping::weeklyNote).sortedByDescending { n -> n.weekStart ?: Instant.EPOCH },
                        trackerWeeks = p["trackerWeekly"].arr.mapNotNull(Mapping::trackerWeek),
                        buildPlan = p["buildPlan"].arr.mapNotNull(Mapping::buildPlanWeek).sortedWith(compareBy({ b -> b.year }, { b -> b.weekNumber })),
                        staff = p["staff"].arr.mapNotNull(Mapping::staff),
                        targets = p["targets"].arr.mapNotNull(Mapping::target),
                        phase = LoadPhase.Loaded,
                    )
                }
            }
        } catch (e: ConvexException.Unauthenticated) {
            session.handleUnauthenticated()
        } catch (e: Exception) {
            _state.update { it.copy(phase = LoadPhase.Failed(e.message ?: "Failed to load")) }
        }
    }
}
