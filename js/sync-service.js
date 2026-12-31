/**
 * Revision-based synchronisation (Sav Account API v2).
 *
 * The server owns a single snapshot per account with its own "revision": the
 * client sends the revision it owns as "base-revision" and the server answers
 * 409 with its current data when they differ. Dates are informational only, so
 * a device whose clock is wrong is no longer able to win (or to lose) forever.
 */

const SYNC_STATE_KEYS = ["sync-revision", "sync-status", "sync-last-error"];
//how every note was at the last synchronisation: only on this device, never in the snapshot
const SYNC_BASE_KEY = "sync-base";

const SYNC_STATUS_IDLE = "idle";
const SYNC_STATUS_SYNCING = "syncing";
const SYNC_STATUS_SYNCED = "synced";
const SYNC_STATUS_CONFLICT = "conflict";
const SYNC_STATUS_FAILED = "failed";
const SYNC_STATUS_NEEDS_LOGIN = "needs-login";

let sync_running = false;

/**
 * Current state of the synchronisation
 * @returns {Promise<{revision: (number|null), status: string, error: (number|null)}>}
 */
async function getSyncState() {
    const result = await chrome.storage.local.get(SYNC_STATE_KEYS);
    return {
        revision: result["sync-revision"] !== undefined && result["sync-revision"] !== null ? Number.parseInt(result["sync-revision"], 10) : null,
        status: result["sync-status"] !== undefined ? result["sync-status"] : SYNC_STATUS_IDLE,
        error: result["sync-last-error"] !== undefined ? result["sync-last-error"] : null
    };
}

async function setSyncRevision(revision) {
    if (revision === undefined || revision === null) return;
    const value = Number.parseInt(revision, 10);
    if (Number.isNaN(value)) return;
    await chrome.storage.local.set({"sync-revision": value});
}

async function setSyncStatus(status, error = null) {
    const state = {"sync-status": status, "sync-last-error": error};
    if (status !== SYNC_STATUS_SYNCING) state["sync-last-attempt"] = getDate();
    await browser.storage.local.set(state);
}

/**
 * The server has this snapshot: its "last-update" tells whether something has been changed since
 * then, without comparing the clocks of two devices
 * @param snapshot {object}
 */
async function setSynced(snapshot) {
    await setSyncBase(snapshot);
    await browser.storage.local.set({
        "sync-status": SYNC_STATUS_SYNCED, "sync-last-error": null, "sync-last-attempt": getDate(), "sync-last-success": getDate(),
        "sync-last-update": snapshot["last-update"] !== undefined ? snapshot["last-update"] : null
    });
}

/**
 * The notes of the last synchronisation, or null when this device has none: it has never been
 * synchronised, or not with a version which records them
 * @returns {Promise<object|null>}
 */
async function getSyncBase() {
    const result = await browser.storage.local.get(SYNC_BASE_KEY);
    return result[SYNC_BASE_KEY] !== undefined ? result[SYNC_BASE_KEY] : null;
}

/**
 * Remember the notes the server has
 * @param snapshot {object}
 */
async function setSyncBase(snapshot) {
    const base = {};
    ["websites", "websites-archive"].forEach((key) => {
        const websites = snapshot[key];
        for (let url in websites) {
            const notes = getSyncNotes(websites, url);
            getNoteIds(url, notes).forEach((id, index) => base[getDeletedNoteKey(url, id)] = getNoteState(notes[index]));
        }
    });
    if (JSON.stringify(base) !== JSON.stringify(await getSyncBase())) await browser.storage.local.set({[SYNC_BASE_KEY]: base});
}

/**
 * The stored session, or null when the user is not logged in
 * @returns {Promise<{"login-id": string, token: string}|null>}
 */
async function getSyncAccount() {
    const result = await chrome.storage.sync.get(["notefox-account"]);
    const account = result["notefox-account"];
    if (account === undefined || account === null || account["login-id"] === undefined || account["token"] === undefined) return null;
    return account;
}

/**
 * Build the snapshot of this device, exactly as it is stored on the server
 * @returns {Promise<object>}
 */
async function buildLocalSnapshot() {
    const getStorageTemp = await chrome.storage.local.get(["storage"]);
    const result = await sync_local.get(["sticky-notes-coords", "sticky-notes-opacity", "sticky-notes-sizes", "websites", "websites-archive", "labels-registry", DELETED_NOTES_KEY, "last-update"]);

    //every note needs an id, so that its deletion can be recognized on the other devices
    let with_new_ids = {};
    ["websites", "websites-archive"].forEach((key) => {
        migrateWebsites(result[key]);
        if (ensureNoteIds(result[key])) with_new_ids[key] = result[key];
    });
    if (Object.keys(with_new_ids).length > 0) await sync_local.set(with_new_ids);

    let sticky_notes = {};
    sticky_notes.coords = result["sticky-notes-coords"];
    sticky_notes.sizes = result["sticky-notes-sizes"];
    sticky_notes.opacity = result["sticky-notes-opacity"];

    if (sticky_notes.coords === undefined || sticky_notes.coords === null) {
        sticky_notes.coords = {x: "20px", y: "20px"};
    }
    if (sticky_notes.sizes === undefined || sticky_notes.sizes === null) {
        sticky_notes.sizes = {w: "300px", h: "300px"};
    }
    if (sticky_notes.opacity === undefined || sticky_notes.opacity === null) {
        sticky_notes.opacity = {value: 0.7};
    }
    sticky_notes.opacity.value = Number.parseFloat(sticky_notes.opacity.value).toFixed(2);

    for (let setting in settings_json) {
        if (settings_json[setting] === "yes") settings_json[setting] = true; else if (settings_json[setting] === "no") settings_json[setting] = false;
    }

    const snapshot = {
        "notefox": notefox_json,
        "settings": settings_json,
        "websites": result["websites"],
        "sticky-notes": sticky_notes,
        "storage": getStorageTemp["storage"],
        "last-update": result["last-update"]
    };
    if (result["websites-archive"] !== undefined && result["websites-archive"] !== null && Object.keys(result["websites-archive"]).length > 0) {
        snapshot["websites-archive"] = result["websites-archive"];
    }
    if (result["labels-registry"] !== undefined && result["labels-registry"] !== null) {
        snapshot["labels-registry"] = result["labels-registry"];
    }
    if (result[DELETED_NOTES_KEY] !== undefined && result[DELETED_NOTES_KEY] !== null && Object.keys(result[DELETED_NOTES_KEY]).length > 0) {
        snapshot[DELETED_NOTES_KEY] = result[DELETED_NOTES_KEY];
    }
    return snapshot;
}

/**
 * Apply a snapshot locally
 * @param snapshot {object} - the snapshot to be written
 * @returns {Promise<void>}
 */
async function applySnapshot(snapshot) {
    if (snapshot === undefined || snapshot === null) return;

    await sync_local.set(snapshot);

    //the snapshot keeps the sticky notes together, the local storage keeps them apart
    const sticky_notes = snapshot["sticky-notes"];
    if (sticky_notes !== undefined && sticky_notes !== null) {
        let to_set = {};
        if (sticky_notes["coords"] !== undefined) to_set["sticky-notes-coords"] = sticky_notes["coords"];
        if (sticky_notes["sizes"] !== undefined) to_set["sticky-notes-sizes"] = sticky_notes["sizes"];
        if (sticky_notes["opacity"] !== undefined) to_set["sticky-notes-opacity"] = sticky_notes["opacity"];
        if (Object.keys(to_set).length > 0) await sync_local.set(to_set);
    }
}

/**
 * Time of a date of the API ("YYYY-MM-DD HH:MM:SS"), 0 when it is missing
 * @param value {string|undefined|null}
 * @returns {number}
 */
function syncDateToTime(value) {
    if (value === undefined || value === null || value === "") return 0;
    const time = new Date(value).getTime();
    return Number.isNaN(time) ? 0 : time;
}

/**
 * Merge two "websites" objects key by key: the entry with the newest
 * "last-update" wins and an entry present on one side only is always kept.
 * Both sides are normalized to the all-notes[] model before comparing, so an
 * old-format snapshot (from the server or a not-yet-updated client) merges
 * homogeneously.
 * @param localDict {object} - the notes of this device
 * @param serverDict {object} - the notes answered by the server
 * @returns {object} - the merged notes
 */
function mergeWebsitesDictByRecency(localDict, serverDict) {
    const local_ws = localDict !== undefined && localDict !== null ? localDict : {};
    const server_ws = serverDict !== undefined && serverDict !== null ? serverDict : {};

    migrateWebsites(local_ws);
    migrateWebsites(server_ws);

    let merged = {};
    for (let url in server_ws) {
        merged[url] = server_ws[url];
    }
    for (let url in local_ws) {
        if (merged[url] === undefined) {
            merged[url] = local_ws[url];
        } else {
            const local_entry_time = getEntryLastUpdate(local_ws[url]);
            const server_entry_time = getEntryLastUpdate(merged[url]);
            if ((local_entry_time === null ? -Infinity : local_entry_time) >= (server_entry_time === null ? -Infinity : server_entry_time)) {
                merged[url] = local_ws[url];
            }
        }
    }
    return merged;
}

function getSyncNotes(websites, url) {
    const entry = websites !== undefined && websites !== null ? websites[url] : undefined;
    return entry && Array.isArray(entry["all-notes"]) ? entry["all-notes"].filter((note) => note && typeof note === "object") : [];
}

/**
 * Same note on two sides: same "note-id" (see js/note-identity.js) or, when one
 * of the two has no id, same content.
 */
function isSameSyncNote(a, b) {
    if (a["note-id"] && b["note-id"]) return a["note-id"] === b["note-id"];
    return getNoteFingerprint(a) === getNoteFingerprint(b);
}

/**
 * Compare two versions of the same note
 * @returns {number} - positive when "a" is newer than "b"
 */
function compareSyncNotes(a, b) {
    const moves = (Number(a["move-count"]) || 0) - (Number(b["move-count"]) || 0);
    //same content: only the moves tell them apart, and counting them doesn't depend on the clocks
    if (getNoteFingerprint(a) === getNoteFingerprint(b)) return moves;
    const time_a = Math.max(syncDateToTime(a["last-update"]), syncDateToTime(a["moved-at"]));
    const time_b = Math.max(syncDateToTime(b["last-update"]), syncDateToTime(b["moved-at"]));
    return time_a !== time_b ? time_a - time_b : moves;
}

/**
 * Merge two archives note by note. An archived note exists nowhere else, so
 * (unlike "websites") choosing a whole entry would lose the notes of the other.
 * @returns {object} - the merged archive
 */
function mergeArchives(localArchive, serverArchive) {
    const merged = mergeWebsitesDictByRecency(localArchive, serverArchive);
    for (let url in merged) {
        //the server comes first (also when the versions are equivalent): otherwise two
        //devices would keep on sending to each other their own order and their own copy
        const notes = getSyncNotes(serverArchive, url).slice();
        const already_matched = new Set();
        getSyncNotes(localArchive, url).forEach((local_note) => {
            let index = -1;
            for (let i = 0; i < notes.length; i++) {
                if (!already_matched.has(i) && isSameSyncNote(notes[i], local_note)) {
                    index = i;
                    break;
                }
            }
            if (index === -1) {
                already_matched.add(notes.length);
                notes.push(local_note);
            } else {
                already_matched.add(index);
                if (compareSyncNotes(local_note, notes[index]) > 0) notes[index] = local_note;
            }
        });
        merged[url] = Object.assign({}, merged[url], {"all-notes": notes});
    }
    return merged;
}

/**
 * Make a note which was moved on one side only exist once: in the place where
 * the newest of its versions is. "websites" and "archive" are changed in place.
 */
function reconcileArchive(websites, archive, local, server) {
    for (let url in archive) {
        const sides = [local, server];
        //a side which has the note both active (without an id) and archived has two different notes
        const knows = sides.map((side) => {
            const archived = getSyncNotes(side["websites-archive"], url);
            return (note) => archived.some((item) => isSameSyncNote(item, note));
        });
        const isSameActive = (active, archived, side) => isSameSyncNote(active, archived) && (!!active["note-id"] || !knows[side](archived));

        const websites_side = local["websites"] && websites[url] === local["websites"][url] ? 0 : 1;
        const kept = [];
        getSyncNotes(archive, url).forEach((archived) => {
            let newest = null;
            sides.forEach((side, index) => {
                getSyncNotes(side["websites"], url).forEach((active) => {
                    if (active["note-id"] && isSameActive(active, archived, index) && (newest === null || compareSyncNotes(active, newest) > 0)) newest = active;
                });
            });

            if (newest !== null && compareSyncNotes(newest, archived) > 0) {
                //moved out of the archive
                const notes = getSyncNotes(websites, url);
                if (!notes.some((active) => isSameSyncNote(active, newest))) {
                    websites[url] = Object.assign({}, websites[url] !== undefined ? websites[url] : archive[url], {"all-notes": notes.concat([newest])});
                }
                return;
            }

            //archived: the copy of the side which didn't know it must go
            kept.push(archived);
            if (websites[url] !== undefined) {
                const notes = getSyncNotes(websites, url);
                const remaining = notes.filter((active) => !isSameActive(active, archived, websites_side));
                if (remaining.length !== notes.length) {
                    if (remaining.length === 0) delete websites[url];
                    else websites[url] = Object.assign({}, websites[url], {"all-notes": remaining});
                }
            }
        });

        if (kept.length === 0) delete archive[url];
        else archive[url]["all-notes"] = kept;
    }
}

/**
 * Merge two registries of labels: a label is kept when it is on one side at
 * least, unless the newest recorded change (see "changes") is its deletion.
 */
function mergeLabelsRegistriesForSync(localReg, serverReg) {
    const result = {tags: [], folders: [], changes: {tags: {}, folders: {}}};
    ["tags", "folders"].forEach((kind) => {
        const normalize = (name) => kind === "tags" ? name.trim().toLowerCase() : name.trim();
        const names = new Set();
        const changes = new Map();
        [localReg, serverReg].forEach((reg) => {
            if (!reg || typeof reg !== "object") return;
            if (Array.isArray(reg[kind])) reg[kind].forEach((name) => {
                if (typeof name === "string" && name.trim()) names.add(normalize(name));
            });
            const side_changes = reg["changes"] && reg["changes"][kind];
            if (!side_changes || typeof side_changes !== "object") return;
            Object.keys(side_changes).forEach((name) => {
                const change = side_changes[name];
                if (!change || typeof change["at"] !== "string") return;
                const current = changes.get(name);
                if (current === undefined || syncDateToTime(change["at"]) > syncDateToTime(current["at"])) changes.set(name, {"at": change["at"], "deleted": change["deleted"] === true});
            });
        });
        //sorted: the same content must be written in the same way by every device
        Array.from(changes.keys()).sort().forEach((name) => {
            const change = changes.get(name);
            result["changes"][kind][name] = change;
            if (change["deleted"]) names.delete(name);
            else names.add(name);
        });
        result[kind] = Array.from(names).sort();
    });
    return result;
}

/**
 * Merge two snapshots without ever losing a note the user has not deleted:
 * - the notes the user has deleted on a device (see js/note-identity.js) are
 *   removed from both sides, unless the other side has a newer version;
 * - "websites" is merged key by key: the entry with the newest "last-update"
 *   wins and an entry present on one side only is always kept;
 * - "websites-archive" is merged note by note, then reconciled with "websites";
 * - the other sections are taken from the side with the newest "last-update";
 * - "last-update" becomes the newest of the two.
 * @param local {object} - the snapshot of this device
 * @param server {object} - the snapshot answered by the server
 * @returns {object} - the merged snapshot
 */
function mergeSnapshots(local, server) {
    if (local === undefined || local === null) return server;
    if (server === undefined || server === null) return local;

    const local_archive = local["websites-archive"];
    const server_archive = server["websites-archive"];
    const deleted = mergeDeletedNotes(local[DELETED_NOTES_KEY], server[DELETED_NOTES_KEY]);
    //copies: the original snapshots are still compared with the result
    [local, server] = [local, server].map((side) => {
        const copy = Object.assign({}, side);
        ["websites", "websites-archive"].forEach((key) => {
            if (copy[key] === undefined || copy[key] === null) return;
            copy[key] = migrateWebsites(JSON.parse(JSON.stringify(copy[key])));
            ensureNoteIds(copy[key]);
            applyDeletedNotes(copy[key], deleted);
        });
        return copy;
    });

    const local_time = syncDateToTime(local["last-update"]);
    const server_time = syncDateToTime(server["last-update"]);
    const newest = local_time >= server_time ? local : server;

    const websites = mergeWebsitesDictByRecency(local["websites"], server["websites"]);
    //the originals: when all the archived notes have been deleted, the archive must be emptied
    const hasArchive = [local_archive, server_archive].some((archive) => archive && Object.keys(archive).length > 0);
    const hasRegistry = local["labels-registry"] !== undefined || server["labels-registry"] !== undefined;

    const merged = {
        "notefox": newest["notefox"] !== undefined ? newest["notefox"] : local["notefox"],
        "settings": newest["settings"] !== undefined ? newest["settings"] : local["settings"],
        "websites": websites,
        "sticky-notes": newest["sticky-notes"] !== undefined ? newest["sticky-notes"] : local["sticky-notes"],
        "storage": local["storage"] !== undefined ? local["storage"] : newest["storage"],
        "last-update": local_time >= server_time ? local["last-update"] : server["last-update"]
    };
    if (hasArchive) {
        const archive = mergeArchives(local["websites-archive"], server["websites-archive"]);
        reconcileArchive(websites, archive, local, server);
        //written also when it becomes empty: it must replace the archive of this device
        merged["websites-archive"] = archive;
    }
    if (hasRegistry) {
        merged["labels-registry"] = mergeLabelsRegistriesForSync(local["labels-registry"], server["labels-registry"]);
    }
    if (Object.keys(deleted).length > 0) merged[DELETED_NOTES_KEY] = deleted;
    return merged;
}

/**
 * Compare two values by their content. Safari gives back the keys of the stored objects
 * in a random order, so comparing the JSON texts would find a difference every time
 * (and send the same notes to the server again and again).
 */
function isSameContent(a, b) {
    const sortKeys = (key, value) => value !== null && typeof value === "object" && !Array.isArray(value)
        ? Object.fromEntries(Object.keys(value).sort().map((name) => [name, value[name]])) : value;
    return JSON.stringify(a, sortKeys) === JSON.stringify(b, sortKeys);
}

/**
 * What a version of a note is: its content and how many times it has been moved
 */
function getNoteState(note) {
    //what somebody has written apart from the rest: the merge can date again a note which nobody has changed
    const text = hashNoteText(JSON.stringify([note["title"] || "", note["notes"] || ""]));
    return text + "@" + hashNoteText(getNoteFingerprint(note)) + ":" + (Number(note["move-count"]) || 0);
}

/**
 * The versions up to 5.0.0.5 don't give an id to the notes: they get it from their content, on
 * every device which receives them. One which is edited there comes back as if it were another one,
 * so here it is recognised from its text and it keeps one id, the one of the server if it has any:
 * otherwise it would exist twice.
 * @returns {{local: object, server: object, base: (object|null)}} - copies, where every note has an id
 */
function matchNotesWithoutId(local, server, base) {
    const deleted = mergeDeletedNotes(local[DELETED_NOTES_KEY], server[DELETED_NOTES_KEY]);
    const known = base !== null ? Object.assign({}, base) : null;
    const [mine, theirs] = [local, server].map((side) => {
        const copy = Object.assign({}, side);
        ["websites", "websites-archive"].forEach((store) => {
            if (copy[store]) copy[store] = migrateWebsites(JSON.parse(JSON.stringify(copy[store])));
        });
        return copy;
    });
    const getNotes = (side, url) => getSyncNotes(side["websites"], url).concat(getSyncNotes(side["websites-archive"], url));
    const getWords = (note) => new Set((note["notes"] || "").replace(/<[^>]*>|&[a-z]+;/gi, " ").toLowerCase().match(/[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}]|[\p{L}\p{N}]+/gu) || []);

    const withoutId = new Set();
    for (let url in theirs["websites"]) getSyncNotes(theirs["websites"], url).forEach((note) => !note["note-id"] && withoutId.add(note));
    [mine, theirs].forEach((side) => ["websites", "websites-archive"].forEach((store) => ensureNoteIds(side[store])));

    for (let url in theirs["websites"]) {
        const isFromContent = (note) => note["note-id"] === hashNoteText(url + "\n" + getNoteFingerprint(note));
        const isUnknown = (note, others) => !others.some((item) => item["note-id"] === note["note-id"]) && deleted[getDeletedNoteKey(url, note["note-id"])] === undefined;
        const here = getNotes(mine, url);
        const there = getNotes(theirs, url);
        //a note which was on the server and isn't there any more, without having been deleted
        let missing = here.filter((note) => isUnknown(note, there) && (known === null || known[getDeletedNoteKey(url, note["note-id"])] !== undefined));
        getSyncNotes(theirs["websites"], url).forEach((note) => {
            const key = getDeletedNoteKey(url, note["note-id"]);
            if (missing.length === 0 || !isUnknown(note, here) || (known !== null ? known[key] !== undefined : !withoutId.has(note))) return;
            const words = getWords(note);
            let best = null;
            let best_score = 0.75;
            missing.forEach((item) => {
                if (!withoutId.has(note) && !isFromContent(note) && !isFromContent(item)) return;
                const others = getWords(item);
                const score = Array.from(words).filter((word) => others.has(word)).length / Math.min(words.size, others.size);
                if (score >= best_score) [best, best_score] = [item, score];
            });
            if (best === null) return;
            missing = missing.filter((item) => item !== best);
            if (withoutId.has(note)) {
                note["note-id"] = best["note-id"];
            } else {
                known[key] = known[getDeletedNoteKey(url, best["note-id"])];
                best["note-id"] = note["note-id"];
            }
        });
    }
    return {local: mine, server: theirs, base: known};
}

/**
 * mergeSnapshots() takes a whole address from the device which changed it last: when two devices
 * have changed different notes of the same address, the ones of the other would be lost. Here they
 * are put back as a new edit, which also the previous versions accept.
 * A note which is missing on one side only has not been deleted (see js/note-identity.js).
 * @param local {object} - the snapshot of this device
 * @param server {object} - the snapshot answered by the server
 * @param base {object|null} - the notes of the last synchronisation, see getSyncBase()
 * @returns {object} - the merged snapshot
 */
function mergeWithBase(local, server, base = null) {
    if (local === undefined || local === null || server === undefined || server === null) return mergeSnapshots(local, server);

    ({local, server, base} = matchNotesWithoutId(local, server, base));
    const merged = mergeSnapshots(local, server);
    const websites = merged["websites"];
    const archive = merged["websites-archive"] || {};
    const isEmpty = (note) => ((note["title"] || "") + (note["notes"] || "")).replace(/<(?!img\b)[^>]*>|&nbsp;|\s/gi, "") === "" && !(Array.isArray(note["attachments"]) && note["attachments"].length > 0);
    const [here, there, archived_here, archived_there] = [local["websites"], server["websites"], local["websites-archive"], server["websites-archive"]].map((side) => {
        const copy = migrateWebsites(JSON.parse(JSON.stringify(side || {})));
        ensureNoteIds(copy);
        applyDeletedNotes(copy, merged[DELETED_NOTES_KEY] || {});
        const notes = new Map();
        for (let url in copy) getSyncNotes(copy, url).forEach((note) => notes.set(getDeletedNoteKey(url, note["note-id"]), {url: url, note: note, entry: copy[url]}));
        return notes;
    });

    new Set([...there.keys(), ...here.keys(), ...archived_there.keys(), ...archived_here.keys()]).forEach((key) => {
        const mine = here.get(key);
        const other = there.get(key);
        const in_archives = [archived_there.get(key), archived_here.get(key)];
        const {url, entry, note: {"note-id": id}} = other || mine || in_archives[0] || in_archives[1];
        const known = base !== null ? base[key] : undefined;
        const getText = (note) => getNoteState(note).split("@")[0];
        const isNew = (side) => side !== undefined && known !== undefined && getText(side.note) !== known.split("@")[0];

        const archived = getSyncNotes(archive, url).find((note) => note["note-id"] === id);
        if (archived !== undefined) {
            //archived on a device after its text had been changed on another one, which didn't know it
            const getContent = (note) => getNoteState(note).split(":")[0];
            let edited = undefined;
            //the text first: who has archived it can have changed the rest of the note, for example its colour
            if (!isNew({note: archived})) edited = [other, mine].concat(in_archives).find(isNew);
            if (edited === undefined && known !== undefined && getContent(archived) === known.split(":")[0]) edited = [other, mine].find((side) => side !== undefined && getContent(side.note) !== known.split(":")[0]);
            if (edited === undefined) return;
            const moves = {"moved-at": archived["moved-at"], "move-count": archived["move-count"]};
            archive[url]["all-notes"] = archive[url]["all-notes"].map((note) => note === archived ? Object.assign({}, edited.note, moves) : note);
            return;
        }

        if (other === undefined && mine === undefined) return;

        let best = (other || mine).note;
        if (mine !== undefined && other !== undefined) {
            //changed on one side only: that change is the good one, whatever the clocks of the devices say
            const [mine_changed, other_changed] = [mine, other].map((side) => known !== getNoteState(side.note));
            if (mine_changed && (!other_changed || compareSyncNotes(mine.note, other.note) > 0)) best = mine.note;
            //only one has another text than the last synchronisation: it is the new one, whatever the dates say
            if (isNew(mine) !== isNew(other)) best = (isNew(mine) ? mine : other).note;
        }
        //the new text is in the archive of a device, and the other one has only put the old one back in its address
        const written = isNew({note: best}) ? undefined : in_archives.find(isNew);
        if (written !== undefined) best = Object.assign({}, written.note, {"moved-at": best["moved-at"], "move-count": best["move-count"]});
        const notes = getSyncNotes(websites, url);
        const current = notes.find((note) => note["note-id"] === id);
        if (isEmpty(best) || (current !== undefined && getNoteState(current) === getNoteState(best))) return;
        if (current === undefined) {
            //the same text with another id, which its device doesn't have: it is already there
            const side = mine !== undefined && best === mine.note ? local : server;
            const own = getSyncNotes(side["websites"], url).concat(getSyncNotes(side["websites-archive"], url)).map((note) => note["note-id"]);
            if (notes.concat(getSyncNotes(archive, url)).some((note) => note["notes"] === best["notes"] && note["title"] === best["title"] && !own.includes(note["note-id"]))) return;
        }

        //newer than the whole address, otherwise the other devices would choose their own copy of it
        const time = Math.max(syncDateToTime(getDate()), syncDateToTime(best["last-update"]), (getEntryLastUpdate(websites[url]) || 0) + 1000);
        best = Object.assign({}, best, {"last-update": formatSyncDate(time)});
        websites[url] = Object.assign({}, websites[url] || entry, {"all-notes": current !== undefined ? notes.map((note) => note === current ? best : note) : notes.concat([best])});
        if (syncDateToTime(merged["last-update"]) < time) merged["last-update"] = best["last-update"];
    });
    return merged;
}

/**
 * Whether two snapshots say the same: neither the order of the fields (Chrome sorts them, Firefox
 * doesn't) nor the "notefox" section (the version of the device) count. Otherwise two devices would
 * go on sending the same notes to each other.
 */
function isSameSnapshot(a, b) {
    const normalize = (value) => {
        if (Array.isArray(value)) return value.map(normalize);
        if (value === null || typeof value !== "object") return value;
        const result = {};
        Object.keys(value).sort().forEach((key) => result[key] = normalize(value[key]));
        return result;
    };
    const [text_a, text_b] = [a, b].map((snapshot) => JSON.stringify(normalize(Object.assign({}, snapshot, {"notefox": undefined}))));
    return text_a === text_b;
}

/**
 * @param time {number} - milliseconds
 * @returns {string} - "YYYY-MM-DD HH:MM:SS", like getDate()
 */
function formatSyncDate(time) {
    const date = new Date(time);
    const two = (value) => String(value).padStart(2, "0");
    return date.getFullYear() + "-" + two(date.getMonth() + 1) + "-" + two(date.getDate()) + " " + two(date.getHours()) + ":" + two(date.getMinutes()) + ":" + two(date.getSeconds());
}

/**
 * The date sent with a snapshot is only informative, but the server refuses it when it is
 * missing (nothing has been written yet) or in the future
 */
function getSentDate(snapshot) {
    const now = syncDateToTime(getDate());
    return formatSyncDate(Math.min(syncDateToTime(snapshot["last-update"]) || now, now));
}

/**
 * Parse the "data" field of an answer of the API. It throws when the data can't be read: they must
 * never be taken for an empty account, which would be overwritten.
 * @param value {string|object|undefined|null}
 * @returns {object|null}
 */
function parseSnapshot(value) {
    if (value === undefined || value === null || value === "") return null;
    return typeof value === "object" ? value : JSON.parse(value);
}

/**
 * True when the server has data (its revision is over 0) and answers without them, for example because it
 * can't decrypt them. They must never be taken for an empty account: nothing is merged, learnt or sent, and
 * it is retried at the next synchronisation.
 * @param snapshot {object|null} - what the server gave
 * @param revision {number|null} - the revision of the server
 * @returns {boolean}
 */
function isUnreadableSnapshot(snapshot, revision) {
    return snapshot === null && revision !== null && revision > 0;
}

/**
 * Report a failing answer of the API
 * @param context {string} - where it happened
 * @param result {object} - the answer of the API
 * @returns {Promise<void>}
 */
async function handleSyncError(context, result) {
    if (needsKey(result.code)) {
        //the account has never completed a login through v2: nothing is overwritten
        await setSyncStatus(SYNC_STATUS_NEEDS_LOGIN, result.code);
        return;
    }

    if (isRateLimited(result.code)) {
        //back off: it is retried at the next scheduled synchronisation
        await setSyncStatus(SYNC_STATUS_FAILED, result.code);
        return;
    }

    await setSyncStatus(SYNC_STATUS_FAILED, result.code);

    if (!isNetworkFailure(result.code)) {
        console.error(`[sync-service.js::${context}] Error: `, result);
        //the session has expired: it's normal, and the person is told by check_user()
        if (!isAuthError(result.code)) onError("sync-service.js::" + context, JSON.stringify({code: result.code, description: result.description}));
    }
}

/**
 * Read the snapshot of the server and reconcile it with the local one
 * @returns {Promise<object|null>} - the answer of the API
 */
async function syncPull() {
    const account = await getSyncAccount();
    if (account === null) return null;

    if (sync_running) return null;
    sync_running = true;

    try {
        await setSyncStatus(SYNC_STATUS_SYNCING);

        const result = await apiDataGet(account["login-id"], account["token"]);

        if (result.code === 201) {
            //no data on the server yet, or not any more: send the local snapshot. The revision
            //this device knows would be refused forever
            await browser.storage.local.remove(["sync-revision", SYNC_BASE_KEY]);
            await syncPush(true);
            return result;
        }

        if (result.code !== 200 || result.data === null) {
            await handleSyncError("syncPull", result);
            return result;
        }

        const server_revision = result.data["revision"] !== undefined ? Number.parseInt(result.data["revision"], 10) : null;
        const server_snapshot = parseSnapshot(result.data["data"]);
        if (isUnreadableSnapshot(server_snapshot, server_revision)) {
            await setSyncStatus(SYNC_STATUS_FAILED);
            return result;
        }

        const state = await getSyncState();
        const local_snapshot = await buildLocalSnapshot();

        if (server_snapshot === null) {
            await setSyncRevision(server_revision);
            await syncPush(true);
            return result;
        }

        if (state.revision !== null && server_revision !== null && state.revision === server_revision) {
            //nothing new on the server: send the local changes, if any
            await setSyncRevision(server_revision);
            if (!isSameSnapshot(local_snapshot, server_snapshot)) {
                await syncPush(true);
            } else {
                await setSynced(local_snapshot);
            }
            return result;
        }

        //the server has something this device has never seen: merge, never choose
        const merged = mergeWithBase(local_snapshot, server_snapshot, await getSyncBase());
        await applySnapshot(merged);
        await setSyncRevision(server_revision);
        await setSyncBase(server_snapshot);

        if (!isSameSnapshot(merged, server_snapshot)) {
            //the merge added something: it must be sent back
            await syncPush(true);
        } else {
            await setSynced(merged);
        }

        syncUpdateFromServer();

        return result;
    } catch (e) {
        console.error("[sync-service.js::syncPull] ", e);
        onError("sync-service.js::syncPull", e.message);
        await setSyncStatus(SYNC_STATUS_FAILED);
        return null;
    } finally {
        sync_running = false;
    }
}

/**
 * Send the local snapshot to the server with the revision this device owns
 * @param already_running {boolean} - true when it is called by syncPull()
 * @returns {Promise<object|null>} - the answer of the API
 */
async function syncPush(already_running = false) {
    const account = await getSyncAccount();
    if (account === null) return null;

    if (!already_running) {
        if (sync_running) return null;
        sync_running = true;
    }

    try {
        if (!already_running) await setSyncStatus(SYNC_STATUS_SYNCING);

        const snapshot = await buildLocalSnapshot();
        const state = await getSyncState();

        //0: this device has never seen what the server has. Without it the server accepts the write over any data
        const revision = state.revision !== null ? state.revision : 0;
        const result = await apiDataInsert(account["login-id"], account["token"], getSentDate(snapshot), JSON.stringify(snapshot), revision);

        if (result.code === 200) {
            if (result.data !== null && result.data !== undefined) await setSyncRevision(result.data["revision"]);
            await setSynced(snapshot);
            return result;
        }

        if (isConflict(result.code)) {
            return await resolveSyncConflict(account, result.data, 0);
        }

        await handleSyncError("syncPush", result);
        return result;
    } catch (e) {
        console.error("[sync-service.js::syncPush] ", e);
        onError("sync-service.js::syncPush", e.message);
        await setSyncStatus(SYNC_STATUS_FAILED);
        return null;
    } finally {
        if (!already_running) sync_running = false;
    }
}

/**
 * Resolve a revision conflict: merge the snapshot of the server with the local
 * one, apply it locally and send it again once with the revision of the answer
 * @param account - the stored session
 * @param conflict - the "data" of the 409 answer ({revision, data})
 * @param attempt {number} - 0 for the first try, the cycle aborts after that
 * @returns {Promise<object|null>}
 */
async function resolveSyncConflict(account, conflict, attempt = 0) {
    if (conflict === undefined || conflict === null) {
        await setSyncStatus(SYNC_STATUS_CONFLICT, API_CODE_CONFLICT);
        return null;
    }

    const server_snapshot = parseSnapshot(conflict["data"]);
    const revision = conflict["revision"] !== undefined ? Number.parseInt(conflict["revision"], 10) : null;
    if (isUnreadableSnapshot(server_snapshot, revision)) {
        await setSyncStatus(SYNC_STATUS_FAILED);
        return null;
    }

    const local_snapshot = await buildLocalSnapshot();
    const merged = mergeWithBase(local_snapshot, server_snapshot, await getSyncBase());

    await applySnapshot(merged);
    await setSyncRevision(revision);
    if (server_snapshot !== null) await setSyncBase(server_snapshot);
    syncUpdateFromServer();

    if (attempt > 0) {
        //a second conflict in a row: it is retried at the next scheduled tick
        await setSyncStatus(SYNC_STATUS_CONFLICT, API_CODE_CONFLICT);
        return null;
    }

    const result = await apiDataInsert(account["login-id"], account["token"], getSentDate(merged), JSON.stringify(merged), revision);

    if (result.code === 200) {
        if (result.data !== null && result.data !== undefined) await setSyncRevision(result.data["revision"]);
        await setSynced(merged);
        return result;
    }

    if (isConflict(result.code)) {
        return await resolveSyncConflict(account, result.data, attempt + 1);
    }

    await handleSyncError("resolveSyncConflict", result);
    return result;
}

/**
 * The notes of an old snapshot as if they had been written now. The devices merge their notes with
 * the ones of the server, so replacing them is not enough: the notes the old version doesn't have
 * must be recorded as deleted, and the ones it brings back must be newer than what replaced them.
 * The settings and the sticky notes stay as they are.
 * @param current {object} - the snapshot of this device
 * @param old {object} - the snapshot to go back to
 * @returns {object} - what has to be written
 */
function prepareRestoredSnapshot(current, old) {
    const now = getDate();
    const stores = ["websites", "websites-archive"];
    const deleted = Object.assign({}, current[DELETED_NOTES_KEY]);
    const content = (note) => JSON.stringify(Object.assign({}, note, {"note-id": undefined, "moved-at": undefined, "move-count": undefined}));
    const existing = new Map();
    const addresses = new Set();
    stores.forEach((store) => {
        for (let url in current[store] || {}) {
            addresses.add(url);
            getSyncNotes(current[store], url).forEach((note) => existing.set(getDeletedNoteKey(url, note["note-id"]), {store: store, note: note}));
        }
    });

    const restored = {"last-update": now};
    stores.forEach((store) => {
        const websites = migrateWebsites(JSON.parse(JSON.stringify(old[store] || {})));
        ensureNoteIds(websites);
        for (let url in websites) {
            getSyncNotes(websites, url).forEach((note) => {
                const key = getDeletedNoteKey(url, note["note-id"]);
                const found = existing.get(key);
                const record = deleted[key];
                existing.delete(key);
                delete deleted[key];
                if (found && found.store === store && content(found.note) === content(note)) {
                    Object.assign(note, found.note); //it is the same: nothing to say to the other devices
                    return;
                }
                const moves = Math.max(Number(note["move-count"]) || 0, found ? Number(found.note["move-count"]) || 0 : 0, record ? Number(record["moves"]) || 0 : 0);
                if (record || (found && found.store !== store)) {
                    note["moved-at"] = now;
                    note["move-count"] = moves + 1;
                } else if (moves > 0) {
                    note["move-count"] = moves;
                }
                //the other devices keep the newest version of an address, with all its notes
                if (record || addresses.has(url)) note["last-update"] = now;
            });
        }
        restored[store] = websites;
    });
    existing.forEach(({note}, key) => {
        deleted[key] = {"version": note["last-update"] || "", "moves": Number(note["move-count"]) || 0, "at": now};
    });
    restored[DELETED_NOTES_KEY] = pruneDeletedNotes(deleted);
    if (current["labels-registry"] !== undefined || old["labels-registry"] !== undefined) {
        restored["labels-registry"] = mergeLabelsRegistriesForSync(current["labels-registry"], old["labels-registry"]);
    }
    return restored;
}

/**
 * Apply a snapshot coming from the synchronisation history and send it as a
 * normal insert
 * @param snapshot {object} - the snapshot to be restored
 * @returns {Promise<object|null>}
 */
async function syncRestoreSnapshot(snapshot) {
    if (snapshot === undefined || snapshot === null) return null;
    await applySnapshot(prepareRestoredSnapshot(await buildLocalSnapshot(), snapshot));
    syncUpdateFromServer();
    return await syncPush();
}
