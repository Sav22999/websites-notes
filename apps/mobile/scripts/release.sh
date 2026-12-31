#!/bin/bash
# Builds the packages for the stores, without any test setting.
#   release.sh android          -> notefox-<version>.aab (signed only when the key is configured, see android/app/build.gradle)
#   release.sh ios <team id>    -> Notefox.xcarchive and Notefox.ipa. It signs with the account of Xcode, which registers
#                                  the identifiers of the app and of its extensions in the Apple account.
#   release.sh ios              -> Notefox.xcarchive with a local signature: it only checks that everything compiles
# The Safari extension comes from scripts/update-safari-extension.sh, to run before.
set -euo pipefail
APP=$(cd "$(dirname "$0")/.." && pwd)
OUT="${NOTEFOX_RELEASE_DIR:-$HOME/Library/Caches/notefox-build/mobile-release}"
VERSION=$(node -p "require('$APP/package.json').version")
mkdir -p "$OUT"
cd "$APP"

if env | grep -q "^VITE_"; then echo "error: a VITE_ variable of the tests is set" >&2; exit 1; fi
npm run build
if grep -rqE "127\.0\.0\.1|localhost:|unsafe-eval" dist; then echo "error: the build has test addresses" >&2; exit 1; fi

case "${1:-}" in
android)
    npx cap sync android
    export NOTEFOX_ANDROID_BUILD="$OUT/gradle"
    (cd android && ./gradlew :app:bundleRelease --no-daemon --max-workers=4 --project-cache-dir "$OUT/gradle/.gradle")
    cp "$OUT/gradle/_app/outputs/bundle/release/app-release.aab" "$OUT/notefox-$VERSION.aab"
    ;;
ios)
    [ -f ios/App/SafariExtension/web/manifest.json ] || { echo "error: the Safari extension is missing" >&2; exit 1; }
    npx cap sync ios
    rm -rf "$OUT/Notefox.xcarchive"
    SIGN=(CODE_SIGN_STYLE=Manual CODE_SIGN_IDENTITY=- AD_HOC_CODE_SIGNING_ALLOWED=YES)
    if [ -n "${2:-}" ]; then SIGN=(DEVELOPMENT_TEAM="$2" -allowProvisioningUpdates); fi
    xcodebuild archive -project ios/App/App.xcodeproj -scheme App -configuration Release -destination "generic/platform=iOS" \
        -archivePath "$OUT/Notefox.xcarchive" -derivedDataPath "$OUT/xcode" "${SIGN[@]}"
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
