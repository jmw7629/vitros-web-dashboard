package com.vitros.dashboard.core.network

import kotlinx.serialization.json.JsonArray
import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.JsonNull
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.booleanOrNull
import kotlinx.serialization.json.contentOrNull
import kotlinx.serialization.json.doubleOrNull
import java.time.Instant
import java.time.LocalDate
import java.time.ZoneOffset
import java.time.format.DateTimeParseException

/** Null-safe accessors over loosely typed Convex `v.any()` payloads. */
operator fun JsonElement?.get(key: String): JsonElement? = (this as? JsonObject)?.get(key)?.takeUnless { it is JsonNull }

fun JsonElement?.first(vararg keys: String): JsonElement? = keys.firstNotNullOfOrNull { this[it] }

val JsonElement?.str: String? get() = (this as? JsonPrimitive)?.let { p ->
    p.contentOrNull ?: p.doubleOrNull?.let { d -> if (d == Math.floor(d)) d.toLong().toString() else d.toString() }
}
val JsonElement?.dbl: Double? get() = (this as? JsonPrimitive)?.let { it.doubleOrNull ?: it.contentOrNull?.toDoubleOrNull() }
val JsonElement?.int: Int? get() = dbl?.toInt()
val JsonElement?.bool: Boolean? get() = (this as? JsonPrimitive)?.let { it.booleanOrNull ?: it.contentOrNull?.equals("true", true) }
val JsonElement?.arr: List<JsonElement> get() = (this as? JsonArray)?.toList() ?: emptyList()
val JsonElement?.obj: Map<String, JsonElement> get() = (this as? JsonObject) ?: emptyMap()

fun JsonElement?.instant(): Instant? {
    val d = dbl
    if (d != null && d > 1_000_000_000) return Instant.ofEpochMilli(if (d > 10_000_000_000) d.toLong() else (d * 1000).toLong())
    val s = str?.takeIf { it.isNotBlank() } ?: return null
    return try { Instant.parse(s) } catch (_: DateTimeParseException) {
        try { LocalDate.parse(s.take(10)).atStartOfDay(ZoneOffset.UTC).toInstant() } catch (_: DateTimeParseException) { null }
    }
}
