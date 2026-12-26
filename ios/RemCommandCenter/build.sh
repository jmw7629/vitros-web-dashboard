#!/bin/bash
# Builds the REM Command Center web app, embeds it in the iOS shell, and
# optionally installs it on a connected iPhone.
#
#   ios/RemCommandCenter/build.sh                      # build web + iOS app
#   ios/RemCommandCenter/build.sh --install <DEVICE>   # also install and launch
#
# Environment:
#   VITE_CONVEX_URL   public Convex deployment URL (default: VITROS production)
#   DEVELOPMENT_TEAM  Apple team ID for automatic signing (required for device builds)
set -euo pipefail

HERE="$(cd "$(dirname "$0")" && pwd)"
REPO="$(cd "$HERE/../.." && pwd)"
BUNDLE="$HERE/RemCommandCenter/Web.bundle"
DERIVED="${DERIVED_DATA:-/tmp/rem-command-center-dd}"
export VITE_CONVEX_URL="${VITE_CONVEX_URL:-https://youthful-cat-318.convex.cloud}"

echo "==> Building web app against $VITE_CONVEX_URL"
cd "$REPO"
if [ ! -d node_modules ]; then npm ci --no-audit --no-fund; fi
npm run build
node scripts/write-app-manifest.mjs dist

echo "==> Embedding web build"
find "$BUNDLE" -mindepth 1 ! -name .gitkeep -exec rm -rf {} +
cp -R "$REPO/dist/." "$BUNDLE/"
test -f "$BUNDLE/index.html"

echo "==> Building iOS app"
cd "$HERE"
xcodebuild -project RemCommandCenter.xcodeproj -scheme RemCommandCenter -configuration Debug \
  -destination 'generic/platform=iOS' -allowProvisioningUpdates \
  ${DEVELOPMENT_TEAM:+DEVELOPMENT_TEAM=$DEVELOPMENT_TEAM} \
  -derivedDataPath "$DERIVED" build | grep -E "error:|warning: unable|BUILD (SUCCEEDED|FAILED)" || true
APP="$DERIVED/Build/Products/Debug-iphoneos/RemCommandCenter.app"
test -d "$APP" || { echo "Build failed: $APP not found" >&2; exit 1; }
echo "Built $APP"

if [ "${1:-}" = "--install" ] && [ -n "${2:-}" ]; then
  echo "==> Installing on $2"
  xcrun devicectl device install app --device "$2" "$APP"
  xcrun devicectl device process launch --device "$2" --terminate-existing com.vitros.inventory.dashboard
fi
