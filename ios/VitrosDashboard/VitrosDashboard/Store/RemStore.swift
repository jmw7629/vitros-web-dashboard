import Foundation
import Observation

@MainActor
@Observable
final class RemStore {
    private let session: AuthSession
    private(set) var analyzers: [Analyzer] = []
    private(set) var lvccItems: [LvccItem] = []
    private(set) var weeklyNotes: [WeeklyNote] = []
    private(set) var trackerWeeks: [TrackerWeek] = []
    private(set) var buildPlan: [BuildPlanWeek] = []
    private(set) var staff: [StaffMember] = []
    private(set) var targets: [AnnualTarget] = []
    private(set) var phase: LoadPhase = .idle
    private(set) var lastLoaded: Date?

    init(session: AuthSession) { self.session = session }

    func loadIfNeeded() async {
        guard phase == .idle || (lastLoaded.map { Date().timeIntervalSince($0) > 120 } ?? true) else { return }
        await load()
    }

    func load() async {
        if analyzers.isEmpty { phase = .loading }
        do {
            async let core = session.client.action("remReadActions:listCore", args: NoArgs(), as: JSONValue.self)
            async let planning = session.client.action("remReadActions:listPlanning", args: NoArgs(), as: JSONValue.self)
            let c = try await core
            analyzers = (c["analyzers"]?.arrayValue ?? []).compactMap(RemMapping.analyzer)
            lvccItems = (c["lvccItems"]?.arrayValue ?? []).compactMap(RemMapping.lvcc)
            weeklyNotes = (c["weeklyNotes"]?.arrayValue ?? []).compactMap(RemMapping.weeklyNote).sorted { ($0.weekStart ?? .distantPast) > ($1.weekStart ?? .distantPast) }
            let p = try await planning
            trackerWeeks = (p["trackerWeekly"]?.arrayValue ?? []).compactMap(RemMapping.trackerWeek)
            buildPlan = (p["buildPlan"]?.arrayValue ?? []).compactMap(RemMapping.buildPlanWeek).sorted { ($0.year, $0.weekNumber) < ($1.year, $1.weekNumber) }
            staff = (p["staff"]?.arrayValue ?? []).compactMap(RemMapping.staff)
            targets = (p["targets"]?.arrayValue ?? []).compactMap(RemMapping.target)
            lastLoaded = Date()
            phase = .loaded
        } catch ConvexError.unauthenticated {
            await session.handleUnauthenticated()
        } catch {
            phase = .failed(error.localizedDescription)
        }
    }

    // MARK: - Derived

    var wip: [Analyzer] { analyzers.filter { !$0.isComplete } }
    var completed: [Analyzer] { analyzers.filter(\.isComplete) }
    var vitrosAnalyzers: [Analyzer] { analyzers.filter { $0.kind == .analyzer } }
    var visionAnalyzers: [Analyzer] { analyzers.filter { $0.kind == .vision } }

    func wipByStage(kind: RemKind) -> [(stage: RemStage, items: [Analyzer])] {
        let stages = RemStages.stages(for: kind)
        let pool = wip.filter { $0.kind == kind }
        return stages.map { stage in
            (stage, pool.filter { $0.currentStage.caseInsensitiveCompare(stage.label) == .orderedSame })
        }
    }

    func typeBreakdown() -> [(type: String, count: Int)] {
        Dictionary(grouping: analyzers, by: { $0.analyzerType.isEmpty ? "Unknown" : $0.analyzerType })
            .map { ($0.key, $0.value.count) }
            .sorted { $0.1 > $1.1 }
    }

    var currentYear: Int { Calendar.current.component(.year, from: Date()) }
}
