#!/bin/bash
# The disk image of the Mac app, from the .app already built.
# The one of Tauri uses HFS+, which adds an attribute to the icon: "codesign --strict" then refuses the copy inside the image.
# With APPLE_SIGNING_IDENTITY the image is signed. With NOTARY_PROFILE too (a profile of "notarytool store-credentials", so no key is in the
# environment) the app and the image are notarised and stapled: the app opens without network also after it is copied out of the image.
# Usage: scripts/mac-dmg.sh [target], from apps/desktop
set -euo pipefail
target="${1:-universal-apple-darwin}"
bundle="${CARGO_TARGET_DIR:-src-tauri/target}/$target/release/bundle"
app="$bundle/macos/Notefox.app"
version="$(plutil -extract CFBundleShortVersionString raw "$app/Contents/Info.plist")"
image="$bundle/dmg/Notefox_${version}_${target%%-*}.dmg"
folder="$(mktemp -d)"

notarise() {
  [ -n "${NOTARY_PROFILE:-}" ] || return 0
  # notarytool ends without an error also when Apple refuses the file: the answer has to be read
  xcrun notarytool submit "$1" --keychain-profile "$NOTARY_PROFILE" --wait --timeout 30m | tee "$folder/answer.txt"
  grep -q "status: Accepted" "$folder/answer.txt"
  xcrun stapler staple -q "$2"
}

codesign --verify --deep --strict "$app"
if [ -n "${NOTARY_PROFILE:-}" ]; then ditto -c -k --keepParent "$app" "$folder/Notefox.zip"; fi
notarise "$folder/Notefox.zip" "$app"
# What the app downloads to update itself. Without the attributes of the files, which tar would save as other files
COPYFILE_DISABLE=1 tar -czf "$bundle/macos/Notefox_${version}_${target%%-*}.app.tar.gz" -C "$bundle/macos" Notefox.app

mkdir -p "$folder/image" "$bundle/dmg"
ditto "$app" "$folder/image/Notefox.app"
ln -s /Applications "$folder/image/Applications"
codesign --verify --strict "$folder/image/Notefox.app"
hdiutil create -quiet -ov -volname Notefox -srcfolder "$folder/image" -fs APFS -format ULFO "$image"
if [ -n "${APPLE_SIGNING_IDENTITY:-}" ]; then codesign --sign "$APPLE_SIGNING_IDENTITY" --timestamp "$image"; fi
notarise "$image" "$image"
echo "$image"
