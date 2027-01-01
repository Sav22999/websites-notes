#!/bin/bash
# Installs the Mac app from its disk image, as a person does, and tries it: mac.sh <image.dmg> <folder of the pictures> [before | after | update]
set -euo pipefail
[ -n "${CI:-}" ] || { echo "only on a CI machine: it installs the app and writes in its notes" >&2; exit 1; }
image=$(mktemp -d)
hdiutil attach -quiet -nobrowse -readonly -mountpoint "$image" "$1"
rm -rf /Applications/Notefox.app
ditto "$image/Notefox.app" /Applications/Notefox.app
hdiutil detach -quiet "$image"

codesign --verify --strict /Applications/Notefox.app
processors=$(lipo -archs /Applications/Notefox.app/Contents/MacOS/notefox)
[[ "$processors" == *arm64* && "$processors" == *x86_64* ]] || { echo "error: the app is only for $processors" >&2; exit 1; }
echo "Signature and processors: fine"
node "$(dirname "$0")/mac.mjs" /Applications/Notefox.app "$2" ${3:-}
