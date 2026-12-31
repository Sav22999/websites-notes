// Ported from the Notefox add-on (js/note-identity.js): keep the behaviour identical,
// every client must merge the same snapshots in the same way.

import type { DeletedNotes, Note, Websites } from "./types";

export const DELETED_NOTES_KEY = "deleted-notes";
export const DELETED_NOTES_MAX = 5000;
export const DELETED_NOTES_MAX_AGE = 365 * 24 * 60 * 60 * 1000;

export function getNoteFingerprint(note: Note): string {
    return JSON.stringify([note["title"] || "", note["notes"] || "", note["content"] || "", note["last-update"] || ""]);
}

/**
 * Not cryptographic: it only has to be the same on every device
 */
export function hashNoteText(text: string): string {
    let h1 = 0xdeadbeef, h2 = 0x41c6ce57;
    for (let i = 0; i < text.length; i++) {
        const code = text.charCodeAt(i);
        h1 = Math.imul(h1 ^ code, 2654435761);
        h2 = Math.imul(h2 ^ code, 1597334677);
    }
    h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
    h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
    return (h2 >>> 0).toString(16).padStart(8, "0") + (h1 >>> 0).toString(16).padStart(8, "0");
}

/**
 * Ids of the notes of an url. A note without an id gets it from its content, so
 * that the devices which have the same note give it the same id.
 */
export function getNoteIds(url: string, notes: Note[]): (string | null)[] {
    const used = new Set();
    notes.forEach((note) => {
        if (note && note["note-id"]) used.add(note["note-id"]);
    });
    return notes.map((note) => {
        if (!note || typeof note !== "object") return null;
        if (note["note-id"]) return note["note-id"];
        const base = hashNoteText(url + "\n" + getNoteFingerprint(note));
        let id = base;
        for (let i = 2; used.has(id); i++) id = base + "-" + i;
        used.add(id);
        return id;
    });
}

/**
 * Give an id to the notes which haven't one (in place)
 */
export function ensureNoteIds(websites: Websites | null | undefined): boolean {
    let changed = false;
    if (!websites || typeof websites !== "object") return changed;
    Object.keys(websites).forEach((url) => {
        const notes = websites[url] && websites[url]["all-notes"];
        if (!Array.isArray(notes)) return;
        getNoteIds(url, notes).forEach((id, index) => {
            if (id !== null && !notes[index]["note-id"]) {
                notes[index]["note-id"] = id;
                changed = true;
            }
        });
    });
    return changed;
}

export function noteDateToTime(value: string | null | undefined): number {
    const time = value ? new Date(value).getTime() : NaN;
    return Number.isNaN(time) ? 0 : time;
}

export function getDeletedNoteKey(url: string, id: string): string {
    return url + "\n" + id;
}

export function pruneDeletedNotes(deleted: DeletedNotes): DeletedNotes {
    const oldest = Date.now() - DELETED_NOTES_MAX_AGE;
    const result: DeletedNotes = {};
    Object.keys(deleted)
        .filter((key) => deleted[key] && typeof deleted[key] === "object" && noteDateToTime(deleted[key]["at"]) > oldest)
        .sort((a, b) => noteDateToTime(deleted[b]["at"]) - noteDateToTime(deleted[a]["at"]))
        .slice(0, DELETED_NOTES_MAX)
        .sort()
        .forEach((key) => result[key] = deleted[key]);
    return result;
}

export function mergeDeletedNotes(a: DeletedNotes | undefined, b: DeletedNotes | undefined): DeletedNotes {
    const merged = Object.assign({}, a);
    Object.keys(b || {}).forEach((key) => {
        const other = b![key];
        const current = merged[key];
        if (!current || noteDateToTime(other && other["at"]) > noteDateToTime(current["at"])) merged[key] = other;
    });
    return pruneDeletedNotes(merged);
}

/**
 * Remove the deleted notes (in place). A note edited or moved after the version
 * which has been deleted is kept: who deleted it has never seen that version.
 */
export function applyDeletedNotes(websites: Websites | null | undefined, deleted: DeletedNotes): void {
    if (!websites || typeof websites !== "object") return;
    Object.keys(websites).forEach((url) => {
        const notes = websites[url] && websites[url]["all-notes"];
        if (!Array.isArray(notes)) return;
        const ids = getNoteIds(url, notes);
        const remaining = notes.filter((note, index) => {
            const record = ids[index] !== null ? deleted[getDeletedNoteKey(url, ids[index])] : undefined;
            if (record === undefined) return true;
            return noteDateToTime(note["last-update"]) > noteDateToTime(record["version"])
                || (Number(note["move-count"]) || 0) > (Number(record["moves"]) || 0);
        });
        if (remaining.length === notes.length) return;
        if (remaining.length === 0) delete websites[url];
        else websites[url]["all-notes"] = remaining;
    });
}
