/**
 * mergeSnapshots() takes a whole address from the side which changed it last. When two devices changed different notes
 * of the same address, the changes of one of them would be lost. This client also knows how the notes were at its last
 * synchronisation, so it can see those changes and put them back, as a new edit every other client accepts.
 *
 * The snapshot is the one the add-on 6.0 makes (js/sync-service.js, checked by test/addon-parity.test.ts): with other
 * rules the clients would go on correcting each other. Here there are also the versions which did not win.
 */
import { formatSnapshotDate } from "./dates";
import { DELETED_NOTES_KEY, applyDeletedNotes, ensureNoteIds, getDeletedNoteKey, getNoteFingerprint, hashNoteText, mergeDeletedNotes } from "./identity";
import { compareSyncNotes, getSyncNotes, mergeSnapshots } from "./merge";
import { getEntryLastUpdate, migrateWebsites, syncDateToTime } from "./model";
import { getContent, getNoteState, getText, type SyncBase } from "./store";
import type { Note, Snapshot, WebsiteEntry, Websites } from "./types";
import type { NoteVersion } from "./versions";

/** Sections of the add-on this client never changes: the ones of the account are always the good ones */
const CARRIED_SECTIONS = ["settings", "sticky-notes", "storage"];
const STORES = ["websites", "websites-archive"] as const;
const SIMILARITY_THRESHOLD = 0.75;

export interface MergeResult {
  snapshot: Snapshot;
  /** What was written on a device and is not in the result: it stays here for some days */
  versions: NoteVersion[];
  /** The ones of them whose note is deleted, by somebody who did not know that text: the note has to come back */
  unknownDeletions: NoteVersion[];
  recovered: number;
}

const copyWebsites = (websites: Websites | null | undefined): Websites => migrateWebsites(JSON.parse(JSON.stringify(websites ?? {})));
const getState = (note: Note) => getNoteState(note, false);
const withoutDate = (note: Note) => getNoteFingerprint({ ...note, "last-update": "" });

function isEmptySyncNote(note: Note): boolean {
  const text = ((note.title || "") + (note.notes || "")).replace(/<(?!img\b)[^>]*>|&nbsp;|\s/gi, "");
  return text === "" && !(Array.isArray(note.attachments) && note.attachments.length > 0);
}

function getWords(note: Note): Set<string> {
  const text = (note.notes || "").replace(/<[^>]*>|&[a-z]+;/gi, " ").toLowerCase();
  return new Set(text.match(/[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}]|[\p{L}\p{N}]+/gu) ?? []);
}

/**
 * The versions of the add-on up to 5.0.0.5 don't give an id to the notes: they get it from their content, on every device
 * which receives them. One which is edited there comes back as if it were another one, so here it is recognised from its
 * text and it keeps one id, the one of the server if it has any: otherwise it would exist twice.
 */
function matchNotesWithoutId(local: Snapshot, server: Snapshot, base: SyncBase | null): { local: Snapshot; server: Snapshot; base: SyncBase | null } {
  const deleted = mergeDeletedNotes(local[DELETED_NOTES_KEY], server[DELETED_NOTES_KEY]);
  // This client also records where a note was: here only its content and its moves count
  const known: SyncBase | null = base && Object.fromEntries(Object.entries(base).map(([key, state]) => [key, state.replace(/:a$/, "")]));
  const [mine, theirs] = [local, server].map((side) => {
    const copy: Snapshot = { ...side };
    for (const store of STORES) if (copy[store]) copy[store] = copyWebsites(copy[store]);
    return copy;
  });
  const getNotes = (side: Snapshot, url: string) => [...getSyncNotes(side.websites, url), ...getSyncNotes(side["websites-archive"], url)];

  const withoutId = new Set<Note>();
  for (const url of Object.keys(theirs.websites ?? {})) getSyncNotes(theirs.websites, url).forEach((note) => !note["note-id"] && withoutId.add(note));
  for (const side of [mine, theirs]) for (const store of STORES) ensureNoteIds(side[store]);

  for (const url of Object.keys(theirs.websites ?? {})) {
    const keyOf = (note: Note) => getDeletedNoteKey(url, note["note-id"]!);
    const isFromContent = (note: Note) => note["note-id"] === hashNoteText(`${url}\n${getNoteFingerprint(note)}`);
    const isUnknown = (note: Note, others: Note[]) => !others.some((item) => item["note-id"] === note["note-id"]) && deleted[keyOf(note)] === undefined;
    const here = getNotes(mine, url);
    const there = getNotes(theirs, url);
    // Notes which were on the server and are not there any more, without having been deleted
    let missing = here.filter((note) => isUnknown(note, there) && (known === null || known[keyOf(note)] !== undefined));
    for (const note of getSyncNotes(theirs.websites, url)) {
      const key = keyOf(note);
      if (missing.length === 0 || !isUnknown(note, here) || (known !== null ? known[key] !== undefined : !withoutId.has(note))) continue;
      const words = getWords(note);
      let best: Note | null = null;
      let bestScore = SIMILARITY_THRESHOLD;
      for (const item of missing) {
        if (!withoutId.has(note) && !isFromContent(note) && !isFromContent(item)) continue;
        const others = getWords(item);
        const score = [...words].filter((word) => others.has(word)).length / Math.min(words.size, others.size);
        if (score >= bestScore) [best, bestScore] = [item, score];
      }
      if (best === null) continue;
      missing = missing.filter((item) => item !== best);
      if (withoutId.has(note)) {
        note["note-id"] = best["note-id"];
      } else {
        if (known) known[key] = known[keyOf(best)];
        best["note-id"] = note["note-id"];
      }
    }
  }
  return { local: mine, server: theirs, base: known };
}

interface ActiveNote { url: string; note: Note; entry: WebsiteEntry }

/**
 * A note which is missing on one side only has not been deleted: it is put back. Only "deleted-notes" deletes a note.
 * @param base the notes of the last synchronisation, null when this device has never had one
 */
export function mergeWithBase(local: Snapshot, server: Snapshot, base: SyncBase | null, now: Date): MergeResult {
  local = { ...local };
  for (const section of CARRIED_SECTIONS) if (server[section] !== undefined && server[section] !== null) local[section] = server[section];

  ({ local, server, base } = matchNotesWithoutId(local, server, base));
  const snapshot = mergeSnapshots(local, server)!;
  const websites = snapshot.websites!;
  const archive = snapshot["websites-archive"] ?? {};
  const [here, there] = [local, server].map((side) => {
    const copy = copyWebsites(side.websites);
    ensureNoteIds(copy);
    applyDeletedNotes(copy, snapshot[DELETED_NOTES_KEY] ?? {});
    const notes = new Map<string, ActiveNote>();
    for (const url of Object.keys(copy)) getSyncNotes(copy, url).forEach((note) => notes.set(getDeletedNoteKey(url, note["note-id"]!), { url, note, entry: copy[url] }));
    return notes;
  });

  let recovered = 0;

  for (const key of new Set([...there.keys(), ...here.keys()])) {
    const mine = here.get(key);
    const other = there.get(key);
    const { url, entry, note } = (other ?? mine)!;
    const id = note["note-id"]!;
    const known = base?.[key];

    const archived = getSyncNotes(archive, url).find((item) => item["note-id"] === id);
    if (archived !== undefined) {
      // Archived on a device after its text had been changed on another one, which did not know it
      const findEdited = (getPart: (state: string) => string) => {
        if (known === undefined || getPart(getState(archived)) !== getPart(known)) return undefined;
        return [other, mine].find((side) => side !== undefined && getPart(getState(side.note)) !== getPart(known));
      };
      // The text first: who has archived it can have changed the rest of the note, for example its colour
      const edited = findEdited(getText) ?? findEdited(getContent);
      const moves = { "moved-at": archived["moved-at"], "move-count": archived["move-count"] };
      if (edited) archive[url]["all-notes"] = archive[url]["all-notes"]!.map((item) => (item === archived ? { ...edited.note, ...moves } : item));
      continue;
    }

    let best = note;
    if (mine !== undefined && other !== undefined) {
      // Changed on one side only: that change is the good one, whatever the clocks of the devices say
      const [isMineChanged, isOtherChanged] = [mine, other].map((side) => known !== getState(side.note));
      if (isMineChanged && (!isOtherChanged || compareSyncNotes(mine.note, other.note) > 0)) best = mine.note;
      // Only one has another text than the last synchronisation: it is the new one, whatever the dates say
      const [isMineNew, isOtherNew] = [mine, other].map((side) => known !== undefined && getText(getState(side.note)) !== getText(known));
      if (isMineNew !== isOtherNew) best = (isMineNew ? mine : other).note;
    }
    // The new text is in the archive of a device, and the other one has only put the old one back in its address
    if (known !== undefined && getText(getState(best)) === getText(known)) {
      const written = [server, local].map((side) => {
        const copy: Websites = { [url]: { "all-notes": [...getSyncNotes(side["websites-archive"], url)] } as WebsiteEntry };
        applyDeletedNotes(copy, snapshot[DELETED_NOTES_KEY] ?? {});
        return getSyncNotes(copy, url).find((item) => item["note-id"] === id);
      }).find((item) => item !== undefined && getText(getState(item)) !== getText(known));
      if (written) best = { ...written, "moved-at": best["moved-at"], "move-count": best["move-count"] };
    }
    const notes = getSyncNotes(websites, url);
    const current = notes.find((item) => item["note-id"] === id);
    if (isEmptySyncNote(best) || (current !== undefined && getState(current) === getState(best))) continue;
    if (current === undefined) {
      // The same text with another id, which its device does not have: it is already there
      const side = mine !== undefined && best === mine.note ? local : server;
      const own = [...getSyncNotes(side.websites, url), ...getSyncNotes(side["websites-archive"], url)].map((item) => item["note-id"]);
      if ([...notes, ...getSyncNotes(archive, url)].some((item) => item.notes === best.notes && item.title === best.title && !own.includes(item["note-id"]))) continue;
    }

    // Newer than the whole address, or the other clients would choose their own copy of it
    const time = Math.max(now.getTime(), syncDateToTime(best["last-update"]), (getEntryLastUpdate(websites[url]) ?? 0) + 1000);
    const final: Note = { ...best, "last-update": formatSnapshotDate(new Date(time)) };
    websites[url] = { ...(websites[url] ?? entry), "all-notes": current !== undefined ? notes.map((item) => (item === current ? final : item)) : [...notes, final] };
    if (syncDateToTime(snapshot["last-update"]) < time) snapshot["last-update"] = final["last-update"];
    recovered++;
  }

  return { snapshot, ...findLostNotes(local, server, base, snapshot, now), recovered };
}

/** Texts changed since the last synchronisation, here or on the other devices, which the merge has left out */
function findLostNotes(local: Snapshot, server: Snapshot, base: SyncBase | null, result: Snapshot, now: Date): Pick<MergeResult, "versions" | "unknownDeletions"> {
  const versions: NoteVersion[] = [];
  const unknownDeletions: NoteVersion[] = [];
  const at = formatSnapshotDate(now);
  for (const [side, origin] of [[local, "this-device"], [server, "other-device"]] as const) {
    for (const store of STORES) for (const url of Object.keys(side[store] ?? {})) for (const note of getSyncNotes(side[store], url)) {
      const id = note["note-id"]!;
      const key = getDeletedNoteKey(url, id);
      const known = base?.[key];
      // Archived, taken back or only with another colour: its text is the known one
      if ((known !== undefined && getText(known) === getText(getState(note))) || isEmptySyncNote(note)) continue;
      const notes = STORES.flatMap((name) => getSyncNotes(result[name], url));
      const final = notes.find((item) => item["note-id"] === id);
      if (final ? withoutDate(final) === withoutDate(note) : notes.some((item) => item.notes === note.notes && item.title === note.title)) continue;
      const version: NoteVersion = { url, id, note, at, reason: "conflict", origin };
      if (!final) {
        // At the first synchronisation nothing says what has changed; and who deleted this very version knew it
        if (base === null || result[DELETED_NOTES_KEY]?.[key]?.version === note["last-update"]) continue;
        unknownDeletions.push(version);
      }
      versions.push(version);
    }
  }
  return { versions, unknownDeletions };
}
