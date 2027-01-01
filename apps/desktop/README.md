# Notefox for Mac, Windows and Linux

Tauri 2: the interface is Vue (`src`), the native side is Rust (`src-tauri`). Free, without a subscription.

## Try it

```bash
npm run dev -w @notefox/desktop      # only the interface, in the browser at http://localhost:5191, with sample notes
```

In the browser the address chooses what to show: `?os=mac|windows|linux`, `?empty` (first start), `?clipboard=<link>`,
`?window=note|sticky|quick&label=<name>&url=<address>&id=<note>` (with the main window open in another tab).

The real app, with notes and account kept apart from the true ones:

```bash
node scripts/test-server.mjs          # a false API with one account in memory: see the comment at its top
NOTEFOX_API_URL=http://localhost:5192/api/v2 NOTEFOX_DATA_DIR=/tmp/notefox npm run tauri dev
```

The two variables are read only by the development builds. Rust comes from [rustup](https://rustup.rs) (`--profile minimal` is enough).
Keep `CARGO_TARGET_DIR` outside a folder synchronised with iCloud or similar: it takes some gigabytes.

## How it works

- **The main window is the engine.** It is hidden when closed, never destroyed: only its web view reads the notes, the keychain and the network
  (`src/engine/service.ts`). The other windows ask it through `src/engine/bridge.ts`, which has a closed list of methods: nothing about the account.
- **Rust does only what a web view cannot:** SQLite file, keychain, requests to the Notefox API and to no other address, file dialogs, icon next to the clock,
  capture of an area of the screen (Mac only).
- **Notes:** `notefox.db` in the data folder of the system (`eu.notefox.desktop`). The session is in the Keychain, Credential Manager or Secret Service.
- **Sticky notes** (place, colour, opacity, tab) belong to this computer and are not synchronised: `sticky` in the data of a note is the one of the extension on the web page.
- **A version of a note which is not used** stays on this computer for 30 days.
- **SavAccount** opens in the browser and comes back with `notefox://savaccount`. An address with another state is ignored.

## Packages

```bash
npx tauri build                                      # what the system in use can make
npm run package:mac                                  # Mac: Apple silicon and Intel together, .app and .dmg
```

| System | Files | Tried |
| --- | --- | --- |
| Mac 12 or later | `.dmg`, `.app` | see the notes of the release |
| Windows 10 or later | `.exe` (NSIS, for the current user) | by the jobs on GitHub, see `tools/ci/README.md` |
| Linux with WebKitGTK 4.1 | `.deb`, `.AppImage` | by the jobs on GitHub |

`.github/workflows/desktop.yml` makes the three of them on GitHub: started by hand, it publishes nothing.

Before giving them to anyone:

- **Mac:** sign with a "Developer ID Application" certificate and notarise, or macOS refuses to open the app. The credentials of Apple stay in the
  Keychain, saved once with `xcrun notarytool store-credentials`. Nothing of them goes in the repository:
  `APPLE_SIGNING_IDENTITY="Developer ID Application: …" NOTARY_PROFILE="…" npm run package:mac`.
- **Windows:** without a signature SmartScreen shows a warning at the first start.
- **Linux:** the icon next to the clock needs an extension on GNOME; the global shortcut does not work on Wayland. The quick note is also in the menu.

## Updates

The app asks `https://www.notefox.eu/apps/update.json` if there is a newer version: 15 seconds after the start, once a day, and with "Check now" in
Settings > About. It sends nothing else, and the automatic check can be turned off there. The package is downloaded, its signature is verified, and
it is installed only when the user presses "Restart and update" (`src/updates.ts`, `src-tauri/src/update.rs`).

- Every package is signed with the key of the updates, together with its version. The public half is in `tauri.conf.json`; the private one is not in
  the repository. **Without it the apps already installed can never be updated again.**
- The Mac app replaces itself with `.app.tar.gz`, which `package:mac` makes next to the `.dmg`; Windows uses the same `.exe`, Linux the same `.deb`
  (the system asks for the password) or `.AppImage`.
- A package for a store (Mac App Store) must not have this: the store updates it. `can_update` has to answer `false` there.

To give out a version: the packages in a release on GitHub first, then `update.json`, made by `scripts/update-json.mjs`. Before, try the update as
written in `tools/ci/README.md`.
