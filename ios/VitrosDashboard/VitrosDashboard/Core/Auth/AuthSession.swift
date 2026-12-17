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
        // A stored URL that is not a Convex deployment can never sign in; send the user back to setup.
        let stored = UserDefaults.standard.string(forKey: Keys.deployment).flatMap(URL.init(string:))
            .flatMap { Deployment.looksLikeConvex($0) ? $0 : nil }
        deploymentURL = stored
        client = ConvexClient(deploymentURL: stored, token: Keychain.get(Keys.token))
    }

    // MARK: - Deployment

    /// Validates a deployment URL by asking it for the current user, then stores it.
    /// Returns a user-presentable error, or nil on success.
    func connect(_ raw: String) async -> String? {
        guard let url = Deployment.normalize(raw) else {
            return "Use a full https:// URL, for example \(Deployment.production.absoluteString)."
        }
        let probe = ConvexClient(deploymentURL: url, token: nil)
        do {
            _ = try await probe.query("auth:currentUser", args: NoArgs(), as: CurrentUser?.self)
        } catch let error as ConvexError {
            switch error {
            case .unauthenticated:
                break // The deployment answered; auth is enforced server-side.
            case .transport(let message):
                return "Could not reach \(url.host() ?? url.absoluteString): \(message)"
            default:
                return "\(url.host() ?? url.absoluteString) is not a VITROS Convex deployment. \(error.localizedDescription)"
            }
        } catch {
            return "Could not verify the deployment: \(error.localizedDescription)"
        }
        deploymentURL = url
        UserDefaults.standard.set(url.absoluteString, forKey: Keys.deployment)
        await client.configure(deploymentURL: url)
        return nil
    }

    /// Forgets the stored deployment and signs out, returning the app to first-run setup.
    func resetDeployment() async {
        await clearSession()
        UserDefaults.standard.removeObject(forKey: Keys.deployment)
        deploymentURL = nil
        lastError = nil
        await client.configure(deploymentURL: nil)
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
            lastError = Self.describeSignInFailure(error, credential: credential)
            await clearSession()
        }
    }

    /// Convex masks uncaught server errors as "Server Error" in production. Translate that, and the
    /// known server-side rejections, into something a person at the login screen can act on.
    private static func describeSignInFailure(_ error: Error, credential: RoleCredential) -> String {
        guard let convexError = error as? ConvexError else { return error.localizedDescription }
        switch convexError {
        case .notConfigured, .invalidURL:
            return "The deployment URL is missing or invalid. Change it in Settings."
        case .server(let message):
            let generic = message.localizedCaseInsensitiveContains("Server Error")
                && !message.localizedCaseInsensitiveContains("Uncaught")
            switch credential {
            case .superuser where generic || message.localizedCaseInsensitiveContains("Superuser verification failed"):
                return "Superuser verification failed. Check the password. After 6 failed attempts, superuser sign-in is locked for an hour."
            case .superuser where message.localizedCaseInsensitiveContains("not configured"):
                return "Superuser sign-in is not configured on this deployment."
            case .engineer where generic:
                return "No active employee matches those initials."
            default:
                return message
            }
        default:
            return convexError.localizedDescription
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
