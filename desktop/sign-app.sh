#!/usr/bin/env bash
# Signerar (och notariserar om en nyckelringsprofil finns) den byggda macOS-appen.
#
#   cd desktop && ./sign-app.sh            # signera + verifiera (+ notarisera om möjligt)
#   cd desktop && ./sign-app.sh --bara-dmg # bygg om bara skivavbilden av en redan signerad app
#
# Förutsättningar:
#   - Developer ID Application-certifikat i nyckelringen (Pärs, team WL6ZD4WW5B)
#   - för notarisering: en gång  xcrun notarytool store-credentials critero-notary \
#         --apple-id <Apple-ID> --team-id WL6ZD4WW5B   (frågar efter app-specifikt lösenord)
#
# Ordning: nästlade Mach-O-filer (Node) → node.app → hela appen →
# verifiering → notarisering av appen → stapling → .dmg → notarisering av dmg.
set -euo pipefail
cd "$(dirname "$0")"

# Två likadana Developer ID-certifikat ligger i nyckelringen; hashen pekar ut ett av dem (giltigt till 2027-02-01).
IDENTITY="${APPLE_SIGNING_IDENTITY:-5F58695D630552C980E2CFF2D70463BD219F3B47}"
PROFILE="${NOTARY_PROFILE:-critero-notary}"
APP="target/universal-apple-darwin/release/bundle/macos/Låtlistan Light.app"
OUT="${DMG_OUT:-$HOME/Desktop/Latlistan-Light-$(date +%F).dmg}"

[ -d "$APP" ] || { echo "Hittar inte $APP. Kör ./bygg-app.sh först." >&2; exit 1; }

# Skivavbilden som man är van vid: appen till vänster, en genväg till Program till höger,
# så att installationen är att dra den ena till den andra.
bygg_dmg() {
  local stage rw vol
  stage="$(mktemp -d)"
  rw="$(mktemp -u).dmg"
  ditto "$APP" "$stage/Låtlistan Light.app"
  ln -s /Applications "$stage/Program"
  rm -f "$OUT"
  hdiutil create -volname "Låtlistan Light" -srcfolder "$stage" -ov -format UDRW "$rw" >/dev/null
  vol="$(hdiutil attach -readwrite -noverify -noautoopen "$rw" | awk -F'\t' '/\/Volumes\//{print $NF}')"
  # Fönstrets utseende sätts via Finder. Nekas det behörigheten blir fönstret standardvy, med samma två ikoner.
  osascript <<OSA >/dev/null 2>&1 || echo "  (Finder-layouten hoppades över, skivavbilden fungerar ändå)"
tell application "Finder"
  tell disk "$(basename "$vol")"
    open
    set current view of container window to icon view
    set toolbar visible of container window to false
    set statusbar visible of container window to false
    set the bounds of container window to {200, 120, 740, 460}
    set opts to the icon view options of container window
    set arrangement of opts to not arranged
    set icon size of opts to 110
    set position of item "Låtlistan Light.app" of container window to {140, 160}
    set position of item "Program" of container window to {400, 160}
    update without registering applications
    delay 1
    close
  end tell
end tell
OSA
  sync
  hdiutil detach "$vol" -quiet || hdiutil detach "$vol" -force -quiet
  hdiutil convert "$rw" -format UDZO -imagekey zlib-level=9 -o "$OUT" >/dev/null
  rm -rf "$stage" "$rw"
  codesign --force --timestamp --sign "$IDENTITY" "$OUT"
}

if [ "${1:-}" = "--bara-dmg" ]; then
  echo "== Bygger om skivavbilden =="
  bygg_dmg
  if xcrun notarytool history --keychain-profile "$PROFILE" >/dev/null 2>&1; then
    xcrun notarytool submit "$OUT" --keychain-profile "$PROFILE" --wait
    xcrun stapler staple "$OUT"
  fi
  echo "Klart: $OUT"
  exit 0
fi

echo "== Signerar nästlade binärer =="
# Alla Mach-O-filer under Resources (Node-binären och eventuella native moduler).
find "$APP/Contents/Resources" -type f \( -name "*.node" -o -name "*.dylib" -o -name "*.so" -o -path "*/MacOS/node" -o -path "*/binaries/node*" \) -print0 \
  | while IFS= read -r -d '' f; do
      if file "$f" | grep -q "Mach-O"; then
        codesign --force --options runtime --timestamp --entitlements entitlements/node-sidecar.plist --sign "$IDENTITY" "$f"
        echo "  signerad: ${f#$APP/}"
      fi
    done

if [ -d "$APP/Contents/Resources/node.app" ]; then
  codesign --force --options runtime --timestamp --entitlements entitlements/node-sidecar.plist --sign "$IDENTITY" "$APP/Contents/Resources/node.app"
  echo "  signerad: node.app"
fi

echo "== Signerar appen =="
codesign --force --options runtime --timestamp --entitlements entitlements/app.plist --sign "$IDENTITY" "$APP"

echo "== Verifierar =="
codesign --verify --deep --strict --verbose=2 "$APP"
codesign -dv "$APP" 2>&1 | grep -E "Authority=Developer ID|TeamIdentifier" | head -2

if xcrun notarytool history --keychain-profile "$PROFILE" >/dev/null 2>&1; then
  echo "== Notariserar appen (profil $PROFILE) =="
  ZIP="target/universal-apple-darwin/release/bundle/macos/Latlistan-notarize.zip"
  rm -f "$ZIP"
  ditto -c -k --keepParent "$APP" "$ZIP"
  xcrun notarytool submit "$ZIP" --keychain-profile "$PROFILE" --wait
  xcrun stapler staple "$APP"
  rm -f "$ZIP"
  echo "== Bygger och notariserar .dmg =="
  bygg_dmg
  xcrun notarytool submit "$OUT" --keychain-profile "$PROFILE" --wait
  xcrun stapler staple "$OUT"
  echo "Klart: $OUT (signerad och notariserad)"
else
  echo "== Ingen notariseringsprofil ($PROFILE) i nyckelringen: appen är signerad men inte notariserad =="
  echo "   Skapa profilen en gång:  xcrun notarytool store-credentials $PROFILE --apple-id <Apple-ID> --team-id WL6ZD4WW5B"
  bygg_dmg
  echo "Klart: $OUT (signerad, ej notariserad)"
fi
spctl --assess --type exec -vv "$APP" 2>&1 | tail -2 || true
