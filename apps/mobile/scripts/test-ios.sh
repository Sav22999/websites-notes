#!/bin/bash
# The native tests of the iPhone and iPad app, then the app itself: first start, a note, the note still there after closing the app.
#   test-ios.sh <id of a simulator> <folder of the results>          the notes
#   test-ios.sh <id of a simulator> <folder of the results> store    after it: subscription, its end, refund and "Restore purchases",
#       with the real code and the local store of the simulator. That store often does not answer, whatever the app does
# Before: scripts/update-safari-extension.sh. The app in the simulator is removed with its notes.
# The app of the test starts the trial by itself (VITE_TEST_STORE=1), so it must not be given to anyone: build it again before.
# NOTEFOX_XCODE_DATA: folder of what Xcode builds
set -euo pipefail
DEVICE="$1"
RESULTS="$2"
mkdir -p "$RESULTS"
RESULTS=$(cd "$RESULTS" && pwd)
APP=$(cd "$(dirname "$0")/.." && pwd)
DATA="${NOTEFOX_XCODE_DATA:-$HOME/Library/Caches/notefox-build/mobile-ios}"
COMMON=(-project App.xcodeproj -scheme App -destination "platform=iOS Simulator,id=$DEVICE" -derivedDataPath "$DATA" CODE_SIGNING_ALLOWED=YES CODE_SIGN_IDENTITY=-)
run() { # name of the results, seconds given to each test, arguments of xcodebuild
    local name="$1" limit="$2"; shift 2
    rm -rf "$RESULTS/$name.xcresult"
    echo "== $name"
    local status=0
    xcodebuild "$@" "${COMMON[@]}" -test-timeouts-enabled YES -default-test-execution-time-allowance "$limit" -maximum-test-execution-time-allowance "$limit" \
        -resultBundlePath "$RESULTS/$name.xcresult" > "$RESULTS/$name.log" 2>&1 || status=$?
    grep -E "error:|\*\* TEST|Test Case.*(passed|failed|skipped)" "$RESULTS/$name.log" | sort -u || true
    return $status
}

xcrun simctl bootstatus "$DEVICE" -b > /dev/null
if [ "${3:-}" = store ]; then
    cd "$APP/ios/App"
    run store 120 test-without-building -retry-tests-on-failure -test-iterations 2 -test-repetition-relaunch-enabled YES -only-testing "Notefox Tests/SubscriptionTests"
    exit
fi

cd "$APP"
# The test never talks to the real server: nothing answers at this address
export VITE_API_URL="${VITE_API_URL:-http://localhost:9/api/v2}"
VITE_TEST_STORE=1 npm run build > "$RESULTS/web.log"
npx cap sync ios >> "$RESULTS/web.log"
cd ios/App
xcrun simctl uninstall "$DEVICE" eu.notefox.app || true
# A new simulator explains how to write by sliding a finger, over the keys which the test needs
xcrun simctl spawn "$DEVICE" defaults write com.apple.keyboard.preferences DidShowContinuousPathIntroduction -bool true
run build 60 build-for-testing
if [ -z "$(find "$DATA/Build/Products" -path "*Notefox.app/PlugIns/Notefox Extension.appex/manifest.json")" ]; then
    echo "error: the Safari extension is not in the app" >&2
    exit 1
fi
run native 60 test-without-building -only-testing "Notefox Tests/StorageTests"
status=0
run note 600 test-without-building -only-testing "Notefox UI Tests" || status=$?
rm -rf "$RESULTS/pictures"
xcrun xcresulttool export attachments --path "$RESULTS/note.xcresult" --output-path "$RESULTS/pictures" > /dev/null || true
# The names of the pictures are in the manifest
python3 - "$RESULTS/pictures" <<'PY' || true
import json, os, sys
folder = sys.argv[1]
for test in json.load(open(folder + "/manifest.json")):
    for item in test["attachments"]:
        name = item.get("suggestedHumanReadableName", "")
        old = os.path.join(folder, item["exportedFileName"])
        if name.endswith(".png") and os.path.exists(old): os.rename(old, os.path.join(folder, name.split("_")[0] + ".png"))
PY
ls "$RESULTS/pictures" || true
exit $status
