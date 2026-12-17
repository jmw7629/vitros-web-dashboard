import Foundation

/// Errors surfaced by the Convex HTTP transport. Messages are user-presentable.
enum ConvexError: LocalizedError, Equatable {
    case notConfigured
    case invalidURL
    case unauthenticated
    case server(String)
    case transport(String)
    case decoding(String)

    var errorDescription: String? {
        switch self {
        case .notConfigured: return "The Convex deployment URL has not been set."
        case .invalidURL: return "The Convex deployment URL is not valid."
        case .unauthenticated: return "Your session has expired. Sign in again."
        case .server(let message): return message
        case .transport(let message): return "Network error: \(message)"
        case .decoding(let message): return "Unexpected server response: \(message)"
        }
    }
}

/// Minimal, dependency-free client for the Convex HTTP API.
///
/// Every call is `POST {deployment}/api/{kind}` with `{ path, args, format: "json" }`.
/// Authentication is a bearer JWT issued by `auth:signIn` (Convex Auth).
actor ConvexClient {
    private let session: URLSession
    private var deploymentURL: URL?
    private var token: String?

    init(deploymentURL: URL?, token: String?, session: URLSession = .shared) {
        self.deploymentURL = deploymentURL
        self.token = token
        self.session = session
    }

    func configure(deploymentURL: URL?) { self.deploymentURL = deploymentURL }
    func setToken(_ token: String?) { self.token = token }
    var isConfigured: Bool { deploymentURL != nil }

    func query<Args: Encodable, Result: Decodable>(_ path: String, args: Args, as: Result.Type) async throws -> Result {
        try await call(kind: "query", path: path, args: args)
    }

    func mutation<Args: Encodable, Result: Decodable>(_ path: String, args: Args, as: Result.Type) async throws -> Result {
        try await call(kind: "mutation", path: path, args: args)
    }

    func action<Args: Encodable, Result: Decodable>(_ path: String, args: Args, as: Result.Type) async throws -> Result {
        try await call(kind: "action", path: path, args: args)
    }

    // MARK: - Transport

    private struct Envelope<Args: Encodable>: Encodable {
        let path: String
        let args: Args
        let format = "json"
    }

    private struct Response<Value: Decodable>: Decodable {
        let status: String
        let value: Value?
        let errorMessage: String?
        let errorData: JSONValue?
    }

    private func call<Args: Encodable, Result: Decodable>(kind: String, path: String, args: Args) async throws -> Result {
        guard let base = deploymentURL else { throw ConvexError.notConfigured }
        let url = base.appending(path: "api/\(kind)")
        var request = URLRequest(url: url)
        request.httpMethod = "POST"
        request.timeoutInterval = 30
        request.setValue("application/json", forHTTPHeaderField: "Content-Type")
        request.setValue("VitrosDashboard-iOS/1.0", forHTTPHeaderField: "Convex-Client")
        if let token { request.setValue("Bearer \(token)", forHTTPHeaderField: "Authorization") }
        request.httpBody = try JSONEncoder().encode(Envelope(path: path, args: args))

        let (data, response): (Data, URLResponse)
        do {
            (data, response) = try await session.data(for: request)
        } catch {
            throw ConvexError.transport(error.localizedDescription)
        }
        guard let http = response as? HTTPURLResponse else { throw ConvexError.transport("No HTTP response") }
        if http.statusCode == 401 { throw ConvexError.unauthenticated }

        let decoder = JSONDecoder()
        do {
            let decoded = try decoder.decode(Response<Result>.self, from: data)
            if decoded.status == "success" {
                if let value = decoded.value { return value }
                // `value: null` (e.g. auth:currentUser when signed out) decodes as a missing optional.
                return try decoder.decode(Result.self, from: Data("null".utf8))
            }
            let message = decoded.errorMessage ?? "Request failed (\(http.statusCode))"
            if message.localizedCaseInsensitiveContains("unauthenticated") || message.localizedCaseInsensitiveContains("not authenticated") {
                throw ConvexError.unauthenticated
            }
            throw ConvexError.server(Self.humanize(message))
        } catch let error as ConvexError {
            throw error
        } catch {
            if http.statusCode >= 400 {
                throw ConvexError.server("Request failed (\(http.statusCode))")
            }
            throw ConvexError.decoding(error.localizedDescription)
        }
    }

    /// Strips Convex's "[Request ID: …] Server Error Uncaught Error:" preamble.
    private static func humanize(_ raw: String) -> String {
        var text = raw
        if let range = text.range(of: "Uncaught Error: ") { text = String(text[range.upperBound...]) }
        if let range = text.range(of: "\n    at ") { text = String(text[..<range.lowerBound]) }
        return text.trimmingCharacters(in: .whitespacesAndNewlines)
    }
}

/// Empty argument payload for zero-arg Convex functions.
struct NoArgs: Encodable {}
