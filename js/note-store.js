/**
 * How the pages of the add-on change the saved notes: one operation at a time, always starting
 * from what is saved at that moment, with the possibility to go back after a deletion.
 *
 * "store" is "websites" (the notes) or "websites-archive" (the archive).
 */

let saveQueue = Promise.resolve();

/**
 * One operation at a time, so that two close changes can't overwrite each other
 */
function queueSave(operation) {
    saveQueue = saveQueue.then(operation).catch((e) => {
        console.error("[note-store.js::queueSave] ", e);
        onError("note-store.js::queueSave", e.message);
    });
    return saveQueue;
}

/**
 * The notes of a store, all of them with their id
 */
async function readNoteStore(store = "websites") {
    const result = await sync_local.get(store);
    const websites = result[store] || {};
    migrateWebsites(websites);
    ensureNoteIds(websites);
    return websites;
}

/**
 * @param stores {Object} - {"websites": …, "websites-archive": …}, one of them or both
 */
async function writeNoteStores(stores) {
    await sync_local.set(Object.assign({}, stores, {"last-update": getDate()}));
    sendMessageUpdateToBackground();
}

function sendMessageUpdateToBackground() {
    browser.runtime.sendMessage({"updated": true}).catch(() => {
    });
}

function findNote(websites, url, noteId) {
    const entry = websites[url];
    return entry && Array.isArray(entry["all-notes"]) ? entry["all-notes"].find((note) => note["note-id"] === noteId) : undefined;
}

/**
 * Change some notes in the same way. The date of a note changes only if the note does.
 * @param items {{url: string, id: string}[]}
 * @param change {function(Object)}
 */
function changeNotes(store, items, change) {
    return queueSave(async () => {
        const websites = await readNoteStore(store);
        let changed = 0;
        items.forEach((item) => {
            const note = findNote(websites, item.url, item.id);
            if (note === undefined) return;
            const before = JSON.stringify(note);
            change(note);
            if (JSON.stringify(note) === before) return;
            note["last-update"] = getChangeDate(websites[item.url]);
            changed++;
        });
        if (changed > 0) await writeNoteStores({[store]: websites});
    });
}

function setNoteLabel(note, name, add) {
    const others = getNoteLabels(note).filter((label) => label.toLowerCase() !== name.toLowerCase());
    note["tags-text"] = add ? others.concat([name]) : others;
}

/**
 * Take some notes away from their store: to the other one (archive and back) or for ever
 * @returns {Promise<Object>} - what putNotesBack() needs
 */
async function takeNotesAway(store, items, move) {
    const removed = {store: store, move: move, notes: []};
    await queueSave(async () => {
        const websites = await readNoteStore(store);
        const indexes = new Map();
        items.forEach((item) => {
            const entry = websites[item.url];
            const index = entry && Array.isArray(entry["all-notes"]) ? entry["all-notes"].findIndex((note) => note["note-id"] === item.id) : -1;
            if (index === -1) return;
            if (!indexes.has(item.url)) indexes.set(item.url, []);
            indexes.get(item.url).push(index);
        });
        if (indexes.size === 0) return;
        indexes.forEach((list, url) => {
            const entry = websites[url];
            list.sort((a, b) => a - b).forEach((index) => removed.notes.push({
                url: url, index: index, entry: Object.assign({}, entry, {"all-notes": []}), note: cloneNoteData(entry["all-notes"][index])
            }));
        });
        if (move) {
            const other = store === "websites" ? "websites-archive" : "websites";
            const keys = new Set(removed.notes.map((item) => item.url + "\u0000" + item.index));
            const moved = moveSelectedNotesBetweenStores(websites, await readNoteStore(other), keys);
            await writeNoteStores({[store]: moved.source, [other]: moved.target});
            return;
        }
        await recordDeletedNotes(Array.from(indexes, ([url, list]) => ({url: url, notes: websites[url]["all-notes"], indexes: list})));
        indexes.forEach((list, url) => {
            websites[url]["all-notes"] = websites[url]["all-notes"].filter((note, index) => !list.includes(index));
            if (websites[url]["all-notes"].length === 0) delete websites[url];
        });
        await writeNoteStores({[store]: websites});
    });
    return removed;
}

function putNotesBack(removed) {
    return queueSave(async () => {
        const websites = await readNoteStore(removed.store);
        const stores = {[removed.store]: websites};
        const otherName = removed.store === "websites" ? "websites-archive" : "websites";
        const other = removed.move ? await readNoteStore(otherName) : null;
        removed.notes.forEach((item) => {
            //"moved" after its deletion: this version wins on all the devices, without a new date
            const note = markNoteAsMoved(cloneNoteData(item.note));
            const same = other !== null ? findNote(other, item.url, note["note-id"]) : undefined;
            if (same !== undefined) {
                note["move-count"] = (Number(same["move-count"]) || 0) + 1;
                other[item.url]["all-notes"] = other[item.url]["all-notes"].filter((candidate) => candidate !== same);
                if (other[item.url]["all-notes"].length === 0) delete other[item.url];
            }
            if (websites[item.url] === undefined) websites[item.url] = Object.assign({}, item.entry, {"all-notes": []});
            const notes = websites[item.url]["all-notes"];
            if (!notes.some((candidate) => candidate["note-id"] === note["note-id"])) notes.splice(item.index, 0, note);
        });
        if (other !== null) stores[otherName] = other;
        else await forgetDeletedNotes(removed.notes.map((item) => ({url: item.url, id: item.note["note-id"]})));
        await writeNoteStores(stores);
    });
}

/**
 * All the notes of an address go to another one, after the ones which are already there
 * @param target {{url: string, type: number, domain: string}}
 * @returns {Promise<Object>} - what moveNotesBack() needs
 */
async function moveNotesToAddress(store, url, target) {
    const moved = {store: store, url: url, target: target, entry: null, notes: []};
    if (url === target.url) return moved;
    await queueSave(async () => {
        const websites = await readNoteStore(store);
        const entry = websites[url];
        if (entry === undefined || !Array.isArray(entry["all-notes"]) || entry["all-notes"].length === 0) return;
        const others = await readNoteStore(store === "websites" ? "websites-archive" : "websites");
        const there = websites[target.url];
        const used = new Set([there, others[target.url]].flatMap((place) => place ? place["all-notes"].map((note) => note["note-id"]) : []));
        //between two copies of an address the newest one is kept by the 5.1: here there is something new
        const date = there !== undefined ? getDateAfter(Math.max(noteDateToTime(getChangeDate(there)), noteDateToTime(getChangeDate(entry)))) : null;
        moved.entry = Object.assign({}, entry, {"all-notes": []});
        moved.notes = entry["all-notes"].map((note) => {
            const after = markNoteAsMoved(cloneNoteData(note));
            if (used.has(after["note-id"])) renewNoteIdentity(after);
            if (date !== null) after["last-update"] = date;
            return {before: cloneNoteData(note), after: after};
        });
        await recordDeletedNotes([{url: url, notes: entry["all-notes"]}]);
        delete websites[url];
        websites[target.url] = there !== undefined ? there : Object.assign({}, entry, {"type": target.type, "domain": target.domain, "all-notes": []});
        websites[target.url]["all-notes"] = websites[target.url]["all-notes"].concat(moved.notes.map((note) => cloneNoteData(note.after)));
        await forgetDeletedNotes(moved.notes.map((note) => ({url: target.url, id: note.after["note-id"]})));
        await writeNoteStores({[store]: websites});
    });
    return moved;
}

/**
 * The notes go back to their address, as they were. The ones changed in the meantime keep the change, and the ones which
 * aren't there any more (deleted, archived, moved again) aren't touched
 */
function moveNotesBack(moved) {
    return queueSave(async () => {
        const websites = await readNoteStore(moved.store);
        const {url, target} = moved;
        const back = moved.notes.map((note, index) => ({index: index, before: note.before, after: note.after, current: findNote(websites, target.url, note.after["note-id"])}))
            .filter((note) => note.current !== undefined);
        if (back.length === 0) return;
        const there = websites[target.url]["all-notes"];
        await recordDeletedNotes([{url: target.url, notes: there, indexes: back.map((note) => there.indexOf(note.current))}]);
        websites[target.url]["all-notes"] = there.filter((note) => !back.some((other) => other.current === note));
        if (websites[target.url]["all-notes"].length === 0) delete websites[target.url];
        //a new note was written there in the meantime
        const date = websites[url] !== undefined ? getChangeDate(websites[url]) : null;
        if (date === null) websites[url] = Object.assign({}, moved.entry, {"all-notes": []});
        back.forEach((note) => {
            const isSame = getNoteContent(note.current) === getNoteContent(note.after);
            const result = cloneNoteData(isSame ? note.before : note.current);
            result["note-id"] = note.before["note-id"];
            result["move-count"] = Math.max(Number(note.before["move-count"]) || 0, Number(note.current["move-count"]) || 0) + 1;
            result["moved-at"] = getDate();
            if (date !== null) result["last-update"] = date;
            websites[url]["all-notes"].splice(note.index, 0, result);
        });
        await forgetDeletedNotes(back.map((note) => ({url: url, id: note.before["note-id"]})));
        await writeNoteStores({[moved.store]: websites});
    });
}

/**
 * Everything of a note, always in the same order
 */
function getNoteContent(note) {
    return JSON.stringify(Object.keys(note).sort().map((field) => [field, note[field]]));
}

/**
 * The notes are back: they aren't deleted any more
 * @param items {{url: string, id: string}[]}
 */
async function forgetDeletedNotes(items) {
    const result = await sync_local.get(DELETED_NOTES_KEY);
    const deleted = Object.assign({}, result[DELETED_NOTES_KEY]);
    items.forEach((item) => delete deleted[getDeletedNoteKey(item.url, item.id)]);
    await sync_local.set({[DELETED_NOTES_KEY]: deleted});
}

/* ---------- Settings ---------- */

/**
 * The settings used to show and to write the notes, with their default values
 */
function getSettingsWithDefaults(saved) {
    const settings = Object.assign({
        "open-default": "page",
        "open-first-available-note": true,
        "consider-parameters": false,
        "consider-sections": false,
        "advanced-managing": true,
        "html-text-formatting": true,
        "disable-word-wrap": false,
        "spellcheck-detection": false,
        "open-links-only-with-ctrl": true,
        "check-with-all-supported-protocols": false,
        "disable-confirmation-popup": false,
        "save-page-content": false,
        "search-page-content": false,
        "context-menu-create-note": false,
        "show-title-textbox": false,
        "notes-background-follow-tag-colour": false,
        "allow-resize-popup": false,
        "multiple-notes-per-type": false,
        "expand-all-websites": true,
        "show-fullscreen-button-in-all-notes": false, //only for the 5.1 on the other devices
        "theme": "light",
        "font-family": "Merienda",
        "text-size": "standard",
        "undo-redo": true,
        "bold-italic-underline-strikethrough": true,
        "link": true,
        "spellcheck": true,
        "superscript-subscript": false,
        "small-big": false,
        "bar-text-colour": true,
        "bar-highlighter": true,
        "bar-headings": true,
        "bar-ul-list": true,
        "bar-ol-list": true,
        "bar-code-block": true,
        "bar-clear-formatting": true,
        "headers": false, //this one and the next four only for the 5.1 on the other devices
        "highlighter": false,
        "code-block": false,
        "clear-formatting": false,
        "lists": false,
        "sticky-theme": "yellow",
        "default-sticky-size": "medium",
        "default-sticky-transparency": 20,
        "default-sticky-pinned": false,
        "immersive-sticky-notes": true,
        "show-sticky-watermark": true,
        "check-green-icon-global": true,
        "check-green-icon-domain": true,
        "check-green-icon-page": true,
        "check-green-icon-subdomain": true,
        "change-icon-color-based-on-tag-colour": false,
        "show-icon-badge": false,
        "default-tag-colour-domain": "none",
        "default-tag-colour-page": "none",
        "sending-error-logs-automatically": false,
        "send-telemetry": false
    }, saved);
    settings["open-notes-priority"] = normalizeOpenNotesPriority(settings);
    if (!supportedFontFamily.includes(settings["font-family"])) settings["font-family"] = "Merienda";
    if (!supportedTextSize.includes(settings["text-size"])) settings["text-size"] = "standard";
    return settings;
}

/**
 * Only the changed values are written: the defaults stay out of the saved settings
 */
async function changeSettings(changes) {
    const result = await sync_local.get("settings");
    await sync_local.set({"settings": Object.assign({}, result["settings"], changes), "last-update": getDate()});
    sendMessageUpdateToBackground();
}

/**
 * Font and size chosen for the text of the notes
 */
function applyNoteTextSettings(settings) {
    document.documentElement.style.setProperty("--note-font", `"${settings["font-family"]}"`);
    document.documentElement.style.setProperty("--note-size", `calc(16px * ${parseFloat(textSizeValues[settings["text-size"]])})`);
}
