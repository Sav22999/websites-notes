#!/bin/bash
# The disk image of the Mac app, from the .app already built (and signed, notarised and stapled when the credentials are in the environment).
# The one of Tauri uses HFS+, which adds an attribute to the icon: "codesign --strict" then refuses the copy inside the image.
# Usage: scripts/mac-dmg.sh [target], from apps/desktop
set -euo pipefail
target="${1:-universal-apple-darwin}"
bundle="${CARGO_TARGET_DIR:-src-tauri/target}/$target/release/bundle"
app="$bundle/macos/Notefox.app"
version="$(plutil -extract CFBundleShortVersionString raw "$app/Contents/Info.plist")"
image="$bundle/dmg/Notefox_${version}_${target%%-*}.dmg"

folder="$(mktemp -d)"
ditto "$app" "$folder/Notefox.app"
ln -s /Applications "$folder/Applications"
codesign --verify --strict "$folder/Notefox.app"
mkdir -p "$bundle/dmg"
hdiutil create -quiet -ov -volname Notefox -srcfolder "$folder" -fs APFS -format ULFO "$image"
if [ -n "${APPLE_SIGNING_IDENTITY:-}" ]; then codesign --sign "$APPLE_SIGNING_IDENTITY" --timestamp "$image"; fi
echo "$image"
