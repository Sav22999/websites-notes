#!/bin/sh
# Puts the web files of the Safari extension in its bundle. Run by Xcode at every build.
set -eu
if [ ! -f "$SRCROOT/SafariExtension/web/manifest.json" ]; then
    echo "error: the files of the Safari extension are missing: run scripts/update-safari-extension.sh <folder of the Safari branch of websites-notes>"
    exit 1
fi
BUNDLE="$TARGET_BUILD_DIR/$UNLOCALIZED_RESOURCES_FOLDER_PATH"
mkdir -p "$BUNDLE"
# iCloud can add copies like "strings 2.js" at any moment, also during the build
/usr/bin/rsync -a --exclude SOURCE --exclude "* [0-9].*" "$SRCROOT/SafariExtension/web/" "$BUNDLE/"
find "$BUNDLE" -name "* [0-9].*" -delete
