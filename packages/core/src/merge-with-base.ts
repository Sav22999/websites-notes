/**
 * mergeSnapshots() takes a whole address from the side which changed it last, exactly as the add-on does. When two
 * devices changed different notes of the same address, the changes of one of them would be lost. This client also
 * knows how the notes were at its last synchronisation, so it can see those changes and put them back, as a new
 * edit every other client accepts.
 */
import { formatSnapshotDate, parseSnapshotDate } from "./dates";
import { DELETED_NOTES_KEY, applyDeletedNotes, ensureNoteIds, getDeletedNoteKey, getNoteFingerprint, mergeDeletedNotes } from "./identity";
import { compareSyncNotes, getSyncNotes, mergeSnapshots } from "./merge";
import { getEntryLastUpdate, migrateWebsites } from "./model";
import { getNoteState, isEmptyNote, type SyncBase } from "./store";
import type { DeletedNotes, Note, Snapshot, Websites } from "./types";
import type { NoteVersion } from "./versions";

/** Sections of the add-on this client never changes: the ones of the account are always the good ones */
const CARRIED_SECTIONS = ["settings", "sticky-notes", "storage"];

export interface MergeResult { snapshot: Snapshot; versions: NoteVersion[]; recovered: number }

function getActiveNotes(snapshot: Snapshot, deleted: DeletedNotes): Map<string, { url: string; id: string; note: Note; hadId: boolean }> {
  const original = snapshot.websites ?? {};
  const websites: Websites = migrateWebsites(JSON.parse(JSON.stringify(original)));
  const withId = new Set<Note>();
  for (const url of Object.keys(websites)) getSyncNotes(websites, url).forEach((note) => note["note-id"] && withId.add(note));
  ensureNoteIds(websites);
  applyDeletedNotes(websites, deleted);
  const notes = new Map();
  for (const url of Object.keys(websites)) {
    for (const note of getSyncNotes(websites, url)) {
      const id = note["note-id"]!;
      notes.set(getDeletedNoteKey(url, id), { url, id, note, hadId: withId.has(note) });
    }
  }
  return notes;
}

export function mergeWithBase(local: Snapshot, server: Snapshot, base: SyncBase, now: Date): MergeResult {
  local = { ...local };
  for (const section of CARRIED_SECTIONS) if (server[section] !== undefined && server[section] !== null) local[section] = server[section];

  const snapshot = { ...mergeSnapshots(local, server)! };
  const websites: Websites = { ...snapshot.websites };
  const archive = snapshot["websites-archive"] ?? {};
  const deleted = mergeDeletedNotes(local[DELETED_NOTES_KEY], server[DELETED_NOTES_KEY]);
  const here = getActiveNotes(local, deleted);
  const there = getActiveNotes(server, deleted);
  const versions: NoteVersion[] = [];
  const at = formatSnapshotDate(now);
  let recovered = 0;

  for (const key of new Set([...here.keys(), ...there.keys()])) {
    const mine = here.get(key);
    const other = there.get(key);
    const { url, id } = (mine ?? other)!;
    if (getSyncNotes(archive, url).some((note) => note["note-id"] === id)) continue;

    const isChanged = (side: typeof mine) => side !== undefined && base[key] !== getNoteState(side.note, false);
    const mineChanged = isChanged(mine);
    // An old client may drop the ids: a note which gets its id from its text is not known to be new
    const otherChanged = isChanged(other) && other!.hadId;
    const current = getSyncNotes(websites, url).find((note) => note["note-id"] === id);

    let best: Note | undefined;
    if (mineChanged && otherChanged) best = compareSyncNotes(mine!.note, other!.note) > 0 ? mine!.note : other!.note;
    else if (mineChanged) best = mine!.note;
    else if (otherChanged) best = other!.note;

    // Changed on one side only: that change is the good one, whatever the clocks of the devices say
    const isBetter = (note: Note, than: Note) => (
      mineChanged && otherChanged ? compareSyncNotes(note, than) > 0 : getNoteState(note, false) !== getNoteState(than, false)
    );
    let final = current;
    if (best && !isEmptyNote(best) && (!current || isBetter(best, current))) {
      const entry = websites[url] ?? (mine ? local : server).websites![url];
      const notes = websites[url] ? getSyncNotes(websites, url) : [];
      // Newer than the whole address, or the other clients would choose their own copy of it
      const newest = Math.max(now.getTime(), (getEntryLastUpdate(websites[url]) ?? 0) + 1000, parseSnapshotDate(best["last-update"]));
      final = { ...best, "last-update": formatSnapshotDate(new Date(newest)) };
      websites[url] = { ...entry, "all-notes": current ? notes.map((note) => (note === current ? final! : note)) : [...notes, final] };
      if (parseSnapshotDate(snapshot["last-update"]) < newest) snapshot["last-update"] = final["last-update"];
      recovered++;
    }

    const isLost = (note: Note) => !isEmptyNote(note) && (!final || getNoteFingerprint({ ...note, "last-update": "" }) !== getNoteFingerprint({ ...final, "last-update": "" }));
    if (mineChanged && otherChanged) {
      if (isLost(mine!.note)) versions.push({ url, id, note: mine!.note, at, reason: "conflict", origin: "this-device" });
      if (isLost(other!.note)) versions.push({ url, id, note: other!.note, at, reason: "conflict", origin: "other-device" });
    } else if (!final && mine && isLost(mine.note)) {
      versions.push({ url, id, note: mine.note, at, reason: "removed" });
    }
  }

  snapshot.websites = websites;
  return { snapshot, versions, recovered };
}
