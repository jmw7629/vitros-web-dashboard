import Foundation
import Observation

/// Composition root. Stores are constructed once against the single session.
@MainActor
final class AppContainer {
    let session: AuthSession
    let theme: ThemeStore
    let inventory: InventoryStore
    let rem: RemStore

    init() {
        let session = AuthSession()
        self.session = session
        self.theme = ThemeStore()
        self.inventory = InventoryStore(session: session)
        self.rem = RemStore(session: session)
    }
}
