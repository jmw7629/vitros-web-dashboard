import Foundation

enum StockStatus: String, CaseIterable, Sendable, Identifiable {
    case ok = "OK", low = "LOW", out = "OUT", over = "OVER"
    var id: String { rawValue }
    var label: String {
        switch self {
        case .ok: return "Healthy"
        case .low: return "Low"
        case .out: return "Out"
        case .over: return "Over"
        }
    }
}

struct Part: Identifiable, Hashable, Sendable {
    let id: String
    let partNumber: String
    let description: String
    let type: String
    let qoh: Int
    let minQty: Int
    let maxQty: Int
    let onPlan: Bool
    let binLocation: String
    let module: String
    let systemSide: String
    let unitCost: Double
    let lastActivity: Date?

    var status: StockStatus { InventoryRules.status(qoh: qoh, minQty: minQty, maxQty: maxQty) }
    var extendedValue: Double { Double(qoh) * unitCost }
}

enum TransactionMode: String, Sendable, CaseIterable, Identifiable {
    case receive = "RECEIVE", `in` = "IN", out = "OUT", adjust = "ADJUST", stockout = "STOCKOUT"
    var id: String { rawValue }

    var label: String {
        switch self {
        case .receive: return "Receive"
        case .in: return "Stock In"
        case .out: return "Consume"
        case .adjust: return "Adjust"
        case .stockout: return "Stock-Out"
        }
    }
}

struct Transaction: Identifiable, Hashable, Sendable {
    let id: String
    let timestamp: Date
    let user: String
    let mode: String
    let partNumber: String
    let description: String
    let qty: Int
    let qtyBefore: Int
    let qtyAfter: Int
    let sapStatus: String
}

struct SapRecord: Identifiable, Hashable, Sendable {
    let id: String
    let timestamp: Date
    let mode: String
    let partNumber: String
    let description: String
    let qty: Int
    let movementType: String
    let plantCode: String
    let storageLocation: String
    let status: String
    let exportStatus: String
    let correlationId: String?
}

struct KitComponent: Hashable, Sendable {
    let partNumber: String
    let description: String
    let qtyRequired: Int
    let module: String?
}

struct Kit: Identifiable, Hashable, Sendable {
    let id: String
    let kitId: String
    let name: String
    let basePartNumber: String
    let revision: String
    let components: [KitComponent]
}

struct CycleSchedule: Identifiable, Hashable, Sendable {
    let id: String
    let name: String
    let frequency: String
    let nextDue: Date?
    let partCount: Int
}

struct CycleResult: Identifiable, Hashable, Sendable {
    let id: String
    let completedAt: Date?
    let partNumber: String
    let expected: Int
    let counted: Int
    var variance: Int { counted - expected }
}

// MARK: - Mapping from Supabase/Convex row shapes (mirrors web mapStockToPart etc.)

enum InventoryMapping {
    static func part(_ row: JSONValue) -> Part? {
        guard let id = row.first("id", "_id")?.stringValue else { return nil }
        return Part(
            id: id,
            partNumber: row["part_number"]?.stringValue ?? "",
            description: row["description"]?.stringValue ?? "",
            type: row["type"]?.stringValue ?? "Required",
            qoh: row["qty_on_hand"]?.intValue ?? 0,
            minQty: row["min_qty"]?.intValue ?? 0,
            maxQty: row["max_qty"]?.intValue ?? 0,
            onPlan: row["on_plan"]?.boolValue ?? false,
            binLocation: row["bin_location"]?.stringValue ?? "",
            module: row["module"]?.stringValue ?? "",
            systemSide: row["system_side"]?.stringValue ?? "Not mapped",
            unitCost: row["unit_cost"]?.doubleValue ?? 0,
            lastActivity: DateParsing.date(row.first("last_activity", "updated_at"))
        )
    }

    static func transaction(_ row: JSONValue) -> Transaction? {
        guard let id = row.first("id", "_id")?.stringValue else { return nil }
        let nv = row["new_value"] ?? .object([:])
        return Transaction(
            id: id,
            timestamp: DateParsing.date(row["created_at"]) ?? .distantPast,
            user: row["user_name"]?.stringValue ?? "",
            mode: row["action"]?.stringValue ?? "",
            partNumber: row["part_number"]?.stringValue ?? "",
            description: nv["description"]?.stringValue ?? "",
            qty: nv["qty"]?.intValue ?? 0,
            qtyBefore: nv.first("qty_before", "qtyBefore")?.intValue ?? 0,
            qtyAfter: nv.first("qty_after", "qtyAfter")?.intValue ?? 0,
            sapStatus: nv["sap_status"]?.stringValue ?? "NOT_PUSHED"
        )
    }

    static func sap(_ row: JSONValue) -> SapRecord? {
        guard let id = row.first("id", "_id")?.stringValue else { return nil }
        return SapRecord(
            id: id,
            timestamp: DateParsing.date(row["created_at"]) ?? .distantPast,
            mode: row["mode"]?.stringValue ?? "RECEIVE",
            partNumber: row["part_number"]?.stringValue ?? "",
            description: row["description"]?.stringValue ?? "",
            qty: row["qty"]?.intValue ?? 0,
            movementType: row["movement_type"]?.stringValue ?? "101",
            plantCode: row["plant_code"]?.stringValue ?? "US08",
            storageLocation: row["storage_location"]?.stringValue ?? "MAIN",
            status: row["status"]?.stringValue ?? "NOT_PUSHED",
            exportStatus: row["export_status"]?.stringValue ?? "pending",
            correlationId: row["correlation_id"]?.stringValue
        )
    }

    static func kit(_ row: JSONValue) -> Kit? {
        guard let id = row.first("id", "_id")?.stringValue else { return nil }
        let components = (row["components"]?.arrayValue ?? []).map { c in
            KitComponent(
                partNumber: c.first("partNumber", "part_number")?.stringValue ?? "",
                description: c["description"]?.stringValue ?? "",
                qtyRequired: c.first("qtyRequired", "qty_required", "qty")?.intValue ?? 0,
                module: c["module"]?.stringValue
            )
        }
        return Kit(
            id: id,
            kitId: row.first("kit_id", "base_part_number")?.stringValue ?? id,
            name: row["name"]?.stringValue ?? "",
            basePartNumber: row["base_part_number"]?.stringValue ?? "",
            revision: row["revision"]?.stringValue ?? "1",
            components: components
        )
    }

    static func cycleSchedule(_ row: JSONValue) -> CycleSchedule? {
        guard let id = row.first("id", "_id")?.stringValue else { return nil }
        return CycleSchedule(
            id: id,
            name: row.first("name", "title")?.stringValue ?? "Schedule",
            frequency: row["frequency"]?.stringValue ?? "",
            nextDue: DateParsing.date(row.first("next_due", "nextDue", "due_date")),
            partCount: row.first("part_count", "partCount")?.intValue ?? (row.first("parts", "part_numbers")?.arrayValue?.count ?? 0)
        )
    }

    static func cycleResult(_ row: JSONValue) -> CycleResult? {
        guard let id = row.first("id", "_id")?.stringValue else { return nil }
        return CycleResult(
            id: id,
            completedAt: DateParsing.date(row.first("completed_at", "completedAt", "created_at")),
            partNumber: row.first("part_number", "partNumber")?.stringValue ?? "",
            expected: row.first("expected_qty", "expected", "system_qty")?.intValue ?? 0,
            counted: row.first("counted_qty", "counted", "actual_qty")?.intValue ?? 0
        )
    }
}

enum DateParsing {
    private static let iso = ISO8601DateFormatter()
    private static let isoFractional: ISO8601DateFormatter = {
        let f = ISO8601DateFormatter()
        f.formatOptions = [.withInternetDateTime, .withFractionalSeconds]
        return f
    }()
    private static let dateOnly: DateFormatter = {
        let f = DateFormatter()
        f.locale = Locale(identifier: "en_US_POSIX")
        f.timeZone = TimeZone(identifier: "UTC")
        f.dateFormat = "yyyy-MM-dd"
        return f
    }()

    static func date(_ value: JSONValue?) -> Date? {
        guard let value else { return nil }
        if let number = value.doubleValue, number > 1_000_000_000 {
            return Date(timeIntervalSince1970: number > 10_000_000_000 ? number / 1000 : number)
        }
        guard let string = value.stringValue, !string.isEmpty else { return nil }
        return isoFractional.date(from: string) ?? iso.date(from: string) ?? dateOnly.date(from: string)
    }
}
