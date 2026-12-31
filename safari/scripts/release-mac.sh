#!/bin/bash
# The archive of the Mac app for the App Store. It never uploads anything.
#   release-mac.sh             -> Notefox.xcarchive signed only on this Mac: it checks that everything compiles, and
#                                 keeps the permissions of the app, which an archive without any signature loses
#   release-mac.sh <team id>   -> Notefox.xcarchive and Notefox-<version>.pkg for the App Store. It signs with the account
#                                 of Xcode, which registers the identifiers of the app and of its extension
set -euo pipefail
SAFARI=$(cd "$(dirname "$0")/.." && pwd)
OUT="${NOTEFOX_RELEASE_DIR:-$HOME/Library/Caches/notefox-build/safari-release}"
TEAM="${1:-}"
mkdir -p "$OUT"
rm -rf "$OUT/Notefox.xcarchive"

SIGN=(CODE_SIGN_IDENTITY=- CODE_SIGN_STYLE=Manual DEVELOPMENT_TEAM= PROVISIONING_PROFILE_SPECIFIER=)
if [ -n "$TEAM" ]; then SIGN=(DEVELOPMENT_TEAM="$TEAM" -allowProvisioningUpdates); fi
xcodebuild archive -project "$SAFARI/Notefox.xcodeproj" -scheme "Notefox (macOS)" -configuration Release -destination "generic/platform=macOS" \
    -archivePath "$OUT/Notefox.xcarchive" -derivedDataPath "$OUT/xcode" "${SIGN[@]}"

if grep -rqE "127\.0\.0\.1|localhost:" "$OUT/Notefox.xcarchive/Products"; then echo "error: the archive has test addresses" >&2; exit 1; fi

if [ -n "$TEAM" ]; then
    cat > "$OUT/export.plist" <<PLIST
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0"><dict>
<key>method</key><string>app-store-connect</string><key>destination</key><string>export</string>
<key>teamID</key><string>$TEAM</string><key>signingStyle</key><string>automatic</string>
</dict></plist>
PLIST
    VERSION=$(/usr/libexec/PlistBuddy -c "Print :ApplicationProperties:CFBundleShortVersionString" "$OUT/Notefox.xcarchive/Info.plist")
    xcodebuild -exportArchive -archivePath "$OUT/Notefox.xcarchive" -exportPath "$OUT/pkg" -exportOptionsPlist "$OUT/export.plist" -allowProvisioningUpdates
    cp "$OUT"/pkg/*.pkg "$OUT/Notefox-$VERSION.pkg"
    shasum -a 256 "$OUT/Notefox-$VERSION.pkg"
fi
