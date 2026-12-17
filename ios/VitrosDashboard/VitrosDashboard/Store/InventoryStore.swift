import Foundation
import Observation

enum LoadPhase: Equatable { case idle, loading, loaded, failed(String) }

/// Loads inventory data via server-authoritative Convex actions (same functions the web client calls).
@MainActor
@Observable
final class InventoryStore {
    private let session: AuthSession
    private(set) var parts: [Part] = []
    private(set) var transactions: [Transaction] = []
    private(set) var sapRecords: [SapRecord] = []
    private(set) var kits: [Kit] = []
    private(set) var cycleSchedules: [CycleSchedule] = []
    private(set) var cycleResults: [CycleResult] = []
    private(set) var phase: LoadPhase = .idle
    private(set) var lastLoaded: Date?

    init(session: AuthSession) { self.session = session }

    var client: ConvexClient { session.client }

    func loadIfNeeded() async {
        guard phase == .idle || (lastLoaded.map { Date().timeIntervalSince($0) > 120 } ?? true) else { return }
        await load()
    }

    func load() async {
        if parts.isEmpty { phase = .loading }
        do {
            async let stock = client.action("supabaseGateway:listStock", args: NoArgs(), as: [JSONValue].self)
            async let audit = client.action("supabaseGateway:listAuditLog", args: NoArgs(), as: [JSONValue].self)
            async let sap = client.action("supabaseGateway:listSapStaging", args: NoArgs(), as: [JSONValue].self)
            parts = try await stock.compactMap(InventoryMapping.part)
            transactions = (try? await audit)?.compactMap(InventoryMapping.transaction).sorted { $0.timestamp > $1.timestamp } ?? []
            sapRecords = (try? await sap)?.compactMap(InventoryMapping.sap).sorted { $0.timestamp > $1.timestamp } ?? []
            kits = (try? await client.action("supabaseGateway:listKits", args: NoArgs(), as: [JSONValue].self))?.compactMap(InventoryMapping.kit) ?? []
            if let summary = try? await client.action("cycleCountActions:loadSummary", args: NoArgs(), as: JSONValue.self) {
                cycleSchedules = (summary["schedules"]?.arrayValue ?? []).compactMap(InventoryMapping.cycleSchedule)
                cycleResults = (summary["results"]?.arrayValue ?? []).compactMap(InventoryMapping.cycleResult)
            }
            lastLoaded = Date()
            phase = .loaded
        } catch ConvexError.unauthenticated {
            await session.handleUnauthenticated()
        } catch {
            phase = .failed(error.localizedDescription)
        }
    }

    // MARK: - Writes (server validates, audits and stages SAP; idempotent via correlationId)

    struct ScanArgs: Encodable {
        let partNumber: String
        let mode: String
        let qty: Int
        let user: String
        let correlationId: String
        var analyzerSerial: String?
        var batchId: String?
    }

    func scan(partNumber: String, mode: TransactionMode, qty: Int, analyzerSerial: String? = nil) async throws -> JSONValue {
        let args = ScanArgs(
            partNumber: partNumber.trimmingCharacters(in: .whitespacesAndNewlines),
            mode: mode.rawValue,
            qty: qty,
            user: session.user?.name ?? session.role.title,
            correlationId: UUID().uuidString.lowercased(),
            analyzerSerial: analyzerSerial?.isEmpty == true ? nil : analyzerSerial
        )
        let result = try await client.action("inventoryActions:scanStockTransition", args: args, as: JSONValue.self)
        await load()
        return result
    }

    struct SapBatchArgs: Encodable { let ids: [String] }

    func markSapReady(ids: [String]) async throws {
        _ = try await client.action("inventoryActions:markSapBatchReady", args: SapBatchArgs(ids: ids), as: JSONValue.self)
        await load()
    }

    func markSapExported(ids: [String]) async throws {
        _ = try await client.action("inventoryActions:markSapBatchExported", args: SapBatchArgs(ids: ids), as: JSONValue.self)
        await load()
    }

    // MARK: - Lookups

    func part(number: String) -> Part? {
        let key = number.trimmingCharacters(in: .whitespaces).uppercased()
        return parts.first { $0.partNumber.uppercased() == key }
    }
}
