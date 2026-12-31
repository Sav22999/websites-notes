#!/bin/bash
# Starts an Android emulator without a window and tries the app on it: android.sh <app.apk> <folder of the pictures>
# For the Linux machines of GitHub. With an emulator already on: node tools/ci/android.mjs <app.apk> <folder of the pictures>
set -euo pipefail
APK=$1
PICTURES=$2
TOOLS="$ANDROID_HOME/cmdline-tools/latest/bin"
export PATH="$ANDROID_HOME/platform-tools:$ANDROID_HOME/emulator:$PATH"
# Without it avdmanager writes the phone in one folder and the emulator looks for it in another
export ANDROID_AVD_HOME="$HOME/.android/avd"
mkdir -p "$ANDROID_AVD_HOME"

# The machine has a processor which can run it, but not the permission to use it
echo 'KERNEL=="kvm", GROUP="kvm", MODE="0666", OPTIONS+="static_node=kvm"' | sudo tee /etc/udev/rules.d/99-kvm.rules > /dev/null
sudo udevadm control --reload-rules
sudo udevadm trigger --name-match=kvm
(yes || true) | "$TOOLS/sdkmanager" --licenses > /dev/null

emulator=
trap '[ -z "$emulator" ] || kill "$emulator" 2> /dev/null || true' EXIT
is_on() { kill -0 "$emulator" 2> /dev/null; }
answers() { [ "$(timeout 10 adb shell getprop sys.boot_completed 2> /dev/null | tr -d '\r')" = 1 ]; }
# At most 5 minutes, less when the emulator has already stopped
answers_within() { local end=$((SECONDS + $1)); until answers; do is_on && [ $SECONDS -lt $end ] || return 1; sleep 2; done; }

# try_on <version of Android>: 0 the app passed, 1 it did not, 2 the emulator stopped or never started, which says nothing about the app
try_on() {
    local image="system-images;android-$1;google_apis;x86_64" folder="$PICTURES/android-$1" result=0 status=0
    # The pictures of a trial which has stopped halfway are not of this one
    rm -rf "$folder"
    mkdir -p "$folder"
    "$TOOLS/sdkmanager" --install emulator "$image" > /dev/null || return 2
    echo no | "$TOOLS/avdmanager" create avd --force --name test --package "$image" --device pixel_7 || return 2
    # Without Vulkan: these machines have no graphics card, and drawing with its software version stopped the emulator
    emulator -avd test -no-window -no-audio -no-boot-anim -no-snapshot -camera-back none \
        -gpu swiftshader_indirect -feature -Vulkan -memory 4096 > "$folder/emulator.txt" 2>&1 &
    emulator=$!
    if answers_within 300; then
        adb shell settings put global window_animation_scale 0 || true
        adb shell input keyevent 82 || true
        echo "Android $(adb shell getprop ro.build.version.release) is ready"
        node "$(dirname "$0")/android.mjs" "$APK" "$folder" || result=1
        if [ $result = 0 ] || answers_within 20; then
            kill "$emulator" 2> /dev/null || true
            wait "$emulator" 2> /dev/null || true
            emulator=
            return $result
        fi
    fi
    # 137: killed, often for the memory. 134 and 139: it crashed. 143: it was still on, without an answer
    kill "$emulator" 2> /dev/null || true
    wait "$emulator" 2> /dev/null || status=$?
    emulator=
    echo "::group::The emulator with API $1 stopped (status $status): the end of its log"
    tail -n 60 "$folder/emulator.txt"
    free -m || true
    sudo dmesg 2> /dev/null | grep -iE "out of memory|killed process|segfault|traps:" | tail -n 5 || true
    echo "::endgroup::"
    return 2
}

# The emulator crashes at random on these machines, while it draws: only then the trial starts again, on another version.
# An app which does not pass is never tried twice.
result=2
for version in 36 35 34 36; do
    result=0
    try_on "$version" || result=$?
    [ $result = 2 ] || break
    echo "::warning::The emulator with API $version stopped by itself: this says nothing about the app"
done
exit $result
