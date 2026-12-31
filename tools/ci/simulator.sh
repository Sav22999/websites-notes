#!/bin/bash
# The id of the simulator with this name and the newest iOS: simulator.sh "iPhone 18 Pro"
set -euo pipefail
xcrun simctl list devices available -j | python3 -c '
import json, re, sys
found = [(tuple(map(int, re.findall(r"\d+", system.split("iOS-")[1]))), device["udid"])
         for system, devices in json.load(sys.stdin)["devices"].items() if "iOS-" in system
         for device in devices if device["name"] == sys.argv[1]]
if not found: sys.exit("error: no simulator called " + sys.argv[1])
print(max(found)[1])' "$1"
