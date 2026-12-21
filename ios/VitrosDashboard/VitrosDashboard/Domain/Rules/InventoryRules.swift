import Foundation

/// Canonical inventory formulas. Mirrors src/hooks/useConvexData.tsx `getStatus`
/// and src/pages/inventory/ExecutiveDashboard.tsx KPI derivations. Views never compute these.
enum InventoryRules {
    static func status(qoh: Int, minQty: Int, maxQty: Int) -> StockStatus {
        if qoh <= 0 { return .out }
        if qoh < minQty { return .low }
        if qoh > maxQty { return .over }
        return .ok
    }

    enum Scope: String, CaseIterable, Identifiable {
        case all = "ALL", stockingPlan = "SP_ONLY"
        var id: String { rawValue }
        var label: String { self == .all ? "All Parts" : "Stocking Plan" }
    }

    static func scoped(_ parts: [Part], _ scope: Scope) -> [Part] {
        scope == .all ? parts : parts.filter(\.onPlan)
    }

    struct KpiSnapshot {
        let skus: Int
        let totalUnits: Int
        let healthPct: Int
        let okCount: Int
        let lowCount: Int
        let outCount: Int
        let requiredOut: Int
        let reorderCount: Int
        let reorderUnits: Int
        let onPlanCount: Int
        let onPlanHealthPct: Int
        let onPlanOut: Int
        let activity: Int
        let outTx: Int
        let inTx: Int
        let kits: Int
        let kitComponents: Int
        let today: Int
        let sapReady: Int
        let sapPosted: Int
        let sapErrors: Int
    }

    static func kpis(parts allParts: [Part], transactions: [Transaction], kits: [Kit], sap: [SapRecord], scope: Scope, now: Date = Date()) -> KpiSnapshot {
        let parts = scoped(allParts, scope)
        let total = max(parts.count, 1)
        let ok = parts.filter { $0.status == .ok }.count
        let low = parts.filter { $0.status == .low }.count
        let out = parts.filter { $0.status == .out }.count
        let reorder = parts.filter { $0.qoh < $0.minQty }
        let onPlan = allParts.filter(\.onPlan)
        let onPlanOk = onPlan.filter { $0.status == .ok }.count
        let startOfDay = Calendar.current.startOfDay(for: now)
        return KpiSnapshot(
            skus: parts.count,
            totalUnits: parts.reduce(0) { $0 + $1.qoh },
            healthPct: Int((Double(ok) / Double(total) * 100).rounded()),
            okCount: ok,
            lowCount: low,
            outCount: out,
            requiredOut: parts.filter { $0.qoh == 0 && $0.type == "Required" }.count,
            reorderCount: reorder.count,
            reorderUnits: reorder.reduce(0) { $0 + max(0, $1.maxQty - $1.qoh) },
            onPlanCount: onPlan.count,
            onPlanHealthPct: onPlan.isEmpty ? 0 : Int((Double(onPlanOk) / Double(onPlan.count) * 100).rounded()),
            onPlanOut: onPlan.filter { $0.status == .out }.count,
            activity: transactions.count,
            outTx: transactions.filter { $0.mode == "OUT" }.count,
            inTx: transactions.filter { $0.mode == "IN" || $0.mode == "RECEIVE" }.count,
            kits: kits.count,
            kitComponents: kits.reduce(0) { $0 + $1.components.count },
            today: transactions.filter { $0.timestamp >= startOfDay }.count,
            sapReady: sap.filter { $0.exportStatus == "ready" }.count,
            sapPosted: sap.filter { $0.exportStatus == "exported" }.count,
            sapErrors: sap.filter { $0.status.uppercased().contains("ERROR") }.count
        )
    }

    // MARK: ABC classification (Pareto by extended value: A 80%, B 95%, C rest)

    enum AbcClass: String, CaseIterable, Identifiable { case a = "A", b = "B", c = "C"; var id: String { rawValue } }

    static func abcClassification(_ parts: [Part]) -> [(part: Part, cls: AbcClass, cumulativePct: Double)] {
        let sorted = parts.sorted { $0.extendedValue > $1.extendedValue }
        let total = sorted.reduce(0) { $0 + $1.extendedValue }
        guard total > 0 else { return sorted.map { ($0, .c, 0) } }
        var running = 0.0
        return sorted.map { part in
            running += part.extendedValue
            let pct = running / total
            let cls: AbcClass = pct <= 0.80 ? .a : (pct <= 0.95 ? .b : .c)
            return (part, cls, pct)
        }
    }

    // MARK: Aging buckets by last activity

    enum AgeBucket: String, CaseIterable, Identifiable {
        case fresh = "0–30d", recent = "31–90d", stale = "91–180d", aged = "181–365d", dormant = "365d+", unknown = "No activity"
        var id: String { rawValue }
    }

    static func ageBucket(for part: Part, now: Date = Date()) -> AgeBucket {
        guard let last = part.lastActivity else { return .unknown }
        let days = Calendar.current.dateComponents([.day], from: last, to: now).day ?? 0
        switch days {
        case ..<31: return .fresh
        case 31..<91: return .recent
        case 91..<181: return .stale
        case 181..<366: return .aged
        default: return .dormant
        }
    }

    // MARK: Turnover (annualized consumption / average on-hand)

    static func turnover(parts: [Part], transactions: [Transaction], windowDays: Int = 90, now: Date = Date()) -> Double {
        let cutoff = now.addingTimeInterval(-Double(windowDays) * 86_400)
        let consumed = transactions.filter { $0.mode == "OUT" && $0.timestamp >= cutoff }.reduce(0) { $0 + $1.qty }
        let onHand = parts.reduce(0) { $0 + $1.qoh }
        guard onHand > 0 else { return 0 }
        return Double(consumed) * (365.0 / Double(windowDays)) / Double(onHand)
    }

    // MARK: Kit buildability

    static func buildableKits(_ kit: Kit, parts: [Part]) -> Int {
        let byPart = Dictionary(parts.map { ($0.partNumber.uppercased(), $0.qoh) }, uniquingKeysWith: { a, _ in a })
        var limit = Int.max
        for component in kit.components where component.qtyRequired > 0 {
            let available = byPart[component.partNumber.uppercased()] ?? 0
            limit = min(limit, available / component.qtyRequired)
        }
        return limit == Int.max ? 0 : limit
    }
}
