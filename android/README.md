# VITROS for Android

Native Kotlin + Jetpack Compose client for the VITROS inventory and REM dashboard. It talks to the same Convex deployment as the web app and keeps every product invariant: the ledger is the audit authority, the app never posts to SAP, writes carry a correlation id, and authorization is enforced server-side.

## Requirements

- Android Studio Ladybug (2024.2) or newer, or Gradle 8.9+ with JDK 17+
- Android SDK 35, build-tools 35.0.0
- A device or emulator on Android 8.0 (API 26) or newer with a camera for scanning

## Build

```bash
cd android
echo "sdk.dir=$ANDROID_HOME" > local.properties   # or open the folder in Android Studio
gradle :app:assembleDebug
adb install -r app/build/outputs/apk/debug/app-debug.apk
```

In Android Studio: **File → Open** the `android` folder, let Gradle sync, then **Run** on a connected phone with USB debugging enabled.

The debug build is signed with the default debug keystore. For a release build add a `signingConfigs.release` block to `app/build.gradle.kts` pointing at your keystore; never commit keystores or passwords.

## First run

1. Enter the Convex deployment URL (`https://<name>.convex.cloud`). It is stored in app preferences, not in source.
2. Sign in as **Engineer** (initials) or **Superuser** (secret). Tokens are stored in `EncryptedSharedPreferences`.
3. Allow camera access when you first open the scanner.

## Architecture

```
core/network    ConvexClient (HTTP query/mutation/action), JSON helpers
core/auth       AuthSession: role, tokens, deployment URL, StateFlow<AuthState>
domain          Models, Mapping (Supabase snake_case → domain), InventoryRules, Routes registry
design          Theme palettes (dark/light/midnight/ocean), BrandGradient, Fonts, components, Canvas charts
store           InventoryStore / RemStore: load, scan, SAP staging actions
features        auth, shell (tabs + NavHost), dashboard, inventory, scan (CameraX + ML Kit), rem, settings
```

- Business rules live in `domain/InventoryRules.kt`, never in composables.
- `domain/Routes.kt` is the single route and permission registry; menu, tabs and role gating all derive from it.
- Reads use the same Convex actions as the web (`supabaseGateway:*`, `cycleCountActions:loadSummary`, `remReadActions:*`). The only inventory write is `inventoryActions:scanStockTransition`; SAP staging uses `markSapBatchReady` / `markSapBatchExported`.
- The scanner uses CameraX with ML Kit barcode scanning on-device. No image leaves the phone.

## Known limits

- Packing-list OCR review stays in the web dashboard (server-side OpenAI action with a review UI).
- Configuration editing (labels, themes, modules) reads server defaults; the admin editor remains web-only.
