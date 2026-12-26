# learnings.md

- 2026-12-15 · iOS: Xcode 16 `PBXFileSystemSynchronizedRootGroup` (objectVersion 77) lets a hand-written
  pbxproj pick up every file under the target folder; use `GENERATE_INFOPLIST_FILE=YES` with
  `INFOPLIST_KEY_*` build settings instead of a checked-in Info.plist to avoid duplicate-output errors.
- 2026-12-15 · iOS: Convex HTTP API (`POST /api/{query|mutation|action}` with `{path,args,format:"json"}`)
  works without the Swift SDK; Convex Auth credentials providers sign in via action `auth:signIn`
  with `{provider:"vitros-role", params:{...}}` and return `tokens.token` to send as a Bearer header.
- 2026-12-15 · iOS: `supabaseGateway:*` and `remReadActions:*` are the authenticated read surface; rows are
  snake_case Supabase shapes for inventory and camelCase validated objects for REM.
- 2026-12-15 · Cloud sessions cannot reach macmini.lan folders until the Mac's Claude app offers them to
  cloud sessions; Xcode builds/device installs must run on the Mac.

## 2026-12-15 — Android (Kotlin/Compose) build
- Android SDK is installable in the cloud container only once `dl.google.com` is allowed on the environment; it lives at `/opt/android-sdk` (platforms;android-35, build-tools;35.0.0). Gradle 8.14 + JDK 21 are preinstalled.
- Maven Central rate-limits bursty Gradle resolution (HTTP 429). Retry with `--max-workers=2` and ~45 s backoff; the cache keeps what already downloaded.
- `LazyListScope.items(list)` needs `import androidx.compose.foundation.lazy.items`; without it the `items(count: Int)` overload is picked and errors look like type mismatches on every row.
- `Modifier.composed` needs `import androidx.compose.ui.composed`. Material3 `TopAppBar` needs `@OptIn(ExperimentalMaterial3Api::class)`.
- `BuildConfig` is off by default in AGP 8: enable `buildFeatures { buildConfig = true }`.
- `LoadPhase.Failed` carries the message as a sealed-class field; there is no separate `error` on state.
- Xcode 26.3 compiled the iOS project with two real errors: `chart.map(Color.init(hex:))` cannot resolve a custom `Color` extension initializer as a function reference (use a closure), and a tuple-heavy `Dictionary(grouping:).map{...}.sorted.suffix` chain exceeds the type checker's budget (use a named struct and a loop).
- On the Mac via Remote Control, run one command per response: parallel Bash calls to the attached machine get no classifier verdict. `xcodebuild -destination id=<coredevice UUID>` is not accepted; build with `generic/platform=iOS` and install with `xcrun devicectl device install app --device <coredevice UUID> <path>.app`.
- Team ID for automatic signing is readable from Xcode prefs: `defaults read com.apple.dt.Xcode | grep teamID`.

## 2026-12-15 — Mobile sign-in against the VITROS Convex deployment
- The production Convex deployment is `https://youthful-cat-318.convex.cloud` (public `VITE_CONVEX_URL`; recorded in issue #52). It is not in the repo, in Vercel env vars (injected by `npx convex deploy` at build), or on the dead production web host (all production Vercel deploys fail in `scripts/sync-convex-runtime.mjs` before Convex deploy). Mobile clients now pre-fill it.
- `auth:signIn` with `{provider:"vitros-role", params:{role,secret|initials}}` via `POST /api/action` returns `{tokens:{token,refreshToken}}`; the token works as `Authorization: Bearer` for `auth:currentUser`. Verified from the Mac with curl.
- Convex production masks uncaught errors as `[Request ID: …] Server Error`, so clients must translate sign-in failures themselves; superuser attempts are limited to 6 per hour (`convex/roleSignInLimiter.ts`), and failed probes hold a slot for the hour.
- Mobile deployment URLs must be probed (`auth:currentUser` query) before saving; a stored non-`.convex.cloud` host is cleared on launch so the user lands back on setup.

## 2026-12-16 — REM Command Center iOS shell
- `ios/RemCommandCenter` embeds the production web build (`dist/`) in `Web.bundle` and serves it over the private `rem://app/` scheme from a WKWebView. A `.bundle` folder inside a synchronized Xcode group is copied whole, so asset paths survive; plain folders would be flattened.
- The web build cannot be produced in the cloud container: `xlsx` comes from `cdn.sheetjs.com`, which the proxy blocks.
- On the Mac, never `npm ci` on `/Volumes/PRFT`: the external drive takes ~2 minutes per package. Export the reviewed commit with `git archive <sha> | tar -x -C /tmp/remweb`, install and build there (9 s), then copy `dist/.` into `Web.bundle`.
- `devicectl` installs fail with "unable to locate a device" when the iPhone is locked or off the Mac's network; `xcrun devicectl list devices` shows it as `unavailable`.
- TestFlight: the existing App Store Connect app is bundle ID `com.vitros.inventory.dashboard`, version 1.0 (Apple ID 6835668417). Archive in Release with `DEVELOPMENT_TEAM=UBZAJM5QTJ`, then `xcodebuild -exportArchive` with an options plist of `method=app-store-connect`, `destination=upload`, `manageAppVersionAndBuildNumber=true`; "Error Downloading App Information" means the bundle ID has no App Store Connect record. Apple warns that from April 2027 uploads need the iOS 27 SDK (Xcode 27).

## 2026-12-21 — Free hosting and home-screen install
- Hosting is GitHub Pages (repo is public, free) at `rem.prfktagent.com`; Vercel is retired (plan limits, account blocked). Pages publishes from the `gh-pages` branch and the session's GitHub proxy refuses `/pages` settings endpoints, so `pages.yml` publishes by committing the build to `gh-pages` (never force-push). `prfktagent.com` DNS is on Cloudflare: CNAME `rem` → `jmw7629.github.io`, DNS only (grey cloud) until GitHub issues the certificate.
- GitHub Pages has no SPA rewrites or custom headers: copy `index.html` to `404.html` for deep links; security headers from `vercel.json` are not sent there.
- Vercel production builds fail in `scripts/sync-convex-runtime.mjs` (`convex env set` exit 1, likely a stale `CONVEX_DEPLOY_KEY`). Do not surface the CLI's stderr to diagnose it: `scripts/runtime-env-sync-behavior.mjs` requires output to stay discarded so secrets never reach build logs. Vercel previews sit behind Vercel Authentication except on custom domains.
- The service-worker ban in `scripts/pwa-shell-check.mjs` is replaced by an enforced cache policy: same-origin GET only, shell assets only, never Convex/Supabase. Change the check and the worker together.
- Web install icons come from the iOS REM Command Center artwork (`ios/RemCommandCenter/.../AppIcon-1024.png`); maskable variants are scaled to 82% to keep "COMMAND CENTER" inside Android's safe zone.
- The Supabase project reachable from the Supabase connector is "Brain Byte", not VITROS (`oykqiiydpwngasvzdthh`), so production data cannot be audited or written from cloud sessions through that connector.

## 2026-12-21 — Vercel retired, Convex Cloud replaceable
- Security: the old `gh-pages` bundles (May 2026) embedded an OpenAI `sk-proj-` key and the Supabase `service_role` JWT. Plain `sk-` greps false-positive on words like `task-`; use `(^|[^A-Za-z0-9_])sk-(proj-|svcacct-|admin-)?[A-Za-z0-9_-]{32,}` and decode JWT payloads for `"role":"service_role"`. `pages.yml` refuses to publish either.
- Gates that used `vercel.json` now read real deployment config: browser headers from `deploy/self-host/nginx-vitros.conf` (every `location` with its own `add_header` must repeat the full set; nginx does not inherit them), and `regression-gate.mjs` enforces the deployment secret boundary (static site reads no secrets; `convex-deploy.yml` only reads the three Convex deploy secrets and never runs `convex env set`).
- When parsing nginx text, match `location`/`server` as whole words: `geolocation=()` in Permissions-Policy otherwise opens a phantom block.
- The bridge verifier's exact-head deploy evidence is now the green `Completion Regression` workflow run (build + browser acceptance), replacing the Vercel preview status.
- Convex functions deploy from `.github/workflows/convex-deploy.yml`: self-hosted (`CONVEX_SELF_HOSTED_URL` + `CONVEX_SELF_HOSTED_ADMIN_KEY`) or Cloud (`CONVEX_DEPLOY_KEY`); skips cleanly when neither secret exists.
- `browser-safe-read-staging-smoke.mjs` needs the live VITROS Supabase host and fails in cloud sessions on any head; it is not a regression signal here.

## 2026-12-21 — QuidelOrtho hosting decision
- QuidelOrtho has both Microsoft SQL Server and Linux VMs. The app keeps PostgreSQL (self-hosted Supabase) and self-hosted Convex on a company Linux VM; SQL Server/Power BI read it through the read-only `reporting` schema (`deploy/self-host/sql-server-reporting.sql`). Never port the ledger to SQL Server.
- Reporting views are owned by the table owner, so they read through RLS; the `vitros_reporting` login is denied base tables and writes. Verified on a disposable local PostgreSQL 16 (run it under `/var/lib/postgresql`; the postgres user cannot traverse the scratchpad).
- GitHub-hosted runners cannot reach an internal company VM: deploy with the §11 routine or a self-hosted runner on the VM.
- Cross-session messages to the parent need the owner's trust confirmation (`confirm_repository_trust`); once given, the session is bound to trusted devices permanently.
- User preference (2026-12-21): every instruction must be fully explicit: where it runs (Mac / VM / SQL Server host), every `cd`/`mkdir`, every value set with `export` before use. Applies to all docs and chat directions, including data migration.
- Data migration: `pg_dump --no-owner` (keep privileges; `--no-privileges` would let Supabase's default grants reopen the least-privilege revokes). `pg_restore` reads a custom-format dump from stdin, so `docker compose exec -T db pg_restore ... < dump` works; verified that revokes and RLS survive.
- Self-hosted Convex: database name comes from INSTANCE_NAME (dashes to underscores), so INSTANCE_NAME=convex-self-hosted for database convex_self_hosted. It joins Supabase's Docker network `vitros-db_default` and uses host `db`.
- `npx convex env set NAME` reads the value from piped stdin; the handover's `setsecret` helper uses `read -rsp` so secrets never reach the screen or shell history.

## 2026-12-25 — Import screen and part models
- "REM workbook year could not be established" on `/rem/import` came from choosing the Integrated BOM there. The screen now recognizes a BOM (`isIntegratedBom`) and opens the stocking-plan and kit reviews via `IntegratedBomImport`; REM pages themselves must not import `useConvexData` (CI check).
- Year detection falls back to a renamed summary tab, then unanimous "2026 Q1" labels in summary tabs. Never the filename; conflicting evidence is rejected.
- Business rule: a part with no model recorded is a 5600 (`effectiveModels` in `src/lib/partMetadata.ts`). The BOM import writes it; displays, search and CSV apply it to blanks.

## 2026-12-25 — REM workspace (desktop-style board)
- Board rules (sorting, quiet units, CSV, filters) live in `src/lib/remBoard.ts`, not in components. "Quiet" means an active unit with no recorded change for `QUIET_DAYS`; it is not an SLA. Workbook imports also move `progress_updated_at`, and nothing increments `days_in_stage`, so true time-in-stage needs stage-change history from the backend.
- Interaction: mouse click selects, double-click edits, Space previews; touch taps preview; kiosk, Enter and assistive tech open directly. Dropping a card only drafts a move: an engineer must still be chosen and the update saved.
- Print through `usePrintDocument` (portal plus `html.rem-printing`); page-level `window.print()` relies on the `@media print` palette override.
- Visual rule from the owner: not boxy. Use hairlines and space; `WebCard` has no outline, `DashCard` is a flat figure. Do not nest filled panels.
- Playwright screenshots dismiss an open Radix context menu; reopen it before clicking an item.

## 2026-12-25 — iOS app updates its dashboard
- `pages.yml` writes `app-build.json` (build number, SHA-256 per file) into the published site; the app (`WebUpdater`) reads it from `raw.githubusercontent.com/.../gh-pages/`, because `rem.prfktagent.com` has no DNS record yet. Change `publishedSite` when hosting moves.
- A download is switched to only at launch or after 15 minutes away, and only with no dialog open and nothing typed. Two unconfirmed starts or an empty page reject the build and fall back to the one inside the app.
- When the dashboard starts needing a new native feature, raise `minimumShell` in `scripts/write-app-manifest.mjs` and `WebUpdater.shellVersion` together, and ship the app first.
- WKWebView ignores `window.print()` and blob downloads; both are bridged in `WebShell.swift`.

## 2026-12-26 — Daily login
- Everyone signs in once per calendar day per device (`src/lib/dailySignIn.ts`, enforced in `RoleProvider`). It is a browser rule, not a security boundary; a server-side session limit (`convexAuth({ session })`) would need a Convex deploy.
- A new day never interrupts an open dialog or typed text. The sign-in day is recorded only after a sign-in succeeds.
