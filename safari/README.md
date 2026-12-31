# Notefox for Safari

The extension for Safari on Mac, iPhone and iPad. The web part is the one of the other browsers (the root of
this branch). The few files that are different are in `web`: the build puts them over the common ones, and adds
`css/safari.css` and `js/license.js` to the pages. `web/js/platform.js` has the same names as `js/platform.js`:
a function added to one is needed in the other too.

| Folder | What is inside |
| --- | --- |
| `App` | The app that contains the extension: subscription, then how to turn the extension on in Safari |
| `Extension` | The native side of the extension: it answers "is there a subscription?" |
| `Shared` | The subscription, used by both |
| `web` | The web files which only Safari has, or has different |
| `scripts` | Build phase: copies the web files and writes the Safari `manifest.json` from the Chromium one |
| `Tests` | Tests of the subscription, with the local StoreKit configuration, and of the state of the extension in Safari |
| `Notefox.storekit` | Local products (7 days free, then 0.99 a year). Nothing exists on App Store Connect |

On iPhone and iPad the extension lives inside the Notefox mobile app: the iOS app here is only for testing. The
mobile project takes the web part with `scripts/copy-web-extension.sh <folder>`, and the native part from
`Extension/SafariWebExtensionHandler.swift` and `Shared/Subscription.swift`.

## Try it on the iPhone or iPad simulator

1. Open `Notefox.xcodeproj` in Xcode, choose the scheme `Notefox (iOS)` and a simulator, then Run.
2. Press "Start the free trial" (it is a fake purchase, handled by Xcode).
3. Open Safari, tap the button at the left of the address, "Manage Extensions", and turn Notefox on.
4. On a website open Notefox from the same menu and allow the access to that website.

## Try it on the Mac

1. Scheme `Notefox (macOS)`, destination "My Mac". In "Signing & Capabilities" choose your team for both
   `Notefox (macOS)` and `Notefox Extension (macOS)`, then Run.
2. Press "Start the free trial" in the app.
3. Without a paid developer account: Safari > Settings > Advanced > "Show features for web developers", then
   Settings > Developer > "Allow unsigned extensions". Safari forgets it every time it quits.
4. Safari > Settings > Extensions: turn on Notefox.

## Archive for the Mac App Store

```bash
safari/scripts/release-mac.sh
```

It makes the archive without an Apple account, to check it. With the team id after the name it also makes the signed
package. It never uploads anything.

## Subscription states

The tests can leave a state in the simulator, to try the extension with it (`trial` or `expired`):

```bash
TEST_RUNNER_LEAVE_STATE=expired xcodebuild test -project Notefox.xcodeproj -scheme "Notefox (iOS)" -destination "platform=iOS Simulator,name=iPhone 17" -only-testing "Notefox Tests/SubscriptionTests/testLeaveState"
```

The first run on a new simulator can fail, because the purchase service is still starting: run it again.

On the Mac the purchase tests need an app signed with a development certificate, or the local store doesn't answer. Nothing
is registered online:

```bash
xcodebuild test -project Notefox.xcodeproj -scheme "Notefox (macOS)" -destination "platform=macOS" -only-testing "Notefox Tests (macOS)/SubscriptionTests" DEVELOPMENT_TEAM=<team id> CODE_SIGN_STYLE=Manual CODE_SIGN_IDENTITY="Apple Development"
```

If macOS asks to open the data of another app, the folder of the app in `~/Library/Containers` was made by a copy with another signature.

## What Safari does differently

- Every website needs its own permission. Without it the address of the tab is hidden too.
- `permissions.request()` for a website that is only covered by `<all_urls>` answers `true` without asking. A
  website named in the manifest shows the real question: this is why `savaccount-return.js` is declared there.
- A storage read started right after a write, without waiting, returns the old data: see `keepStorageOrder()`.
- The background sleeps after a few seconds: message listeners must be added at once, not after an `await`.
- `contextMenus` is missing on iPhone and iPad, `downloads` everywhere.
- On the iPhone the popup is a sheet, on the iPad a popover as big as its content. In the popup the `max-height`
  media queries use the size it had when it opened: see `followVisibleHeight()`.
- On the iPhone Safari has a bar of its own above the keyboard, and sometimes the visible height doesn't count it:
  while somebody writes, the formats are over the note.
- On the iPhone a field which gets the focus from the code has no keyboard, and the first tap takes the focus away:
  `uiDialog()` doesn't focus fields there.
- On the iPhone a slider moves only from its handle, not from the rest of its area.
- On the iPhone and on the iPad, if a tap shows something because of `:hover`, Safari doesn't make it a click. The tools of
  a sticky note come from `data-used`, set after the tap.
- On the iPad the popup is a popover that takes the size of the page, 600px high at most: the page needs a size of its own,
  the notice without a subscription too.
- A web font that arrives late leaves some texts measured with the provisional one: see `measureTextWithFonts()`.
- On the iPhone `captureVisibleTab()` includes the part of the page behind the bars: `screenshot-picker.js`
  measures the difference with two marks.
