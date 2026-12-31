# Data format, version 6.0

Extension 5.1 stays in use next to 6.0, so 6.0 only adds what 5.1 can carry without breaking.
The server (API v2) does not change: the snapshot is an opaque, encrypted JSON.

## Snapshot
- Same sections as 5.1: `notefox`, `settings`, `websites`, `websites-archive`, `sticky-notes`, `storage`,
  `labels-registry`, `deleted-notes`, `last-update`. No new top-level section: the merge of 5.1 would drop it.
- A client keeps every field it does not know, in the settings and inside the notes.
- Merging always goes through `mergeSnapshots()`; it gives the same result as the extension.
- `mergeSnapshots()` takes a whole address from the side that changed it last. When two devices change different notes of
  the same page, one change would be lost: the apps know the notes of their last synchronisation, so `mergeWithBase()`
  puts it back as a new edit, with a date the extension accepts. Its rules are the ones of `mergeWithBase()` in the
  extension 6.0 (`js/sync-service.js`): they must stay the same, or the clients go on correcting each other.
  `packages/core/test/addon-parity.test.ts` compares the two on random cases.
- `settings`, `sticky-notes` and `storage` belong to the extension: the apps carry them and never change them.
- The first write of a device has `base-revision` 0. Without it the server accepts the write over any data.
- A note is deleted only through `deleted-notes`. A missing note is never a deletion, also when it was there at the last
  synchronisation: 5.1 and 5.0.0.5 can make one disappear without deleting it, so the other clients put it back.
  A note in `deleted-notes` never comes back, unless somebody changed it after the version which was deleted.
- The versions up to 5.0.0.5 give no `note-id`. A note which comes back without its id, or with one made from its text, is
  recognised from its words and keeps one id.
- When the server refuses a write (409), or answers a read, with data which are missing, empty or not readable, nothing is
  merged and nothing is sent: revision and base stay as they are, and the client asks again later. It is not an empty account.
- `last-update` is `YYYY-MM-DD HH:MM:SS`, local time of the device, as in the extension.
- Global notes are under the key `**global`.

## Optional fields of a note
- `sticky-theme`: colour theme of a sticky note, written by the extension 6.0. The apps do not use it and keep it.

## Text of a note
- HTML, cleaned with `cleanNoteHtml()` before showing it and before saving it. No `style`, no `class`.
- Text colour: `<span data-text-color="red">`. Names: `red`, `orange`, `green`, `blue`, `purple`. No span means the
  normal colour. The shade depends on the theme. 5.1 ignores it, and may remove it when the user pastes or undoes:
  the text is never lost.
- Highlight: `<mark>`, without a colour. Highlighted text is always in the normal text colour.

## Two versions of a note
- The merge is automatic and the newest version wins. Before the other one is dropped, the device keeps it
  for 30 days, only locally. It is never put in the snapshot.

## Screenshots
- The note keeps the ids; the images go through `/attachments/*`, one at a time. At most 1 MB each, WebP, JPEG or PNG.

## Network
- The API sends no CORS headers: the apps use the native HTTP client, never `fetch()` from the web view.
- Login id and token go in the Keychain, the Keystore or the credential store of the system, never in `localStorage`.
