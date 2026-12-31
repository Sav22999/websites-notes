/** Small helpers to show a note, used by every window */
import { getDisplayAddress, getNoteTags, getNoteText, parseSnapshotDate, type Note, type NoteItem } from "@notefox/core";
import { formatNoteDate } from "@notefox/ui";
import { toPlaceKind } from "./engine/place";

export const noteDate = (note: Note): number | undefined => parseSnapshotDate(note["last-update"]) || undefined;
export const showNoteDate = (note: Note): string => formatNoteDate(noteDate(note));

export function cardProps(item: NoteItem) {
  const { note } = item;
  return {
    title: note.title, text: getNoteText(note).slice(0, 400), scope: toPlaceKind(item.kind), address: getDisplayAddress(item.url), color: note["tag-colour"],
    labels: getNoteTags(note), date: noteDate(note),
  };
}

export function blobToDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result as string);
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(blob);
  });
}
