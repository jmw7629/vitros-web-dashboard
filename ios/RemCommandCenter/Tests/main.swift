// Exercises WebUpdater on a Mac without Xcode:
//   swiftc ios/RemCommandCenter/RemCommandCenter/WebUpdater.swift ios/RemCommandCenter/Tests/main.swift -o /tmp/web-updater-test && /tmp/web-updater-test
// A folder stands in for the published site, served by python3 on localhost.
import CryptoKit
import Foundation

let files = FileManager.default
let work = files.temporaryDirectory.appendingPathComponent("web-updater-\(UUID().uuidString)")
let site = work.appendingPathComponent("site"), bundle = work.appendingPathComponent("bundle"), storage = work.appendingPathComponent("storage")
let suite = "web-updater-test-\(UUID().uuidString)"
let defaults = UserDefaults(suiteName: suite)!
let port = Int.random(in: 20000...50000)

func write(_ root: URL, build: Int, body: String, shell: Int = 1, tamper: Bool = false, path: String = "assets/app.js") throws {
    try? files.removeItem(at: root)
    let contents = ["index.html": "<html>\(body)</html>", path: "shared"]
    var list: [WebUpdater.Manifest.File] = []
    for (name, text) in contents {
        let data = Data(text.utf8)
        if !name.contains("..") {
            let url = root.appendingPathComponent(name)
            try files.createDirectory(at: url.deletingLastPathComponent(), withIntermediateDirectories: true)
            try (tamper && name == "index.html" ? Data("tampered".utf8) : data).write(to: url)
        }
        list.append(.init(path: name, size: data.count, sha256: SHA256.hash(data: data).map { String(format: "%02x", $0) }.joined()))
    }
    let manifest = WebUpdater.Manifest(schema: 1, build: build, minimumShell: shell, files: list)
    try JSONEncoder().encode(manifest).write(to: root.appendingPathComponent(WebUpdater.manifestName))
}
func expect(_ condition: Bool, _ what: String) { print(condition ? "PASS" : "FAIL", what); if !condition { server.terminate(); exit(1) } }
func text(_ release: WebUpdater.Release) -> String { (try? String(contentsOf: release.root.appendingPathComponent("index.html"), encoding: .utf8)) ?? "" }
func fails(_ work: () async throws -> Bool) async -> Bool { do { _ = try await work(); return false } catch { return true } }

try write(bundle, build: 100, body: "bundled")
try write(site, build: 100, body: "bundled")
let server = Process()
server.executableURL = URL(fileURLWithPath: "/usr/bin/env")
server.arguments = ["python3", "-m", "http.server", String(port), "--bind", "127.0.0.1", "--directory", work.path]
server.standardOutput = FileHandle.nullDevice
server.standardError = FileHandle.nullDevice
try server.run()
defer { server.terminate(); try? files.removeItem(at: work); defaults.removePersistentDomain(forName: suite) }
let base = URL(string: "http://127.0.0.1:\(port)/site/")!
func app() -> WebUpdater { WebUpdater(bundledRoot: bundle, storage: storage, site: base, defaults: defaults) }
for _ in 0..<50 { if (try? await URLSession.shared.data(from: base)) != nil { break }; try await Task.sleep(nanoseconds: 100_000_000) }

var one = app()
var shown = await one.beginStart()
expect(text(shown).contains("bundled"), "starts with the build inside the app")
expect(try await one.check(showing: shown) == false, "same build is not downloaded")
try write(site, build: 200, body: "two hundred")
expect(try await one.check(showing: shown), "newer build is downloaded")
one = app(); shown = await one.beginStart()
expect(shown.build == 200 && text(shown).contains("two hundred"), "newer build is shown at the next start")
await one.confirmStarted(shown)

try write(site, build: 300, body: "three", tamper: true)
expect(await fails { try await one.check(showing: shown) }, "file that does not match its hash is refused")
try write(site, build: 300, body: "three", path: "../escape.js")
expect(await fails { try await one.check(showing: shown) }, "path outside the build is refused")
expect(await app().beginStart().build == 200, "a refused build leaves the current one in place")
try write(site, build: 300, body: "three", shell: 99)
expect(try await one.check(showing: shown) == false, "build that needs a newer app is skipped")

try write(site, build: 400, body: "broken")
expect(try await one.check(showing: shown), "build 400 is downloaded")
_ = await app().beginStart(); _ = await app().beginStart()
one = app(); shown = await one.beginStart()
expect(shown.build == 100, "build that never starts falls back to the one inside the app")
expect(try await one.check(showing: shown) == false, "rejected build is not downloaded again")
try write(site, build: 500, body: "fixed")
expect(try await one.check(showing: shown), "a later build is accepted after a rejection")
try write(bundle, build: 600, body: "newer app")
expect(await app().beginStart().build == 600, "a newer app wins over an older download")
server.terminate()
let offline = app(); let last = await offline.beginStart()
try await Task.sleep(nanoseconds: 300_000_000)
expect(await fails { try await offline.check(showing: last) } && !text(last).isEmpty, "offline keeps the current build")
