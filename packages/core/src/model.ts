// Ported from the Notefox add-on (js/definitions.js, js/background.js): keep the behaviour identical,
// every client must merge the same snapshots in the same way.

export const NOTE_FIELDS = ["notes", "title", "last-update", "content", "tag-colour", "tags-text", "tag-folder", "sticky", "minimized", "pinned", "coords", "sizes", "opacity", "minimized-pos"];

/**
 * Convert a single legacy entry (primary note at entry level + notes-extra[])
 * into the unified model (type/domain at entry level + all-notes[]).
 * Idempotent: an entry that already has all-notes is returned untouched.
 */
export function migrateEntryToAllNotes(entry: any): any {
    if (!entry || typeof entry !== "object") return entry;
    if (Array.isArray(entry["all-notes"])) return entry;

    const primary: any = {};
    for (let field of NOTE_FIELDS) {
        if (entry[field] !== undefined) primary[field] = entry[field];
    }
    if (primary["tags-text"] === undefined) primary["tags-text"] = [];
    if (primary["tag-folder"] === undefined) primary["tag-folder"] = "";

    const allNotes = [primary];
    if (Array.isArray(entry["notes-extra"])) {
        for (let extra of entry["notes-extra"]) {
            let note = Object.assign({}, extra);
            if (note["tags-text"] === undefined) note["tags-text"] = [];
            if (note["tag-folder"] === undefined) note["tag-folder"] = "";
            allNotes.push(note);
        }
    }

    for (let field of NOTE_FIELDS) delete entry[field];
    delete entry["notes-extra"];
    entry["all-notes"] = allNotes;
    return entry;
}

/**
 * Migrate every entry of a websites object in place (idempotent).
 */
export function migrateWebsites<T>(websites: T): T {
    if (!websites || typeof websites !== "object") return websites;
    for (let url in websites) {
        migrateEntryToAllNotes(websites[url]);
    }
    return websites;
}

/**
 * Entry-level roll-up last-update (newest of its notes), used by sync merge.
 */
export function getEntryLastUpdate(entry: any): number | null {
    if (!entry || !Array.isArray(entry["all-notes"])) return null;
    let newest = null;
    for (let note of entry["all-notes"]) {
        let t = syncDateToTime(note["last-update"]);
        if (newest === null || t > newest) newest = t;
    }
    return newest;
}

/**
 * Time of a date of the API ("YYYY-MM-DD HH:MM:SS"), 0 when it is missing
 */
export function syncDateToTime(value: string | null | undefined): number {
    if (value === undefined || value === null || value === "") return 0;
    const time = new Date(value).getTime();
    return Number.isNaN(time) ? 0 : time;
}
