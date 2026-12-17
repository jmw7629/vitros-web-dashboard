package com.vitros.dashboard.core.network

import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.JsonNull
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.buildJsonObject
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive
import java.io.IOException
import java.net.HttpURLConnection
import java.net.URL

sealed class ConvexException(message: String) : Exception(message) {
    class NotConfigured : ConvexException("The Convex deployment URL has not been set.")
    class Unauthenticated : ConvexException("Your session has expired. Sign in again.")
    class Server(message: String) : ConvexException(message)
    class Transport(message: String) : ConvexException("Network error: $message")
}

/**
 * Dependency-free client for the Convex HTTP API.
 * Every call is `POST {deployment}/api/{kind}` with `{ path, args, format: "json" }`.
 */
class ConvexClient(
    @Volatile var deploymentUrl: String?,
    @Volatile var token: String?,
) {
    private val json = Json { ignoreUnknownKeys = true; isLenient = true }

    suspend fun query(path: String, args: JsonObject = JsonObject(emptyMap())) = call("query", path, args)
    suspend fun mutation(path: String, args: JsonObject = JsonObject(emptyMap())) = call("mutation", path, args)
    suspend fun action(path: String, args: JsonObject = JsonObject(emptyMap())) = call("action", path, args)

    private suspend fun call(kind: String, path: String, args: JsonObject): JsonElement = withContext(Dispatchers.IO) {
        val base = deploymentUrl ?: throw ConvexException.NotConfigured()
        val body = buildJsonObject {
            put("path", JsonPrimitive(path))
            put("args", args)
            put("format", JsonPrimitive("json"))
        }
        val connection = try {
            (URL("$base/api/$kind").openConnection() as HttpURLConnection).apply {
                requestMethod = "POST"
                connectTimeout = 15_000
                readTimeout = 30_000
                doOutput = true
                setRequestProperty("Content-Type", "application/json")
                setRequestProperty("Convex-Client", "VitrosDashboard-Android/1.0")
                token?.let { setRequestProperty("Authorization", "Bearer $it") }
            }
        } catch (e: IOException) {
            throw ConvexException.Transport(e.message ?: "connection failed")
        }
        try {
            connection.outputStream.use { it.write(json.encodeToString(JsonObject.serializer(), body).toByteArray()) }
            val status = connection.responseCode
            if (status == 401) throw ConvexException.Unauthenticated()
            val stream = if (status >= 400) connection.errorStream else connection.inputStream
            val text = stream?.bufferedReader()?.use { it.readText() } ?: ""
            val envelope = runCatching { json.parseToJsonElement(text).jsonObject }.getOrNull()
                ?: throw ConvexException.Server("Request failed ($status)")
            if (envelope["status"]?.jsonPrimitive?.content == "success") {
                return@withContext envelope["value"] ?: JsonNull
            }
            val message = envelope["errorMessage"]?.jsonPrimitive?.content ?: "Request failed ($status)"
            if (message.contains("unauthenticated", true) || message.contains("not authenticated", true)) {
                throw ConvexException.Unauthenticated()
            }
            throw ConvexException.Server(humanize(message))
        } catch (e: IOException) {
            throw ConvexException.Transport(e.message ?: "request failed")
        } finally {
            connection.disconnect()
        }
    }

    private fun humanize(raw: String): String {
        var text = raw
        text.indexOf("Uncaught Error: ").takeIf { it >= 0 }?.let { text = text.substring(it + "Uncaught Error: ".length) }
        text.indexOf("\n    at ").takeIf { it >= 0 }?.let { text = text.substring(0, it) }
        return text.trim()
    }
}
