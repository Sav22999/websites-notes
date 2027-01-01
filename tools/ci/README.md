# The apps on GitHub Actions

`.github/workflows/apps.yml` builds every app and tries it as a person does: first start, a note, close, open again, the note is still
there. It starts with a push on the branch `apps`. Each job keeps for 7 days its packages and its pictures (`pictures-…`).

| Job | What it builds | How it is tried |
| --- | --- | --- |
| Mac | `.dmg` for both processors | installed from the image, then keyboard, mouse and reading of the screen (`mac.mjs`), also on an Intel Mac |
| Windows | installer | installed, then driven through the DevTools of WebView2 (`desktop.mjs`) |
| Linux | `.deb`, `.AppImage` | both, driven through WebDriver (`desktop.mjs`); the `.deb` also on the newest Ubuntu |
| Android | `.aab`, debug `.apk` | emulator, with the size of a phone and of a tablet (`android.mjs`) |
| iPhone and iPad | app for the simulators, with the Safari extension | native tests, then `UITests/NoteTests.swift` on an iPhone and on an iPad (`apps/mobile/scripts/test-ios.sh`) |

The desktop packages which are tried are the ones to give to people: nothing is added to them. They are also installed over the last public
version (`PUBLIC` in the workflow, to change after each release): the note written with the old one has to be still there.

## The update

`.github/workflows/update.yml` tries the update with the packages for people. On a machine of GitHub `update-server.sh` makes `www.notefox.eu` answer
with a list and a package of the next version, so nothing in the app has to change. The app has to refuse a package with a changed byte, take the
right one, install it, start again by itself and still have the note.

The package of the next version must have a real signature, and the key is never on GitHub. So it goes in two times:

1. the jobs of `apps.yml` also make the same app with the next version (`next-windows`, `next-linux`; for example `6.0.3-test.1`);
2. on the computer with the key: take them, give them the names of `apps/desktop/scripts/update-json.mjs`, make `update.json` with the address
   `https://www.notefox.eu/packages/`, and push on the branch `update-check` a commit with `tools/ci/update/`: `update.json`, `next-run` and `run` (the
   numbers of the runs which made the next version and this one: they can be the same), the signed `.dmg` of this version and the `.app.tar.gz` of the next one. Then delete the branch.

## Notes

The test of iPhone and iPad also searches with two terms, with the keyboard of the system. The purchase is tried by itself with the local
store of Xcode (`SubscriptionTests`): that store often does not answer in a simulator, so a failure is only a warning.

## Rules, because the repository is public

- Nothing is signed and no secret is used. Permissions: only reading the code.
- No `pull_request` or `pull_request_target`: only who can push starts the jobs.
- Actions only from GitHub, each one fixed to a commit. To update one, change the commit and the version next to it.
- Everybody can take the packages and read the logs. The Android, iPhone and iPad apps which are tried open without a subscription
  (`VITE_TEST_STORE=1`): they stay on the machine of the job and must never be among the packages. The jobs check it.
- `desktop.mjs`, `mac.mjs` and `linux.sh` use the real data folder of the app, so they refuse to start when `CI` is not set.

## The Safari extension

Its code is in another branch of this repository. `apps/mobile/safari-extension.txt` has the commit to take, written by
`apps/mobile/scripts/update-safari-extension.sh`: a new commit there does not change the app until somebody runs that script and commits.
The job checks that app and extension merge the notes with the same rules.
