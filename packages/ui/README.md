# @notefox/ui

The components of Notefox in Vue 3, for the mouse and for touch. Rules and words of each one: [../../docs/ui-components.it.md](../../docs/ui-components.it.md).

```ts
import "@notefox/ui/styles.css";        // once, in the entry point of the app
import { NfNoteText, NfFormatBar, setLocale } from "@notefox/ui";

setLocale("it");                        // or "en"
```

- Everything lives inside one element with the class `nf`: the windows, menus and popovers are moved there.
- Dark theme: `data-theme="dark"` on `<html>`. Touch: `data-density="touch"` on the `nf` element.
- `npm run gallery -w @notefox/ui` opens all the components (`?dark`, `?touch`, `?lang=en`).

## The text of a note

`NfNoteText` holds the editor, `NfFormatBar` its commands. They meet through the `ready` event.

```vue
<NfNoteText :note-id="id" :title="note.title" :html="note.notes" @ready="editor = $event"
  @update:html="(html, noteId) => save(noteId, html)" @link="linkOpen = true" />
<NfFormatBar :editor="editor" hide-history @link="linkOpen = true" />
```

- Save under the `noteId` of the event, not under the note on the screen: when another note is opened,
  the last change of the previous one comes after.
- The text always leaves the editor through `cleanNoteHtml()` of `@notefox/core`.
- `screenshot` shows the camera, only where the device can attach one. `hide-history` is for the phones,
  where Undo and Redo are at the top: call `editor.undo()` and `editor.redo()`.

## Add an icon

Put the SVG in `src/icons/`, with `currentColor` and its own `viewBox`. The file name is the name of the icon.
The icons are read by Vite (`import.meta.glob`), so the app has to be built with it.
