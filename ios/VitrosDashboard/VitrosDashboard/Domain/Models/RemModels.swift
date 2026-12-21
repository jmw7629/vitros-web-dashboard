import Foundation

enum RemKind: String, Sendable { case analyzer, vision, lvcc }

struct RemStage: Hashable, Sendable, Identifiable {
    let key: String
    let label: String
    var id: String { key }
}

/// Mirrors convex/remProgressContract.ts exactly.
enum RemStages {
    static let analyzer: [RemStage] = [
        .init(key: "procurementPct", label: "Procurement"),
        .init(key: "cleaningPct", label: "Cleaning"),
        .init(key: "servicePct", label: "Service"),
        .init(key: "finalLinePct", label: "Final Line"),
        .init(key: "releaseTestingPct", label: "Release Testing"),
        .init(key: "packagingPct", label: "Packaging"),
        .init(key: "qaReleasePct", label: "QA Release"),
        .init(key: "sapReleasePct", label: "SAP Release"),
    ]
    static let vision: [RemStage] = [analyzer[2], analyzer[3], analyzer[5], analyzer[4], analyzer[6], analyzer[7]]
    static let lvcc: [RemStage] = [
        .init(key: "buildPct", label: "Build"),
        .init(key: "testPct", label: "Test"),
        .init(key: "packagingPct", label: "Packaging"),
        .init(key: "qaReleasePct", label: "QA Release"),
        .init(key: "sapReleasePct", label: "SAP Release"),
    ]

    static func stages(for kind: RemKind) -> [RemStage] {
        switch kind {
        case .analyzer: return analyzer
        case .vision: return vision
        case .lvcc: return lvcc
        }
    }

    static func kind(forAnalyzerType type: String) -> RemKind {
        type.uppercased() == "VISION" ? .vision : .analyzer
    }
}

struct PendingNote: Hashable, Sendable { let stage: String; let count: Int }

struct Analyzer: Identifiable, Hashable, Sendable {
    let id: String
    let serialNumber: String
    let analyzerType: String
    let currentStage: String
    let startDate: Date?
    let productionOrder: Int?
    let stageProgress: [String: Double]
    let overallPct: Double?
    let currentPct: Double?
    let isComplete: Bool
    let daysInStage: Int?
    let slaDays: Int?
    let progressEngineerName: String?
    let progressUpdatedAt: Date?
    let pendingNotes: [PendingNote]

    var kind: RemKind { RemStages.kind(forAnalyzerType: analyzerType) }
    var isOverSla: Bool {
        guard let days = daysInStage, let sla = slaDays else { return false }
        return days > sla
    }
}

struct LvccItem: Identifiable, Hashable, Sendable {
    let id: String
    let serialNumber: String
    let batchNumber: String?
    let itemType: String?
    let currentStage: String?
    let startDate: Date?
    let endDate: Date?
    let isComplete: Bool
    let stageProgress: [String: Double]
    let pendingNotes: [PendingNote]
}

struct WeeklyNote: Identifiable, Hashable, Sendable {
    let id: String
    let weekStart: Date?
    let weekNumber: Int
    let quarter: String
    let notes: [(product: String, content: String)]

    static func == (lhs: WeeklyNote, rhs: WeeklyNote) -> Bool { lhs.id == rhs.id }
    func hash(into hasher: inout Hasher) { hasher.combine(id) }
}

struct TrackerWeek: Identifiable, Hashable, Sendable {
    let id: String
    let year: Int
    let product: String
    let quarter: String
    let weekNumber: Int
    let weekStart: Date?
    let plan: Int
    let actual: Int?
    let weeklyForecast: Int?
    let accumulatedForecast: Int?
}

struct BuildPlanWeek: Identifiable, Hashable, Sendable {
    let id: String
    let year: Int
    let quarter: String
    let weekNumber: Int
    let weekStart: Date?
    let delivery: [String: Int]
    let capacity: [String: Int]
    let actuals: [String: Int]
}

struct StaffMember: Identifiable, Hashable, Sendable {
    let id: String
    let name: String
    let role: String?
    let wwid: String?
    let fte: Double?
    let started: Date?
    let completeAfter: Date?
    let trainingUntil: Date?
    let comment: String?
    let skills: [(name: String, value: String)]
    let certifications: [(name: String, value: String)]

    static func == (lhs: StaffMember, rhs: StaffMember) -> Bool { lhs.id == rhs.id }
    func hash(into hasher: inout Hasher) { hasher.combine(id) }
}

struct AnnualTarget: Identifiable, Hashable, Sendable {
    let id: String
    let year: Int
    let targetType: String
    let product: String?
    let targetValue: Double
    let actualValue: Double
    var attainment: Double { targetValue > 0 ? actualValue / targetValue : 0 }
}

enum RemMapping {
    private static func progress(_ value: JSONValue?) -> [String: Double] {
        var out: [String: Double] = [:]
        for (key, v) in value?.objectValue ?? [:] { if let d = v.doubleValue { out[key] = d } }
        return out
    }

    private static func notes(_ value: JSONValue?) -> [PendingNote] {
        (value?.arrayValue ?? []).compactMap { n in
            guard let stage = n["stage"]?.stringValue else { return nil }
            return PendingNote(stage: stage, count: n["count"]?.intValue ?? 0)
        }
    }

    static func analyzer(_ row: JSONValue) -> Analyzer? {
        guard let id = row["_id"]?.stringValue else { return nil }
        return Analyzer(
            id: id,
            serialNumber: row["serialNumber"]?.stringValue ?? "",
            analyzerType: row["analyzerType"]?.stringValue ?? "",
            currentStage: row["currentStage"]?.stringValue ?? "",
            startDate: DateParsing.date(row["startDate"]),
            productionOrder: row["productionOrder"]?.intValue,
            stageProgress: progress(row["stageProgress"]),
            overallPct: row["overallPct"]?.doubleValue,
            currentPct: row["currentPct"]?.doubleValue,
            isComplete: row["isComplete"]?.boolValue ?? false,
            daysInStage: row["daysInStage"]?.intValue,
            slaDays: row["slaDays"]?.intValue,
            progressEngineerName: row["progressEngineerName"]?.stringValue,
            progressUpdatedAt: DateParsing.date(row["progressUpdatedAt"]),
            pendingNotes: notes(row["pendingNotes"])
        )
    }

    static func lvcc(_ row: JSONValue) -> LvccItem? {
        guard let id = row["_id"]?.stringValue else { return nil }
        return LvccItem(
            id: id,
            serialNumber: row["serialNumber"]?.stringValue ?? "",
            batchNumber: row["batchNumber"]?.stringValue,
            itemType: row["itemType"]?.stringValue,
            currentStage: row["currentStage"]?.stringValue,
            startDate: DateParsing.date(row["startDate"]),
            endDate: DateParsing.date(row["endDate"]),
            isComplete: row["isComplete"]?.boolValue ?? false,
            stageProgress: progress(row["stageProgress"]),
            pendingNotes: notes(row["pendingNotes"])
        )
    }

    static func weeklyNote(_ row: JSONValue) -> WeeklyNote? {
        guard let id = row["_id"]?.stringValue else { return nil }
        let notes = (row["notes"]?.arrayValue ?? []).map { n in
            (product: n["product"]?.stringValue ?? "", content: n["content"]?.stringValue ?? "")
        }
        return WeeklyNote(
            id: id,
            weekStart: DateParsing.date(row["weekStart"]),
            weekNumber: row["weekNumber"]?.intValue ?? 0,
            quarter: row["quarter"]?.stringValue ?? "",
            notes: notes
        )
    }

    static func trackerWeek(_ row: JSONValue) -> TrackerWeek? {
        guard let id = row["_id"]?.stringValue else { return nil }
        return TrackerWeek(
            id: id,
            year: row["year"]?.intValue ?? 0,
            product: row["product"]?.stringValue ?? "",
            quarter: row["quarter"]?.stringValue ?? "",
            weekNumber: row["weekNumber"]?.intValue ?? 0,
            weekStart: DateParsing.date(row["weekStart"]),
            plan: row["plan"]?.intValue ?? 0,
            actual: row["actual"]?.intValue,
            weeklyForecast: row["weeklyForecast"]?.intValue,
            accumulatedForecast: row["accumulatedForecast"]?.intValue
        )
    }

    private static func intMap(_ value: JSONValue?) -> [String: Int] {
        var out: [String: Int] = [:]
        for (key, v) in value?.objectValue ?? [:] { if let i = v.intValue { out[key] = i } }
        return out
    }

    static func buildPlanWeek(_ row: JSONValue) -> BuildPlanWeek? {
        guard let id = row["_id"]?.stringValue else { return nil }
        return BuildPlanWeek(
            id: id,
            year: row["year"]?.intValue ?? 0,
            quarter: row["quarter"]?.stringValue ?? "",
            weekNumber: row["weekNumber"]?.intValue ?? 0,
            weekStart: DateParsing.date(row["weekStart"]),
            delivery: intMap(row["delivery"]),
            capacity: intMap(row["capacity"]),
            actuals: intMap(row["actuals"])
        )
    }

    private static func named(_ value: JSONValue?) -> [(name: String, value: String)] {
        (value?.arrayValue ?? []).map { (name: $0["name"]?.stringValue ?? "", value: $0["value"]?.stringValue ?? "") }
    }

    static func staff(_ row: JSONValue) -> StaffMember? {
        guard let id = row["_id"]?.stringValue else { return nil }
        return StaffMember(
            id: id,
            name: row["name"]?.stringValue ?? "",
            role: row["role"]?.stringValue,
            wwid: row["wwid"]?.stringValue,
            fte: row["fte"]?.doubleValue,
            started: DateParsing.date(row["started"]),
            completeAfter: DateParsing.date(row["completeAfter"]),
            trainingUntil: DateParsing.date(row["trainingUntil"]),
            comment: row["comment"]?.stringValue,
            skills: named(row["skills"]),
            certifications: named(row["certifications"])
        )
    }

    static func target(_ row: JSONValue) -> AnnualTarget? {
        guard let id = row["_id"]?.stringValue else { return nil }
        return AnnualTarget(
            id: id,
            year: row["year"]?.intValue ?? 0,
            targetType: row["targetType"]?.stringValue ?? "",
            product: row["product"]?.stringValue,
            targetValue: row["targetValue"]?.doubleValue ?? 0,
            actualValue: row["actualValue"]?.doubleValue ?? 0
        )
    }
}
