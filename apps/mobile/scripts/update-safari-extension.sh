#!/bin/sh
# Takes the Safari extension from a checkout of websites-notes: there is only one copy of its code, in that repository.
# Usage: update-safari-extension.sh <folder of the Safari branch>
set -eu
SOURCE=$(cd "$1" && pwd)
APP="$(cd "$(dirname "$0")/.." && pwd)/ios/App"
WEB="$APP/SafariExtension/web"
rm -rf "$WEB"
"$SOURCE/safari/scripts/copy-web-extension.sh" "$WEB"
# Copies made by iCloud ("index 2.html") when the folder is written again
find "$WEB" -name "* [0-9].*" -delete
# The native side of the extension is the same too
cp "$SOURCE/safari/Extension/SafariWebExtensionHandler.swift" "$APP/SafariExtension/"
cp "$SOURCE/safari/Shared/Subscription.swift" "$APP/Shared/"
git -C "$SOURCE" log -1 --format="%H %cs %s" > "$WEB/SOURCE"
# In the repository, unlike the files above: which commit the machines of GitHub have to take (see tools/ci/README.md)
git -C "$SOURCE" log -1 --format="%H" > "$APP/../../safari-extension.txt"
cat "$WEB/SOURCE"
