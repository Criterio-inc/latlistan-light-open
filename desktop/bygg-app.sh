#!/usr/bin/env bash
# Bygger Mac-appen Låtlistan Light.
#
#   cd desktop && ./bygg-app.sh      # bygger target/universal-apple-darwin/release/bundle/macos/Låtlistan Light.app (Intel + Apple Silicon)
#   ./sign-app.sh                    # signerar, notariserar och gör skivavbilden
#
# Steg: spelet byggs (npm run build) → servern och dess körberoenden samlas i resurser/latlistan →
# universell Node i node.app → ikoner ur assets/ikon/latlistan-1024.png → tauri build.
set -euo pipefail
cd "$(dirname "$0")"
DESKTOP="$(pwd)"
REPO="$(cd .. && pwd)"

echo "== Bygger spelet =="
(cd "$REPO" && npm run build >/dev/null)

echo "== Samlar servern =="
R="$DESKTOP/resurser/latlistan"
rm -rf "$DESKTOP/resurser"
mkdir -p "$R"
cp -R "$REPO/dist" "$R/dist"
cp "$REPO/package.json" "$REPO/package-lock.json" "$R/"
# Bara körberoendena (express, socket.io, zod); klientpaketen ligger redan i dist/public
(cd "$R" && npm ci --omit=dev --ignore-scripts --no-audit --no-fund >/dev/null)
echo "  $(du -sh "$R" | cut -f1) i resurser/latlistan"

echo "== Node =="
mkdir -p "$DESKTOP/node.app/Contents/MacOS"
# Appen byggs för både Intel och Apple Silicon, så Node måste vara universell (båda delarna).
cp "$(command -v node)" "$DESKTOP/node.app/Contents/MacOS/node"
ARCHS="$(lipo -archs "$DESKTOP/node.app/Contents/MacOS/node")"
case "$ARCHS" in *x86_64*arm64*|*arm64*x86_64*) ;; *) echo "Node är inte universell ($ARCHS). Installera Node från nodejs.org (macOS-installeraren är universell)." >&2; exit 1;; esac
echo "  arkitekturer: $ARCHS"
chmod +x "$DESKTOP/node.app/Contents/MacOS/node"
echo "  $("$DESKTOP/node.app/Contents/MacOS/node" --version)"

echo "== Ikoner =="
T="$(mktemp -d)"
# Apples form (rundad platta med luft runt) ur den fyrkantiga källbilden
node "$HOME/.claude/skills/ikonfamiljen/scripts/gor-ikoner.mjs" --in "$REPO/assets/ikon/latlistan-1024.png" --mal macos --ut "$T" --namn latlistan >/dev/null 2>&1 || true
SRC="$T/icon-macos-1024.png"; [ -f "$SRC" ] || SRC="$REPO/assets/ikon/latlistan-1024.png"
TAURI="$REPO/node_modules/.bin/tauri"
rm -rf icons && "$TAURI" icon "$SRC" -o icons >/dev/null
rm -rf "$T"

echo "== Bygger appen =="
APP="$DESKTOP/target/universal-apple-darwin/release/bundle/macos/Låtlistan Light.app"
# En gammal app på samma plats får inte se ut som ett lyckat bygge
rm -rf "$APP"
"$TAURI" build --target universal-apple-darwin
echo "Klart: $APP"
