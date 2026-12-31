"""Adds to the pages of the extension what only Safari needs, next to js/platform.js:
its style, and the check of the subscription."""
import pathlib
import re
import sys

root = pathlib.Path(sys.argv[1])
for page in ["popup.html", "all-notes/index.html", "settings/index.html", "privacy/index.html"]:
    path = root / page
    html, found = re.subn(
        r'<script src="([./]*)js/platform\.js"></script>',
        r'<link rel="stylesheet" href="\1css/safari.css"/>\n    \g<0>\n    <script src="\1js/license.js"></script>',
        path.read_text(encoding="utf-8"),
    )
    if found != 1:
        sys.exit(f"error: js/platform.js must be loaded once in {page}")
    path.write_text(html, encoding="utf-8")
