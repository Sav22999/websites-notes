#!/bin/sh
# Puts the web files of the Safari extension in its bundle. Run by Xcode at every build.
set -eu
if [ ! -f "$SRCROOT/SafariExtension/web/manifest.json" ]; then
    echo "error: the files of the Safari extension are missing: run scripts/update-safari-extension.sh <folder of the Safari branch of websites-notes>"
    exit 1
fi
mkdir -p "$TARGET_BUILD_DIR/$UNLOCALIZED_RESOURCES_FOLDER_PATH"
/usr/bin/rsync -a --exclude SOURCE "$SRCROOT/SafariExtension/web/" "$TARGET_BUILD_DIR/$UNLOCALIZED_RESOURCES_FOLDER_PATH/"
