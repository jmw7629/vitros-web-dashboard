import SwiftUI
import UIKit
import WebKit

/// Shared constants for the embedded web app.
enum WebShell {
    /// Private URL scheme the bundled web build is served from. Using a real origin
    /// (instead of file://) keeps client-side routing, localStorage and module scripts working.
    static let scheme = "rem"
    static let host = "app"
    static let startURL = URL(string: "\(scheme)://\(host)/")!
    /// Portrait: the web app's normal phone layout. Landscape: the page is laid out at
    /// desktop width so the full desktop dashboard fits the screen. Pinch-zoom stays on.
    static let desktopWidth = 1280
    static let desktopViewportScript = """
    (function () {
      var m = document.querySelector('meta[name=viewport]');
      if (!m) { m = document.createElement('meta'); m.name = 'viewport'; document.head.appendChild(m); }
      function isLandscape() {
        if (screen.orientation && screen.orientation.type) return screen.orientation.type.indexOf('landscape') === 0;
        return Math.abs(window.orientation || 0) === 90;
      }
      function apply() {
        m.content = isLandscape()
          ? 'width=\(desktopWidth), viewport-fit=cover'
          : 'width=device-width, initial-scale=1.0, viewport-fit=cover';
      }
      apply();
      if (screen.orientation) screen.orientation.addEventListener('change', apply);
      window.addEventListener('orientationchange', apply);
    })();
    """
    /// WKWebView ignores window.print(), so it is handed to the iOS print sheet.
    static let printMessage = "remPrint"
    static let printScript = "window.print = function () { window.webkit.messageHandlers.\(printMessage).postMessage(document.title); };"

    /// Matches the web app's `<body>` background so there is no flash on launch.
    static let pageBackground = Color(red: 12 / 255, green: 17 / 255, blue: 27 / 255)
    static let pageBackgroundUI = UIColor(red: 12 / 255, green: 17 / 255, blue: 27 / 255, alpha: 1)

    /// The production web build, copied in by `build.sh`.
    static var webRoot: URL? {
        guard let url = Bundle.main.url(forResource: "Web", withExtension: "bundle") else { return nil }
        let index = url.appendingPathComponent("index.html")
        return FileManager.default.fileExists(atPath: index.path) ? url : nil
    }

    static var updateStorage: URL {
        FileManager.default.urls(for: .applicationSupportDirectory, in: .userDomainMask)[0].appendingPathComponent("Web", isDirectory: true)
    }
    /// True when replacing the page cannot lose anything: no open dialog and nothing typed.
    static let idleScript = """
    !document.querySelector('[role="dialog"],[role="alertdialog"]') &&
    !Array.from(document.querySelectorAll('input:not([type=checkbox]):not([type=radio]):not([type=range]),textarea')).some(function (e) { return e.value; })
    """
    static let startedScript = "((document.getElementById('root') || {}).childElementCount || 0) > 0"
}

/// Serves files from the current web build. Unknown extensionless paths fall back to
/// `index.html` so React Router deep links and reloads work.
final class BundleSchemeHandler: NSObject, WKURLSchemeHandler {
    var root: URL { didSet { root = root.standardizedFileURL } }

    init(root: URL) { self.root = root.standardizedFileURL }

    func webView(_ webView: WKWebView, start task: any WKURLSchemeTask) {
        guard let url = task.request.url else {
            task.didFailWithError(URLError(.badURL))
            return
        }
        var relative = url.path
        if relative.isEmpty || relative == "/" { relative = "/index.html" }
        var file = root.appendingPathComponent(String(relative.dropFirst())).standardizedFileURL

        var isDirectory: ObjCBool = false
        let inside = file.path.hasPrefix(root.path + "/")
        let exists = inside && FileManager.default.fileExists(atPath: file.path, isDirectory: &isDirectory) && !isDirectory.boolValue
        if !exists {
            guard file.pathExtension.isEmpty else {
                respond(task, url: url, status: 404, mime: "text/plain", data: Data("Not found".utf8))
                return
            }
            file = root.appendingPathComponent("index.html")
        }

        do {
            let data = try Data(contentsOf: file)
            respond(task, url: url, status: 200, mime: Self.mimeType(for: file.pathExtension), data: data)
        } catch {
            task.didFailWithError(error)
        }
    }

    func webView(_ webView: WKWebView, stop task: any WKURLSchemeTask) {}

    private func respond(_ task: any WKURLSchemeTask, url: URL, status: Int, mime: String, data: Data) {
        let headers = [
            "Content-Type": mime,
            "Content-Length": String(data.count),
            "Cache-Control": "no-cache",
        ]
        guard let response = HTTPURLResponse(url: url, statusCode: status, httpVersion: "HTTP/1.1", headerFields: headers) else {
            task.didFailWithError(URLError(.cannotParseResponse))
            return
        }
        task.didReceive(response)
        task.didReceive(data)
        task.didFinish()
    }

    private static func mimeType(for ext: String) -> String {
        switch ext.lowercased() {
        case "html", "htm": return "text/html; charset=utf-8"
        case "js", "mjs": return "text/javascript; charset=utf-8"
        case "css": return "text/css; charset=utf-8"
        case "json", "map": return "application/json"
        case "webmanifest": return "application/manifest+json"
        case "svg": return "image/svg+xml"
        case "png": return "image/png"
        case "jpg", "jpeg": return "image/jpeg"
        case "gif": return "image/gif"
        case "webp": return "image/webp"
        case "ico": return "image/x-icon"
        case "woff": return "font/woff"
        case "woff2": return "font/woff2"
        case "ttf": return "font/ttf"
        case "wasm": return "application/wasm"
        case "txt": return "text/plain; charset=utf-8"
        case "pdf": return "application/pdf"
        default: return "application/octet-stream"
        }
    }
}

struct WebShellView: View {
    var body: some View {
        if let root = WebShell.webRoot {
            WebView(root: root)
        } else {
            VStack(spacing: 12) {
                Text("REM Command Center").font(.title2.bold())
                Text("The web build is missing from this app. Rebuild it with ios/RemCommandCenter/build.sh.")
                    .font(.footnote).foregroundStyle(.secondary).multilineTextAlignment(.center)
            }
            .padding(32)
            .frame(maxWidth: .infinity, maxHeight: .infinity)
        }
    }
}

private struct WebView: UIViewRepresentable {
    let root: URL

    func makeCoordinator() -> Coordinator { Coordinator(bundledRoot: root) }

    func makeUIView(context: Context) -> WKWebView {
        let configuration = WKWebViewConfiguration()
        configuration.setURLSchemeHandler(context.coordinator.handler, forURLScheme: WebShell.scheme)
        configuration.websiteDataStore = .default()
        configuration.allowsInlineMediaPlayback = true
        configuration.mediaTypesRequiringUserActionForPlayback = []
        configuration.defaultWebpagePreferences.allowsContentJavaScript = true
        // File exports check for Safari before using a normal download link.
        configuration.applicationNameForUserAgent = "Version/17.0 Mobile/15E148 Safari/604.1"
        configuration.userContentController.add(context.coordinator, name: WebShell.printMessage)
        configuration.userContentController.addUserScript(WKUserScript(
            source: WebShell.printScript, injectionTime: .atDocumentStart, forMainFrameOnly: true))
        configuration.userContentController.addUserScript(WKUserScript(
            source: WebShell.desktopViewportScript, injectionTime: .atDocumentEnd, forMainFrameOnly: true))

        let webView = WKWebView(frame: .zero, configuration: configuration)
        webView.navigationDelegate = context.coordinator
        webView.uiDelegate = context.coordinator
        webView.allowsBackForwardNavigationGestures = true
        webView.isOpaque = false
        webView.backgroundColor = WebShell.pageBackgroundUI
        webView.scrollView.backgroundColor = WebShell.pageBackgroundUI
        // The page uses viewport-fit=cover and env(safe-area-inset-*) itself.
        webView.scrollView.contentInsetAdjustmentBehavior = .never
        #if DEBUG
        webView.isInspectable = true
        #endif

        let refresh = UIRefreshControl()
        refresh.tintColor = .white
        refresh.addTarget(context.coordinator, action: #selector(Coordinator.reload(_:)), for: .valueChanged)
        webView.scrollView.refreshControl = refresh

        context.coordinator.webView = webView
        context.coordinator.start()
        return webView
    }

    func updateUIView(_ webView: WKWebView, context: Context) {}

    final class Coordinator: NSObject, WKNavigationDelegate, WKUIDelegate, WKScriptMessageHandler, WKDownloadDelegate {
        weak var webView: WKWebView?
        let handler: BundleSchemeHandler
        private var downloads: [ObjectIdentifier: URL] = [:]
        private let updater: WebUpdater
        private var release: WebUpdater.Release?
        private var launchedAt = Date.distantPast
        private var leftAt: Date?
        private var checkedAt = Date.distantPast
        private var updateReady = false
        private var startCheck: Task<Void, Never>?
        private var observers: [any NSObjectProtocol] = []

        init(bundledRoot: URL) {
            handler = BundleSchemeHandler(root: bundledRoot)
            updater = WebUpdater(bundledRoot: bundledRoot, storage: WebShell.updateStorage)
            super.init()
        }

        deinit { observers.forEach(NotificationCenter.default.removeObserver) }

        // MARK: Dashboard updates

        @MainActor func start() {
            launchedAt = Date()
            let center = NotificationCenter.default
            observers = [
                center.addObserver(forName: UIApplication.didEnterBackgroundNotification, object: nil, queue: .main) { [weak self] _ in self?.leftAt = Date() },
                center.addObserver(forName: UIApplication.willEnterForegroundNotification, object: nil, queue: .main) { [weak self] _ in
                    Task { @MainActor in await self?.returned() }
                },
            ]
            Task { @MainActor in
                await show()
                await check()
            }
        }

        /// Loads the newest build on the device and makes sure it starts.
        @MainActor private func show() async {
            let next = await updater.beginStart()
            release = next
            updateReady = false
            handler.root = next.root
            webView?.load(URLRequest(url: WebShell.startURL))
            startCheck?.cancel()
            startCheck = Task { @MainActor [weak self] in
                try? await Task.sleep(nanoseconds: 10_000_000_000)
                guard !Task.isCancelled, let self, let webView = self.webView else { return }
                // No answer (for example, the app is in the background) proves nothing either way.
                guard let started = (try? await webView.evaluateJavaScript(WebShell.startedScript)) as? Bool else { return }
                if started {
                    await self.updater.confirmStarted(next)
                } else if next.root != WebShell.webRoot {
                    await self.updater.reject(next)
                    await self.show()
                }
            }
        }

        @MainActor private func check() async {
            guard let release, Date().timeIntervalSince(checkedAt) > 300 else { return }
            checkedAt = Date()
            // Offline or a half-published build: keep the current one and try again later.
            guard (try? await updater.check(showing: release)) == true else { return }
            updateReady = true
            // Just opened: switch now. Otherwise wait for a long absence or the next launch.
            if Date().timeIntervalSince(launchedAt) < 45 { await showIfIdle() }
        }

        @MainActor private func returned() async {
            let away = leftAt.map { Date().timeIntervalSince($0) } ?? 0
            if updateReady, away > 900 { await showIfIdle() }
            if away > 900 { launchedAt = Date() }
            await check()
        }

        @MainActor private func showIfIdle() async {
            guard let webView, (try? await webView.evaluateJavaScript(WebShell.idleScript)) as? Bool == true else { return }
            await show()
        }

        // MARK: Print

        func userContentController(_ controller: WKUserContentController, didReceive message: WKScriptMessage) {
            guard message.name == WebShell.printMessage, message.frameInfo.isMainFrame, let webView else { return }
            let info = UIPrintInfo(dictionary: nil)
            info.outputType = .general
            info.jobName = (message.body as? String).flatMap { $0.isEmpty ? nil : $0 } ?? "REM Command Center"
            let printer = UIPrintInteractionController.shared
            printer.printInfo = info
            let formatter = webView.viewPrintFormatter()
            formatter.perPageContentInsets = UIEdgeInsets(top: 36, left: 36, bottom: 36, right: 36)
            printer.printFormatter = formatter
            // The page keeps its print document in place until it hears that printing ended.
            let finished: UIPrintInteractionController.CompletionHandler = { _, _, _ in
                webView.evaluateJavaScript("window.dispatchEvent(new Event('afterprint'))")
            }
            let shown = UIDevice.current.userInterfaceIdiom == .pad
                ? printer.present(from: CGRect(x: webView.bounds.midX, y: webView.safeAreaInsets.top + 44, width: 1, height: 1), in: webView, animated: true, completionHandler: finished)
                : printer.present(animated: true, completionHandler: finished)
            if !shown { finished(printer, false, nil) }
        }

        // MARK: Downloads (CSV and Excel exports)

        func webView(_ webView: WKWebView, navigationAction: WKNavigationAction, didBecome download: WKDownload) {
            download.delegate = self
        }

        func download(_ download: WKDownload, decideDestinationUsing response: URLResponse, suggestedFilename: String, completionHandler: @escaping @MainActor (URL?) -> Void) {
            let folder = FileManager.default.temporaryDirectory.appendingPathComponent(UUID().uuidString, isDirectory: true)
            let name = URL(fileURLWithPath: suggestedFilename).lastPathComponent
            do {
                try FileManager.default.createDirectory(at: folder, withIntermediateDirectories: true)
                let file = folder.appendingPathComponent(name.isEmpty ? "REM export" : name)
                downloads[ObjectIdentifier(download)] = file
                completionHandler(file)
            } catch {
                completionHandler(nil)
            }
        }

        func downloadDidFinish(_ download: WKDownload) {
            guard let file = downloads.removeValue(forKey: ObjectIdentifier(download)), let webView else { return }
            let share = UIActivityViewController(activityItems: [file], applicationActivities: nil)
            share.completionWithItemsHandler = { _, _, _, _ in
                try? FileManager.default.removeItem(at: file.deletingLastPathComponent())
            }
            share.popoverPresentationController?.sourceView = webView
            share.popoverPresentationController?.sourceRect = CGRect(x: webView.bounds.midX, y: webView.safeAreaInsets.top + 44, width: 1, height: 1)
            present(share, from: webView) {}
        }

        func download(_ download: WKDownload, didFailWithError error: any Error, resumeData: Data?) {
            if let file = downloads.removeValue(forKey: ObjectIdentifier(download)) {
                try? FileManager.default.removeItem(at: file.deletingLastPathComponent())
            }
            guard let webView else { return }
            let alert = UIAlertController(title: "The file could not be exported", message: "Try the export again.", preferredStyle: .alert)
            alert.addAction(UIAlertAction(title: "OK", style: .default))
            present(alert, from: webView) {}
        }

        @objc func reload(_ sender: UIRefreshControl) {
            webView?.reload()
        }

        // MARK: Navigation

        func webView(_ webView: WKWebView, decidePolicyFor action: WKNavigationAction, decisionHandler: @escaping @MainActor (WKNavigationActionPolicy) -> Void) {
            guard let url = action.request.url, let scheme = url.scheme?.lowercased() else {
                decisionHandler(.cancel)
                return
            }
            if action.shouldPerformDownload, scheme == "blob" || scheme == "data" || scheme == WebShell.scheme {
                decisionHandler(.download)
                return
            }
            if scheme == WebShell.scheme || scheme == "about" || scheme == "blob" || scheme == "data" {
                decisionHandler(.allow)
                return
            }
            // Leaving the app's own pages (links, mail, phone): hand off to the system.
            if action.targetFrame?.isMainFrame ?? true {
                UIApplication.shared.open(url)
                decisionHandler(.cancel)
                return
            }
            decisionHandler(.allow)
        }

        func webView(_ webView: WKWebView, didFinish navigation: WKNavigation!) {
            webView.scrollView.refreshControl?.endRefreshing()
        }

        func webView(_ webView: WKWebView, didFail navigation: WKNavigation!, withError error: any Error) {
            webView.scrollView.refreshControl?.endRefreshing()
        }

        func webViewWebContentProcessDidTerminate(_ webView: WKWebView) {
            webView.reload()
        }

        // MARK: UI

        /// target="_blank" and window.open: open outside the app.
        func webView(_ webView: WKWebView, createWebViewWith configuration: WKWebViewConfiguration, for action: WKNavigationAction, windowFeatures: WKWindowFeatures) -> WKWebView? {
            if let url = action.request.url {
                if url.scheme == WebShell.scheme { webView.load(action.request) } else { UIApplication.shared.open(url) }
            }
            return nil
        }

        /// Camera access for the Scan Kiosk. iOS still shows its own permission prompt the first time.
        func webView(_ webView: WKWebView, requestMediaCapturePermissionFor origin: WKSecurityOrigin, initiatedByFrame frame: WKFrameInfo, type: WKMediaCaptureType, decisionHandler: @escaping @MainActor (WKPermissionDecision) -> Void) {
            decisionHandler(origin.protocol == WebShell.scheme ? .grant : .prompt)
        }

        func webView(_ webView: WKWebView, runJavaScriptAlertPanelWithMessage message: String, initiatedByFrame frame: WKFrameInfo, completionHandler: @escaping @MainActor () -> Void) {
            let alert = UIAlertController(title: nil, message: message, preferredStyle: .alert)
            alert.addAction(UIAlertAction(title: "OK", style: .default) { _ in completionHandler() })
            present(alert, from: webView, orElse: completionHandler)
        }

        func webView(_ webView: WKWebView, runJavaScriptConfirmPanelWithMessage message: String, initiatedByFrame frame: WKFrameInfo, completionHandler: @escaping @MainActor (Bool) -> Void) {
            let alert = UIAlertController(title: nil, message: message, preferredStyle: .alert)
            alert.addAction(UIAlertAction(title: "Cancel", style: .cancel) { _ in completionHandler(false) })
            alert.addAction(UIAlertAction(title: "OK", style: .default) { _ in completionHandler(true) })
            present(alert, from: webView) { completionHandler(false) }
        }

        func webView(_ webView: WKWebView, runJavaScriptTextInputPanelWithPrompt prompt: String, defaultText: String?, initiatedByFrame frame: WKFrameInfo, completionHandler: @escaping @MainActor (String?) -> Void) {
            let alert = UIAlertController(title: nil, message: prompt, preferredStyle: .alert)
            alert.addTextField { $0.text = defaultText }
            alert.addAction(UIAlertAction(title: "Cancel", style: .cancel) { _ in completionHandler(nil) })
            alert.addAction(UIAlertAction(title: "OK", style: .default) { _ in completionHandler(alert.textFields?.first?.text) })
            present(alert, from: webView) { completionHandler(nil) }
        }

        private func present(_ alert: UIViewController, from webView: WKWebView, orElse fallback: @escaping () -> Void) {
            var top = webView.window?.rootViewController
            while let presented = top?.presentedViewController { top = presented }
            guard let top else { fallback(); return }
            top.present(alert, animated: true)
        }
    }
}
