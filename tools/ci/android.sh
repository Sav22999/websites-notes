#!/bin/bash
# Starts an Android emulator without a window and tries the app on it: android.sh <app.apk> <folder of the pictures>
# For the Linux machines of GitHub. With an emulator already on: node tools/ci/android.mjs <app.apk> <folder of the pictures>
set -euo pipefail
IMAGE="system-images;android-${NOTEFOX_ANDROID:-36};google_apis;x86_64"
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
"$TOOLS/sdkmanager" --install emulator "$IMAGE" > /dev/null
echo no | "$TOOLS/avdmanager" create avd --force --name test --package "$IMAGE" --device pixel_7
mkdir -p "$2"
emulator -avd test -no-window -no-audio -no-boot-anim -no-snapshot -camera-back none -gpu swiftshader_indirect ${NOTEFOX_EMULATOR:-} -memory 4096 > "$2/emulator.txt" 2>&1 &
emulator=$!
end() {
  if ! kill $emulator 2> /dev/null; then
    # It has closed by itself: the trial fails because of it and not because of the app
    code=0; wait $emulator || code=$?
    echo "The emulator has stopped with $code"
    tail -n 15 "$pictures/emulator.txt"
    sudo dmesg | tail -n 15
    free -m
  fi
}
pictures=$2
trap end EXIT

timeout 300 adb wait-for-device
timeout 300 bash -c 'until [ "$(adb shell getprop sys.boot_completed 2> /dev/null | tr -d "\r")" = 1 ]; do sleep 2; done'
adb shell settings put global window_animation_scale 0
adb shell input keyevent 82
echo "Android $(adb shell getprop ro.build.version.release) is ready"
node "$(dirname "$0")/android.mjs" "$1" "$2"
