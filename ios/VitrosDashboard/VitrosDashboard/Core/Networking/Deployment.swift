import Foundation

/// Public Convex deployment settings. The deployment URL is the same value as the web
/// dashboard's `VITE_CONVEX_URL`: it is embedded in the public web bundle and is not a secret.
enum Deployment {
    /// The VITROS production Convex deployment. Users can override it at setup or in Settings.
    static let production = URL(string: "https://youthful-cat-318.convex.cloud")!

    /// True when the host is a Convex cloud deployment (or a local/self-hosted override with an explicit port).
    static func looksLikeConvex(_ url: URL) -> Bool {
        guard let host = url.host()?.lowercased() else { return false }
        return host.hasSuffix(".convex.cloud") || url.port != nil
    }

    /// Normalises user input into a Convex HTTP API base URL, or returns nil when it cannot be one.
    /// Accepts a bare deployment name, a `.convex.site` host (mapped to `.convex.cloud`) and any https URL.
    static func normalize(_ raw: String) -> URL? {
        var text = raw.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !text.isEmpty else { return nil }
        if !text.contains("://") {
            text = text.contains(".") ? "https://\(text)" : "https://\(text).convex.cloud"
        }
        guard var components = URLComponents(string: text), let host = components.host?.lowercased(), !host.isEmpty else { return nil }
        guard components.scheme?.lowercased() == "https" else { return nil }
        components.scheme = "https"
        components.host = host.hasSuffix(".convex.site") ? String(host.dropLast(".convex.site".count)) + ".convex.cloud" : host
        components.path = components.path.trimmingCharacters(in: CharacterSet(charactersIn: "/"))
        if !components.path.isEmpty { components.path = "/" + components.path }
        components.query = nil
        components.fragment = nil
        return components.url
    }
}
