#!/bin/sh
# Copies the web extension of this repository into the Safari extension, so there is
# only one copy of its code. The few files that Safari needs different are in "web".
# Run by Xcode at every build. By hand, for another project: copy-web-extension.sh <folder>
set -eu

SAFARI=$(cd "$(dirname "$0")/.." && pwd)
SOURCE=$(dirname "$SAFARI")
DESTINATION="${1:-${TARGET_BUILD_DIR:-}/${UNLOCALIZED_RESOURCES_FOLDER_PATH:-}}"
[ "$DESTINATION" != "/" ] || { echo "error: a folder is needed" >&2; exit 1; }

mkdir -p "$DESTINATION"
for item in all-notes css font img js privacy settings popup.html; do
    /usr/bin/rsync -a --delete --exclude ".DS_Store" --exclude "*.afdesign" "$SOURCE/$item" "$DESTINATION/"
done

/usr/bin/rsync -a --exclude ".DS_Store" "$SAFARI/web/" "$DESTINATION/"

/usr/bin/python3 "$SAFARI/scripts/make-manifest.py" "$SOURCE/manifest.json" "$DESTINATION/manifest.json"
/usr/bin/python3 "$SAFARI/scripts/prepare-pages.py" "$DESTINATION"
