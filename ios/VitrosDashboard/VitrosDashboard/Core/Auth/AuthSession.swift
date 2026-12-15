import Foundation
import Observation

/// Roles issued by the server. The server is the authority; this mirrors it for presentation gating.
enum UserRole: String, Codable, Sendable, CaseIterable {
    case superuser, engineer, viewer

    var title: String {
        switch self {
        case .superuser: return "Superuser"
        case .engineer: return "Engineer"
        case .viewer: return "Viewer"
        }
    }
}

struct CurrentUser: Decodable, Equatable, Sendable {
    let _id: String
    let name: String?
    let email: String?
    let role: String

    var userRole: UserRole { UserRole(rawValue: role) ?? .viewer }
}

enum RoleCredential: Sendable {
    case engineer(initials: String)
    case superuser(secret: String)
}

/// Owns the Convex deployment URL, the Keychain-backed session token and the signed-in user.
@MainActor
@Observable
final class AuthSession {
    private enum Keys {
        static let deployment = "vitros.deploymentURL"
        static let token = "token"
        static let refresh = "refreshToken"
    }

    let client: ConvexClient
    private(set) var deploymentURL: URL?
    private(set) var user: CurrentUser?
    private(set) var isRestoring = true
    private(set) var isSigningIn = false
    var lastError: String?

    var isConfigured: Bool { deploymentURL != nil }
    var isAuthenticated: Bool { user != nil }
    var role: UserRole { user?.userRole ?? .viewer }

    init() {
        let stored = UserDefaults.standard.string(forKey: Keys.deployment).flatMap(URL.init(string:))
        deploymentURL = stored
        client = ConvexClient(deploymentURL: stored, token: Keychain.get(Keys.token))
    }

    // MARK: - Deployment

    func setDeploymentURL(_ raw: String) -> Bool {
        let trimmed = raw.trimmingCharacters(in: .whitespacesAndNewlines).trimmingCharacters(in: CharacterSet(charactersIn: "/"))
        guard let url = URL(string: trimmed), url.scheme == "https", url.host() != nil else { return false }
        deploymentURL = url
        UserDefaults.standard.set(url.absoluteString, forKey: Keys.deployment)
        Task { await client.configure(deploymentURL: url) }
        return true
    }

    // MARK: - Session lifecycle

    func restore() async {
        defer { isRestoring = false }
        guard deploymentURL != nil, Keychain.get(Keys.token) != nil else { return }
        do {
            user = try await client.query("auth:currentUser", args: NoArgs(), as: CurrentUser?.self)
            if user == nil { await clearSession() }
        } catch {
            await clearSession()
        }
    }

    func signIn(_ credential: RoleCredential) async {
        isSigningIn = true
        lastError = nil
        defer { isSigningIn = false }
        do {
            let args: SignInArgs
            switch credential {
            case .engineer(let initials):
                args = SignInArgs(provider: "vitros-role", params: ["role": "engineer", "initials": initials.uppercased()])
            case .superuser(let secret):
                args = SignInArgs(provider: "vitros-role", params: ["role": "superuser", "secret": secret])
            }
            let result = try await client.action("auth:signIn", args: args, as: SignInResult.self)
            guard let tokens = result.tokens else { throw ConvexError.server("Sign-in did not return a session.") }
            Keychain.set(tokens.token, for: Keys.token)
            Keychain.set(tokens.refreshToken, for: Keys.refresh)
            await client.setToken(tokens.token)
            user = try await client.query("auth:currentUser", args: NoArgs(), as: CurrentUser?.self)
            if user == nil { throw ConvexError.server("Signed in, but no user profile was returned.") }
        } catch {
            lastError = error.localizedDescription
            await clearSession()
        }
    }

    func signOut() async {
        _ = try? await client.action("auth:signOut", args: NoArgs(), as: JSONValue?.self)
        await clearSession()
    }

    /// Called by stores when a request comes back unauthenticated.
    func handleUnauthenticated() async { await clearSession() }

    private func clearSession() async {
        Keychain.remove(Keys.token)
        Keychain.remove(Keys.refresh)
        await client.setToken(nil)
        user = nil
    }

    private struct SignInArgs: Encodable {
        let provider: String
        let params: [String: String]
    }

    private struct SignInResult: Decodable {
        struct Tokens: Decodable { let token: String; let refreshToken: String }
        let tokens: Tokens?
    }
}
