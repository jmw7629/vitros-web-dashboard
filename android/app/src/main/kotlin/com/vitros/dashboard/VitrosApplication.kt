package com.vitros.dashboard

import android.app.Application
import com.vitros.dashboard.core.auth.AuthSession
import com.vitros.dashboard.store.InventoryStore
import com.vitros.dashboard.store.RemStore

/** Composition root: one session, one store per domain. */
class VitrosApplication : Application() {
    lateinit var session: AuthSession; private set
    lateinit var inventory: InventoryStore; private set
    lateinit var rem: RemStore; private set

    override fun onCreate() {
        super.onCreate()
        session = AuthSession(this)
        inventory = InventoryStore(session)
        rem = RemStore(session)
    }
}
