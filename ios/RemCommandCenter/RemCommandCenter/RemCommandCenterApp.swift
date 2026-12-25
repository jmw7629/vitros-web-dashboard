import SwiftUI

/// Native host for the REM Command Center web app.
///
/// The app ships the production web build inside its bundle and serves it to a
/// WKWebView, so it looks and behaves exactly like the web dashboard while talking
/// to Convex directly. Newer published builds are downloaded in the background (see
/// `WebUpdater`); the bundled build always works without any web hosting being online.
@main
struct RemCommandCenterApp: App {
    var body: some Scene {
        WindowGroup {
            // Keep the page inside the safe area so nothing sits under the notch,
            // Dynamic Island or home indicator in portrait or landscape.
            WebShellView()
                .background(WebShell.pageBackground.ignoresSafeArea())
                .preferredColorScheme(.dark)
        }
    }
}
