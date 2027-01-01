#!/bin/bash
# desktop.mjs on a Linux without a screen: a virtual display, a session bus and a keyring only for the test.
#   linux.sh <program> <folder of the pictures> [before | after | update]
# Packages: xvfb dbus-x11 gnome-keyring imagemagick, webkit2gtk-driver (webkitgtk-webdriver from Ubuntu 26.04)
set -euo pipefail
[ -n "${CI:-}" ] || { echo "only on a CI machine: it removes the notes of this computer" >&2; exit 1; }
[ "${3:-}" = after ] || rm -rf ~/.local/share/eu.notefox.desktop ~/.config/eu.notefox.desktop ~/.cache/eu.notefox.desktop
export LANG=en_US.UTF-8 LANGUAGE=en PROGRAM="$1" PICTURES="$2" PART="${3:-}" HERE="$(dirname "$0")"
xvfb-run -a -s "-screen 0 1440x900x24" dbus-run-session -- bash -c '
    echo -n "test" | gnome-keyring-daemon --unlock --components=secrets > /dev/null
    node "$HERE/desktop.mjs" "$PROGRAM" "$PICTURES" $PART'
