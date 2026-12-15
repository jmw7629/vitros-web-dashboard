# VITROS for iOS (SwiftUI)

Native iPhone/iPad client for the VITROS inventory + REM Command Center. It talks to the
same Convex backend as the web dashboard through the Convex HTTP API, so every write goes
through the existing server-authoritative actions (`inventoryActions:scanStockTransition`,
`inventoryActions:markSapBatch*`) and inherits the ledger, audit and SAP-staging invariants.

## Requirements

- Xcode 16 or newer (the project uses file-system-synchronized groups).
- iOS 17.0+ device. Barcode scanning uses VisionKit `DataScannerViewController` (A12 or later).
- No third-party packages. Nothing to resolve.

## Install on your iPhone

```bash
open ios/VitrosDashboard/VitrosDashboard.xcodeproj
```

1. Select the `VitrosDashboard` target → Signing & Capabilities → pick your Team. Xcode
   manages the provisioning profile automatically. Change the bundle identifier if
   `com.vitros.dashboard` is taken in your team.
2. Plug in the iPhone (or enable wireless debugging), choose it as the run destination, press ⌘R.
3. First launch on a free Apple ID: Settings → General → VPN & Device Management → trust the developer certificate.

Command-line equivalent once a team is selected in Xcode:

```bash
xcodebuild -project ios/VitrosDashboard/VitrosDashboard.xcodeproj -scheme VitrosDashboard \
  -destination 'generic/platform=iOS' -allowProvisioningUpdates build
xcrun devicectl device install app --device <UDID> \
  ~/Library/Developer/Xcode/DerivedData/VitrosDashboard-*/Build/Products/Debug-iphoneos/VitrosDashboard.app
```

## First run

The app asks for the Convex deployment URL. Use the web dashboard's public `VITE_CONVEX_URL`
(for example `https://<project>.convex.cloud`). It is stored in UserDefaults; it is not a secret.
Sign in exactly as on the web: engineers with initials, superusers with the password. The
server resolves identity and issues the role. Session tokens live in the Keychain.

## Architecture

```
VitrosDashboard/
  App/            entry point, composition root
  Core/           Convex HTTP client, JSON tree, Keychain, auth session
  Domain/         models + row mappers, canonical rules (status, KPIs, ABC, aging), route registry
  Design/         theme palettes (Dark/Light/Midnight/Ocean), gradient tokens, components
  Store/          InventoryStore, RemStore (observable, server-backed)
  Features/       one folder per module: Auth, Shell, Dashboard, Inventory, Scan, Rem, Settings
```

- `Domain/Rules/InventoryRules.swift` is the only place status and KPI formulas live.
- `Domain/Navigation/RouteRegistry.swift` is the single route/label/icon/permission registry,
  mirroring `convex/configDefaults.ts` and `src/lib/dashboardRoutes.ts`. Role gating here is
  presentation-only; the server enforces RBAC.
- The app never posts to SAP. SAP Staging only marks records Ready/Exported via server actions.
- Admin-editable configuration (labels, modules, nav) is read-side only in this release; the
  registry defaults match the shipped web defaults.
