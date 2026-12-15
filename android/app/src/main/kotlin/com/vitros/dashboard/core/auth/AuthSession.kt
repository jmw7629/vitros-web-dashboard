package com.vitros.dashboard.core.auth

import android.content.Context
import androidx.security.crypto.EncryptedSharedPreferences
import androidx.security.crypto.MasterKey
import com.vitros.dashboard.core.network.ConvexClient
import com.vitros.dashboard.core.network.ConvexException
import com.vitros.dashboard.core.network.get
import com.vitros.dashboard.core.network.str
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.update
import kotlinx.serialization.json.JsonNull
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.buildJsonObject

enum class UserRole(val title: String) { SUPERUSER("Superuser"), ENGINEER("Engineer"), VIEWER("Viewer");
    companion object { fun parse(raw: String?) = entries.firstOrNull { it.name.equals(raw, true) } ?: VIEWER }
}

data class CurrentUser(val id: String, val name: String?, val email: String?, val role: UserRole)

sealed interface RoleCredential {
    data class Engineer(val initials: String) : RoleCredential
    data class Superuser(val secret: String) : RoleCredential
}

data class AuthState(
    val deploymentUrl: String? = null,
    val user: CurrentUser? = null,
    val isRestoring: Boolean = true,
    val isSigningIn: Boolean = false,
    val lastError: String? = null,
) {
    val isConfigured get() = deploymentUrl != null
    val isAuthenticated get() = user != null
    val role get() = user?.role ?: UserRole.VIEWER
}

/** Owns the deployment URL (plain prefs; public value) and the session token (encrypted prefs). */
class AuthSession(context: Context) {
    private val prefs = context.getSharedPreferences("vitros", Context.MODE_PRIVATE)
    private val secure = EncryptedSharedPreferences.create(
        context, "vitros.session",
        MasterKey.Builder(context).setKeyScheme(MasterKey.KeyScheme.AES256_GCM).build(),
        EncryptedSharedPreferences.PrefKeyEncryptionScheme.AES256_SIV,
        EncryptedSharedPreferences.PrefValueEncryptionScheme.AES256_GCM,
    )

    private val _state = MutableStateFlow(AuthState(deploymentUrl = prefs.getString(KEY_DEPLOYMENT, null)))
    val state: StateFlow<AuthState> = _state.asStateFlow()
    val client = ConvexClient(_state.value.deploymentUrl, secure.getString(KEY_TOKEN, null))

    fun setDeploymentUrl(raw: String): Boolean {
        val trimmed = raw.trim().trimEnd('/')
        val ok = Regex("^https://[A-Za-z0-9.-]+(:\\d+)?$").matches(trimmed)
        if (!ok) return false
        prefs.edit().putString(KEY_DEPLOYMENT, trimmed).apply()
        client.deploymentUrl = trimmed
        _state.update { it.copy(deploymentUrl = trimmed) }
        return true
    }

    suspend fun restore() {
        try {
            if (_state.value.deploymentUrl == null || client.token == null) return
            val user = fetchUser()
            if (user == null) clearSession() else _state.update { it.copy(user = user) }
        } catch (_: Exception) {
            clearSession()
        } finally {
            _state.update { it.copy(isRestoring = false) }
        }
    }

    suspend fun signIn(credential: RoleCredential) {
        _state.update { it.copy(isSigningIn = true, lastError = null) }
        try {
            val params = buildJsonObject {
                when (credential) {
                    is RoleCredential.Engineer -> { put("role", JsonPrimitive("engineer")); put("initials", JsonPrimitive(credential.initials.uppercase())) }
                    is RoleCredential.Superuser -> { put("role", JsonPrimitive("superuser")); put("secret", JsonPrimitive(credential.secret)) }
                }
            }
            val result = client.action("auth:signIn", buildJsonObject { put("provider", JsonPrimitive("vitros-role")); put("params", params) })
            val token = result["tokens"]["token"].str ?: throw ConvexException.Server("Sign-in did not return a session.")
            val refresh = result["tokens"]["refreshToken"].str
            secure.edit().putString(KEY_TOKEN, token).putString(KEY_REFRESH, refresh).apply()
            client.token = token
            val user = fetchUser() ?: throw ConvexException.Server("Signed in, but no user profile was returned.")
            _state.update { it.copy(user = user) }
        } catch (e: Exception) {
            clearSession()
            _state.update { it.copy(lastError = e.message ?: "Sign-in failed") }
        } finally {
            _state.update { it.copy(isSigningIn = false) }
        }
    }

    suspend fun signOut() {
        runCatching { client.action("auth:signOut") }
        clearSession()
    }

    fun handleUnauthenticated() = clearSession()

    private suspend fun fetchUser(): CurrentUser? {
        val value = client.query("auth:currentUser")
        if (value is JsonNull) return null
        val id = value["_id"].str ?: return null
        return CurrentUser(id, value["name"].str, value["email"].str, UserRole.parse(value["role"].str))
    }

    private fun clearSession() {
        secure.edit().remove(KEY_TOKEN).remove(KEY_REFRESH).apply()
        client.token = null
        _state.update { it.copy(user = null) }
    }

    private companion object {
        const val KEY_DEPLOYMENT = "deploymentUrl"
        const val KEY_TOKEN = "token"
        const val KEY_REFRESH = "refreshToken"
    }
}
