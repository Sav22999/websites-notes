#!/bin/bash
# Builds the packages for the stores, without any test setting.
#   release.sh android          -> notefox-<version>.aab (signed only when the key is configured, see android/app/build.gradle)
#   release.sh ios <team id>    -> Notefox.xcarchive and Notefox.ipa. It signs with the account of Xcode, which registers
#                                  the identifiers of the app and of its extensions in the Apple account.
#   release.sh ios              -> Notefox.xcarchive without a signature: it only checks that everything compiles
# The Safari extension comes from scripts/update-safari-extension.sh, to run before.
set -euo pipefail
APP=$(cd "$(dirname "$0")/.." && pwd)
OUT="${NOTEFOX_RELEASE_DIR:-$HOME/Library/Caches/notefox-build/mobile-release}"
VERSION=$(node -p "require('$APP/package.json').version")
mkdir -p "$OUT"
cd "$APP"

# iCloud adds copies like "index 2.html" to a folder which is written again: they must not get into the packages
COPY="* [0-9].*"
remove_copies() { find "$@" -name "$COPY" -delete; }
check_copies() { if [ -n "$1" ]; then echo "error: the package has copies made by iCloud: $1" >&2; exit 1; fi; }

if env | grep -q "^VITE_"; then echo "error: a VITE_ variable of the tests is set" >&2; exit 1; fi
npm run build
remove_copies dist
if grep -rqE "127\.0\.0\.1|localhost:|unsafe-eval|notefox\.test-store" dist; then echo "error: the build has something of the tests" >&2; exit 1; fi

case "${1:-}" in
android)
    npx cap sync android
    remove_copies android/app/src
    export NOTEFOX_ANDROID_BUILD="$OUT/gradle"
    (cd android && ./gradlew :app:bundleRelease --no-daemon --max-workers=4 --project-cache-dir "$OUT/gradle/.gradle")
    cp "$OUT/gradle/_app/outputs/bundle/release/app-release.aab" "$OUT/notefox-$VERSION.aab"
    check_copies "$(unzip -Z1 "$OUT/notefox-$VERSION.aab" | grep -E " [0-9]\.[^/]*$" || true)"
    ;;
ios)
    [ -f ios/App/SafariExtension/web/manifest.json ] || { echo "error: the Safari extension is missing" >&2; exit 1; }
    npx cap sync ios
    remove_copies ios/App/SafariExtension/web ios/App/App/public
    rm -rf "$OUT/Notefox.xcarchive"
    SIGN=(CODE_SIGNING_ALLOWED=NO)
    if [ -n "${2:-}" ]; then SIGN=(DEVELOPMENT_TEAM="$2" -allowProvisioningUpdates); fi
    xcodebuild archive -project ios/App/App.xcodeproj -scheme App -configuration Release -destination "generic/platform=iOS" \
        -archivePath "$OUT/Notefox.xcarchive" -derivedDataPath "$OUT/xcode" "${SIGN[@]}"
    check_copies "$(find "$OUT/Notefox.xcarchive" -name "$COPY")"
    if [ -n "${2:-}" ]; then
        cat > "$OUT/export.plist" <<PLIST
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0"><dict>
<key>method</key><string>app-store-connect</string><key>destination</key><string>export</string>
<key>teamID</key><string>$2</string><key>signingStyle</key><string>automatic</string>
</dict></plist>
PLIST
        xcodebuild -exportArchive -archivePath "$OUT/Notefox.xcarchive" -exportPath "$OUT/ipa" -exportOptionsPlist "$OUT/export.plist" -allowProvisioningUpdates
        cp "$OUT"/ipa/*.ipa "$OUT/Notefox-$VERSION.ipa"
    fi
    ;;
*) echo "usage: release.sh android | ios [team id]" >&2; exit 1 ;;
esac
ls -la "$OUT"
