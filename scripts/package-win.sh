#!/usr/bin/env bash
# Assembles the Windows build: dist/CaptainsHorizon-win64.zip containing CaptainsHorizon.exe.
# Usage: scripts/package-win.sh <version>
set -euo pipefail
VERSION="${1:?version}"
ELECTRON=33.2.1
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
WORK="$ROOT/dist/work"; OUT="$WORK/CaptainsHorizon"
rm -rf "$WORK"; mkdir -p "$OUT"
EZIP="$ROOT/dist/electron-v$ELECTRON-win32-x64.zip"
[ -f "$EZIP" ] || curl -fsSL -o "$EZIP" "https://github.com/electron/electron/releases/download/v$ELECTRON/electron-v$ELECTRON-win32-x64.zip"
unzip -q "$EZIP" -d "$OUT"
rm -f "$OUT/resources/default_app.asar"
mv "$OUT/electron.exe" "$OUT/CaptainsHorizon.exe"
mkdir -p "$OUT/resources/app/game"
cp "$ROOT/electron/main.js" "$ROOT/electron/preload.js" "$OUT/resources/app/"
sed "s/\"version\": *\"[^\"]*\"/\"version\": \"$VERSION\"/" "$ROOT/electron/package.json" > "$OUT/resources/app/package.json"
cp "$ROOT/app/index.html" "$ROOT/app/style.css" "$ROOT/app/game.bundle.js" "$ROOT/app/version.json" "$OUT/resources/app/game/"
cp "$ROOT/README.txt" "$OUT/README.txt"
rm -f "$ROOT/dist/CaptainsHorizon-win64.zip"
(cd "$WORK" && zip -qr9 "$ROOT/dist/CaptainsHorizon-win64.zip" CaptainsHorizon)
echo "dist/CaptainsHorizon-win64.zip ready"
