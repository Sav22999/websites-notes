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
# Xcode can wait forever for a simulator which does not answer any more, and its own limit is only for the single test.
# In the background, because the shell hears that it has to stop only when it is not busy with a command in front
within() { # seconds given to the whole command, command
    local seconds="$1" status=0 start=$SECONDS; shift
    "$@" &
    COMMAND=$!
    while kill -0 "$COMMAND" 2> /dev/null; do
        if [ $((SECONDS - start)) -ge "$seconds" ]; then
            echo "error: stopped after $seconds seconds: $1 ${2:-}" >&2
            stop
            return 124
        fi
        sleep 1
    done
    wait "$COMMAND" || status=$?
    COMMAND=""
    return $status
}
stop() { # the command of within and what it started: first politely
    [ -n "${COMMAND:-}" ] || return 0
    local all; all="$COMMAND $(pgrep -P "$COMMAND" || true)"
    kill $all 2> /dev/null || true
    for _ in 1 2 3 4 5; do kill -0 "$COMMAND" 2> /dev/null || break; sleep 1; done
    kill -9 $all 2> /dev/null || true
    wait "$COMMAND" 2> /dev/null || true
    COMMAND=""
}
trap 'stop; exit 130' INT TERM

run() { # name of the results, seconds given to each test, seconds given to all of it, arguments of xcodebuild
    local name="$1" limit="$2" all="$3"; shift 3
    rm -rf "$RESULTS/$name.xcresult"
    echo "== $name"
    local status=0
    # Without the diagnostics: after a test which fails Xcode collects those of the whole system, for minutes
    within "$all" xcodebuild "$@" "${COMMON[@]}" -collect-test-diagnostics never \
        -test-timeouts-enabled YES -default-test-execution-time-allowance "$limit" -maximum-test-execution-time-allowance "$limit" \
        -resultBundlePath "$RESULTS/$name.xcresult" > "$RESULTS/$name.log" 2>&1 || status=$?
    grep -E "error:|\*\* TEST|Test Case.*(passed|failed|skipped)" "$RESULTS/$name.log" | sort -u || true
    return $status
}

within 600 xcrun simctl bootstatus "$DEVICE" -b > /dev/null
if [ "${3:-}" = store ]; then
    cd "$APP/ios/App"
    run store 120 720 test-without-building -retry-tests-on-failure -test-iterations 2 -test-repetition-relaunch-enabled YES -only-testing "Notefox Tests/SubscriptionTests"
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
run build 60 1800 build-for-testing
if [ -z "$(find "$DATA/Build/Products" -path "*Notefox.app/PlugIns/Notefox Extension.appex/manifest.json")" ]; then
    echo "error: the Safari extension is not in the app" >&2
    exit 1
fi
run native 60 900 test-without-building -only-testing "Notefox Tests/StorageTests"
status=0
run note 600 1200 test-without-building -only-testing "Notefox UI Tests" || status=$?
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
