#!/bin/sh
# Takes the Safari extension from a checkout of websites-notes: there is only one copy of its code, in that repository.
# Usage: update-safari-extension.sh <folder of the Safari branch>
set -eu
SOURCE=$(cd "$1" && pwd)
APP="$(cd "$(dirname "$0")/.." && pwd)/ios/App"
WEB="$APP/SafariExtension/web"
rm -rf "$WEB"
mkdir -p "$WEB"
for item in all-notes css font img js privacy settings popup.html; do
    /usr/bin/rsync -a --exclude .DS_Store --exclude "*.afdesign" "$SOURCE/$item" "$WEB/"
done
/usr/bin/python3 "$SOURCE/safari/scripts/make-manifest.py" "$SOURCE/manifest.json" "$WEB/manifest.json"
# The native side of the extension is the same too
cp "$SOURCE/safari/Extension/SafariWebExtensionHandler.swift" "$APP/SafariExtension/"
cp "$SOURCE/safari/Shared/Subscription.swift" "$APP/Shared/"
git -C "$SOURCE" log -1 --format="%H %cs %s" > "$WEB/SOURCE"
cat "$WEB/SOURCE"
