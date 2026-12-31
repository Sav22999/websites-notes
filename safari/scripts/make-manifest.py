"""Writes the manifest of the Safari extension from the one of Chrome and Edge.

The differences live here, so Chrome and Edge never ask for the permissions that only
Safari needs (a new permission would disable the extension until the person accepts it).
"""
import json
import sys

source, destination = sys.argv[1:3]
with open(source, encoding="utf-8") as file:
    manifest = json.load(file)

# to ask the app for the state of the subscription (js/license.js)
manifest["permissions"].append("nativeMessaging")

# Safari has no downloads API (see saveTextFile() in js/platform.js)
manifest["optional_permissions"] = [item for item in manifest.get("optional_permissions", []) if item != "downloads"]
if not manifest["optional_permissions"]:
    del manifest["optional_permissions"]

# Safari hides the address of the tabs until the person allows the website, and it only asks
# for the ones declared here by name (see js/inject/savaccount-return.js)
manifest["content_scripts"] = manifest.get("content_scripts", []) + [{
    "matches": ["https://www.notefox.eu/my/savaccount/*"],
    "js": ["js/inject/savaccount-return.js"],
}]

# the name shown by Safari next to the icon
manifest["name"] = "Notefox"
manifest["action"]["default_title"] = "Notefox"

with open(destination, "w", encoding="utf-8") as file:
    json.dump(manifest, file, ensure_ascii=False, indent=2)
