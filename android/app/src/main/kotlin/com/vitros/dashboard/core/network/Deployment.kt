package com.vitros.dashboard.core.network

import java.net.URI

/**
 * Public Convex deployment settings. The deployment URL is the same value as the web dashboard's
 * `VITE_CONVEX_URL`: it is embedded in the public web bundle and is not a secret.
 */
object Deployment {
    /** The VITROS production Convex deployment. Users can override it at setup or in Settings. */
    const val PRODUCTION = "https://youthful-cat-318.convex.cloud"

    /**
     * Normalises user input into a Convex HTTP API base URL, or null when it cannot be one.
     * Accepts a bare deployment name, a `.convex.site` host (mapped to `.convex.cloud`) and any https URL.
     */
    fun normalize(raw: String): String? {
        var text = raw.trim()
        if (text.isEmpty()) return null
        if (!text.contains("://")) text = if (text.contains('.')) "https://$text" else "https://$text.convex.cloud"
        val uri = runCatching { URI(text) }.getOrNull() ?: return null
        if (!uri.scheme.equals("https", ignoreCase = true)) return null
        val rawHost = uri.host?.lowercase()?.takeIf { it.isNotEmpty() } ?: return null
        val host = if (rawHost.endsWith(".convex.site")) rawHost.removeSuffix(".convex.site") + ".convex.cloud" else rawHost
        val port = if (uri.port > 0) ":${uri.port}" else ""
        val path = (uri.path ?: "").trim('/').let { if (it.isEmpty()) "" else "/$it" }
        return "https://$host$port$path"
    }
}
