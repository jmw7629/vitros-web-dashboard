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
