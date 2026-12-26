import CryptoKit
import Foundation

/// Keeps the embedded dashboard current without an app update.
///
/// The published web build carries a manifest (`app-build.json`) with a build number and a
/// SHA-256 for every file. A newer build is downloaded beside the running one, verified in
/// full and only then selected. The build shipped inside the app is always the fallback:
/// offline, after a failed download, or when a downloaded build does not start.
actor WebUpdater {
    struct Manifest: Codable {
        struct File: Codable { let path: String; let size: Int; let sha256: String }
        let schema: Int
        let build: Int
        let minimumShell: Int
        let files: [File]
    }

    struct Release: Equatable, Sendable { let build: Int; let root: URL }

    enum UpdateError: Error { case invalidManifest, badResponse, corruptFile(String) }

    /// Raise together with `minimumShell` when the web build needs a new native feature.
    static let shellVersion = 1
    static let manifestName = "app-build.json"
    static let publishedSite = URL(string: "https://raw.githubusercontent.com/jmw7629/vitros-web-dashboard/gh-pages/")!

    private static let maximumFiles = 500
    private static let maximumBytes = 60_000_000
    /// Quitting right after launch also leaves a start unconfirmed, so one is not proof of a bad build.
    private static let maximumUnconfirmedStarts = 2
    private enum Key { static let current = "web.current", rejected = "web.rejected", starts = "web.unconfirmedStarts" }

    private let bundled: Release
    private let storage: URL
    private let site: URL
    private let defaults: UserDefaults
    private var checking = false

    init(bundledRoot: URL, storage: URL, site: URL = WebUpdater.publishedSite, defaults: UserDefaults = .standard) {
        self.bundled = Release(build: Self.readManifest(in: bundledRoot)?.build ?? 0, root: bundledRoot)
        self.storage = storage
        self.site = site
        self.defaults = defaults
    }

    /// The release to show now. Counts a start; `confirmStarted` clears the count once the page is up.
    func beginStart() -> Release {
        let release = newest()
        guard release != bundled else { return bundled }
        let starts = defaults.integer(forKey: Key.starts)
        if starts >= Self.maximumUnconfirmedStarts {
            reject(release)
            return bundled
        }
        defaults.set(starts + 1, forKey: Key.starts)
        return release
    }

    func confirmStarted(_ release: Release) {
        if release == newest() { defaults.set(0, forKey: Key.starts) }
    }

    /// Never offers this build again. A later build is still accepted.
    func reject(_ release: Release) {
        guard release != bundled else { return }
        defaults.set(release.build, forKey: Key.rejected)
        defaults.removeObject(forKey: Key.current)
        defaults.set(0, forKey: Key.starts)
    }

    /// Downloads a newer published build, if there is one. Returns true when it is ready to show.
    func check(showing: Release) async throws -> Bool {
        guard !checking else { return false }
        checking = true
        defer { checking = false }

        let configuration = URLSessionConfiguration.ephemeral
        configuration.requestCachePolicy = .reloadIgnoringLocalCacheData
        configuration.timeoutIntervalForRequest = 30
        let session = URLSession(configuration: configuration)
        defer { session.finishTasksAndInvalidate() }

        let data = try await fetch(Self.manifestName, session)
        let manifest = try JSONDecoder().decode(Manifest.self, from: data)
        try validate(manifest)
        guard manifest.minimumShell <= Self.shellVersion,
              manifest.build > newest().build,
              manifest.build != defaults.integer(forKey: Key.rejected) else { return newest().build > showing.build }

        let files = FileManager.default
        try files.createDirectory(at: storage, withIntermediateDirectories: true)
        var folder = storage
        var values = URLResourceValues()
        values.isExcludedFromBackup = true
        try? folder.setResourceValues(values)

        let staging = storage.appendingPathComponent("staging", isDirectory: true)
        try? files.removeItem(at: staging)
        defer { try? files.removeItem(at: staging) }
        for file in manifest.files {
            var content = try? Data(contentsOf: showing.root.appendingPathComponent(file.path))
            if content.map({ Self.matches($0, file) }) != true { content = try await fetch(file.path, session) }
            guard let content, Self.matches(content, file) else { throw UpdateError.corruptFile(file.path) }
            let destination = staging.appendingPathComponent(file.path)
            try files.createDirectory(at: destination.deletingLastPathComponent(), withIntermediateDirectories: true)
            try content.write(to: destination)
        }
        try data.write(to: staging.appendingPathComponent(Self.manifestName))

        let ready = folderFor(manifest.build)
        try? files.removeItem(at: ready)
        try files.moveItem(at: staging, to: ready)
        defaults.set(0, forKey: Key.starts)
        defaults.set(manifest.build, forKey: Key.current)
        // The page on screen may still load files from its own folder.
        for old in (try? files.contentsOfDirectory(at: storage, includingPropertiesForKeys: nil)) ?? []
        where ![ready.lastPathComponent, showing.root.lastPathComponent].contains(old.lastPathComponent) {
            try? files.removeItem(at: old)
        }
        return true
    }

    // MARK: Internals

    private func folderFor(_ build: Int) -> URL { storage.appendingPathComponent(String(build), isDirectory: true) }

    private func newest() -> Release {
        let build = defaults.integer(forKey: Key.current)
        let root = folderFor(build)
        guard build > bundled.build, Self.readManifest(in: root)?.build == build,
              FileManager.default.fileExists(atPath: root.appendingPathComponent("index.html").path) else { return bundled }
        return Release(build: build, root: root)
    }

    private func fetch(_ path: String, _ session: URLSession) async throws -> Data {
        let (data, response) = try await session.data(from: site.appendingPathComponent(path))
        guard (response as? HTTPURLResponse)?.statusCode == 200 else { throw UpdateError.badResponse }
        return data
    }

    private func validate(_ manifest: Manifest) throws {
        let safe = manifest.files.allSatisfy { file in
            !file.path.isEmpty && !file.path.hasPrefix("/") && !file.path.contains("\\") && file.size >= 0
                && file.path.split(separator: "/", omittingEmptySubsequences: false).allSatisfy { !["", ".", ".."].contains($0) }
        }
        guard manifest.schema == 1, safe, manifest.files.count <= Self.maximumFiles,
              Set(manifest.files.map(\.path)).count == manifest.files.count,
              manifest.files.allSatisfy({ $0.size <= Self.maximumBytes }),
              manifest.files.reduce(0, { $0 + $1.size }) <= Self.maximumBytes,
              manifest.files.contains(where: { $0.path == "index.html" }) else { throw UpdateError.invalidManifest }
    }

    private static func matches(_ data: Data, _ file: Manifest.File) -> Bool {
        data.count == file.size && SHA256.hash(data: data).map { String(format: "%02x", $0) }.joined() == file.sha256
    }

    private static func readManifest(in root: URL) -> Manifest? {
        (try? Data(contentsOf: root.appendingPathComponent(manifestName))).flatMap { try? JSONDecoder().decode(Manifest.self, from: $0) }
    }
}
