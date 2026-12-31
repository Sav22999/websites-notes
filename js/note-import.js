/**
 * The import of a file of Notefox: it is read, what it contains is shown and nothing changes until
 * the user says so. The notes which are different can be compared one by one.
 */

const IMPORT_ARCHIVE_PREFIX = "archive\u0000";

function getNoteName(note) {
    if (!note) return "";
    const title = getNoteTitleAndText(note).title;
    return title.length > 80 ? title.substring(0, 80) + "…" : title;
}

/**
 * @param text {string} - the content of the file
 * @returns {{websites: Object, archive: Object, registry: (Object|null), settings: (Object|null), sticky: (Object|null), attachments: *, version: (string|null), date: (string|null)}}
 * It throws an error when it isn't an export of Notefox
 */
function readImport(text) {
    const data = JSON.parse(text);
    const isObject = (value) => value !== null && typeof value === "object" && !Array.isArray(value);
    if (!isObject(data)) throw new Error("The content is not an export of Notefox");
    const version = isObject(data["notefox"]) && data["notefox"]["version"] !== undefined ? String(data["notefox"]["version"]) : null;
    //before Notefox 2.0 the file was the list of the notes, without anything around
    const websites = data["notefox"] === undefined ? data : data["websites"] || {};
    if (!isObject(websites)) throw new Error("The notes can't be read");
    if (data["notefox"] === undefined && !Object.keys(websites).some((url) => isObject(websites[url]) && (websites[url]["notes"] !== undefined || websites[url]["all-notes"] !== undefined))) {
        throw new Error("There are no notes of Notefox");
    }

    let settings = null;
    if (version !== null && isObject(data["settings"])) {
        settings = cloneNoteData(data["settings"]);
        Object.keys(settings).forEach((name) => {
            if (settings[name] === "yes") settings[name] = true;
            else if (settings[name] === "no") settings[name] = false;
        });
    }
    let sticky = null;
    if (isObject(data["sticky-notes"])) {
        sticky = {
            "sticky-notes-coords": data["sticky-notes"].coords || {x: "20px", y: "20px"},
            "sticky-notes-sizes": data["sticky-notes"].sizes || {w: "300px", h: "300px"},
            "sticky-notes-opacity": data["sticky-notes"].opacity || {value: 0.7}
        };
    }
    const known = data["notefox"] !== undefined;
    return {
        websites: websites, archive: known && isObject(data["websites-archive"]) ? data["websites-archive"] : {}, registry: known && isObject(data["labels-registry"]) ? data["labels-registry"] : null,
        settings: settings, sticky: sticky, attachments: data["attachments"], version: version, date: typeof data["last-update"] === "string" ? data["last-update"] : null
    };
}

/**
 * What the file has and this browser doesn't, or has in another version
 */
async function compareImport(data) {
    const existing = await sync_local.get(["websites", "websites-archive"]);
    const websites = existing["websites"] || {};
    const archive = existing["websites-archive"] || {};
    //a note which is already here, only on the other side of the archive, is not a new note
    const active = removeNotesFoundIn(data.websites, archive);
    const archived = removeNotesFoundIn(data.archive, websites);
    const inActive = detectImportConflicts(websites, active.websites);
    const inArchive = detectImportConflicts(archive, archived.websites);
    return {
        source: JSON.stringify(existing), websites: websites, archive: archive, activeToImport: active.websites, archiveToImport: archived.websites,
        conflicts: inActive.conflicts.map((conflict) => Object.assign({key: conflict.conflictKey, archived: false}, conflict))
            .concat(inArchive.conflicts.map((conflict) => Object.assign({key: IMPORT_ARCHIVE_PREFIX + conflict.conflictKey, archived: true}, conflict))),
        added: inActive.newNotesCount + inArchive.newNotesCount,
        identical: inActive.identicalCount + inArchive.identicalCount + active.removedCount + archived.removedCount
    };
}

function isImportedNewer(conflict) {
    return noteDateToTime(conflict.importedNote["last-update"]) > noteDateToTime(conflict.existingNote["last-update"]);
}

/**
 * @param choices {Map<string, string>} - "overwrite", "skip" or "merge" for the key of each conflict
 */
function applyImport(data, comparison, choices, withSettings) {
    return queueSave(async () => {
        const result = await sync_local.get(["labels-registry", "settings"]);
        const [forActive, forArchive] = [new Map(), new Map()];
        choices.forEach((action, key) => key.startsWith(IMPORT_ARCHIVE_PREFIX) ? forArchive.set(key.substring(IMPORT_ARCHIVE_PREFIX.length), action) : forActive.set(key, action));
        const active = applyImportWithResolutions(comparison.websites, comparison.activeToImport, forActive, "skip");
        const archive = applyImportWithResolutions(comparison.archive, comparison.archiveToImport, forArchive, "skip");
        const registry = normalizeLabelsRegistry(result["labels-registry"]);
        const changes = {
            "websites": active.websites, "websites-archive": archive.websites, "last-update": getDate(),
            "labels-registry": data.registry !== null ? addLabelsToRegistry(registry, normalizeLabelsRegistry(data.registry)) : registry
        };
        if (withSettings) {
            //the server of the account is a choice of this browser, never of a file
            const settings = Object.assign({}, data.settings);
            delete settings["api-endpoint"];
            if (result["settings"] && result["settings"]["api-endpoint"] !== undefined) settings["api-endpoint"] = result["settings"]["api-endpoint"];
            changes["settings"] = settings;
            if (data.sticky !== null) Object.assign(changes, data.sticky);
        }
        await importAttachmentImages(data.attachments);
        await sync_local.set(changes);
        sendMessageUpdateToBackground();
        const stats = {};
        ["imported", "overwritten", "skipped", "merged"].forEach((name) => stats[name] = active.stats[name] + archive.stats[name]);
        return stats;
    });
}

function addLabelsToRegistry(registry, imported) {
    imported.tags.forEach((name) => addLabelToRegistry(registry, "tag", name));
    imported.folders.forEach((name) => addLabelToRegistry(registry, "folder", name));
    return registry;
}

/* ---------- Dialogs ---------- */

/**
 * @param options.telemetry {function(string)}
 * @param options.onimported {function}
 */
function openImportDialog(options, error = null) {
    const input = uiEl("input", {type: "file", accept: ".json,application/json,text/plain", class: "ui-hidden-text", tabindex: "-1", "aria-hidden": "true"});
    const choose = uiButton(getString(error === null ? "import-choose-button" : "import-choose-other-button"), {kind: "", onclick: () => input.click()});
    const area = uiEl("div", {class: "import-area"}, uiIcon("import", 40), uiEl("strong", {text: getString("import-drop-title")}), choose, uiEl("small", {text: getString("import-file-text")}), input);
    const read = async (file) => {
        if (!file) return;
        const text = await file.text().catch(() => "");
        next(text, file.name);
    };
    const next = (text, name) => {
        dialog.close();
        openImportPreview(options, text, name);
    };
    input.addEventListener("change", () => read(input.files[0]));
    area.addEventListener("dragover", (event) => {
        event.preventDefault();
        area.classList.add("drop");
    });
    area.addEventListener("dragleave", () => area.classList.remove("drop"));
    area.addEventListener("drop", (event) => {
        event.preventDefault();
        area.classList.remove("drop");
        const file = event.dataTransfer.files[0];
        if (file) read(file);
        else if (event.dataTransfer.getData("text/plain")) next(event.dataTransfer.getData("text/plain"), null);
    });

    const body = [];
    if (error !== null) {
        body.push(uiNotice({kind: "danger", title: getString("import-error-title"), text: getString("import-error-text")}),
            uiEl("details", {class: "import-details"}, uiEl("summary", {text: getString("technical-details-label")}), uiEl("code", {text: error})));
    }
    body.push(area, uiEl("p", {text: getString("import-preview-text")}));
    const dialog = uiDialog({
        title: getString("import-title"), width: 520, body: body, focus: choose,
        first: {label: getString("paste-text-button"), kind: "plain", icon: "copy", onclick: () => {
            dialog.close();
            openImportText(options, next);
        }},
        actions: [{label: getString("cancel-button")}]
    });
    if (error === null) options.telemetry("import-open");
}

function openImportText(options) {
    const text = uiEl("textarea", {class: "ui-textarea", rows: "10", spellcheck: "false", "aria-label": getString("import-text-label"), placeholder: getString("import-text-placeholder")});
    text.addEventListener("input", () => dialog.submit.disabled = text.value.trim() === "");
    const dialog = uiDialog({
        title: getString("import-title"), width: 520, body: [getString("import-text-text"), text], back: () => {
            dialog.close();
            openImportDialog(options);
        },
        actions: [{label: getString("cancel-button")}, {label: getString("continue-button"), kind: "", disabled: true, onclick: () => {
            dialog.close();
            openImportPreview(options, text.value, null);
        }}]
    });
}

async function openImportPreview(options, text, name) {
    let data;
    let comparison;
    try {
        data = readImport(text);
        comparison = await compareImport(data);
    } catch (e) {
        openImportDialog(options, e.message);
        return;
    }
    let choice = "newest";
    const choices = new Map();
    const different = comparison.conflicts.length;
    const count = (value, key, important = false) => uiEl("div", {class: "import-count" + (important && value > 0 ? " important" : "")}, uiEl("strong", {text: String(value)}), uiEl("span", {text: getPlural(key, value)}));
    const about = [data.date !== null ? getString("import-exported-text").replace("{{date}}", datetimeToDisplay(correctDatetime(data.date), "auto", false)) : null, data.version !== null ? "Notefox " + data.version : null, getPlural("notes", countNotes(migrateWebsites(cloneNoteData(data.websites)), migrateWebsites(cloneNoteData(data.archive))))];
    const old = data.version === null || checkTwoVersions(data.version, "3.3.1.8") === "<";

    const decide = different === 0 ? null : uiChoices({
        name: "import-different", title: getPlural("import-for-different", different), value: choice, onchange: (value) => {
            choice = value;
            showButton();
        },
        items: [
            {value: "newest", title: getString("import-newest-title"), text: getString("import-newest-text")},
            {value: "merge", title: getString("import-merge-title"), text: getString("import-merge-text")},
            {value: "choose", title: getString("import-choose-title"), text: getString("import-choose-text")}
        ]
    });
    const settings = data.settings === null ? null : uiCheckbox(getString("import-settings-label"), false);
    const showButton = () => dialog.submit.lastChild.textContent = getString(choice === "choose" ? "compare-button" : "import-button");
    const dialog = uiDialog({
        title: getString("import-title"), width: 520,
        body: [
            uiEl("div", {class: "export-file"}, uiIcon("file", 24), uiEl("span", {class: "ui-grow"}, uiEl("strong", {text: name || getString("import-pasted-label")}), uiEl("small", {class: "ui-muted", text: about.filter(Boolean).join(", ")})),
                uiButton(getString("import-change-button"), {onclick: () => {
                    dialog.close();
                    openImportDialog(options);
                }})),
            old ? uiNotice({kind: "warning", title: getString("import-old-title"), text: getString("import-old-text")}) : null,
            uiEl("div", {class: "import-counts"}, count(comparison.added, "import-new"), count(different, "import-different", true), count(comparison.identical, "import-identical")),
            decide, settings
        ].filter(Boolean),
        actions: [{label: getString("cancel-button")}, {label: getString("import-button"), kind: "", onclick: () => {
            const withSettings = settings !== null && settings.input.checked;
            if (choice === "choose") {
                dialog.close();
                openImportComparison(comparison.conflicts, choices, () => finish(withSettings), () => openImportPreview(options, text, name));
                return;
            }
            comparison.conflicts.forEach((conflict) => choices.set(conflict.key, choice === "merge" ? "merge" : isImportedNewer(conflict) ? "overwrite" : "skip"));
            dialog.close();
            finish(withSettings);
        }}]
    });

    const finish = async (withSettings) => {
        const current = await sync_local.get(["websites", "websites-archive"]);
        if (JSON.stringify(current) !== comparison.source) {
            //the notes have been changed in the meantime: the choices are about notes which aren't there any more
            uiToast({kind: "warning", title: getString("import-changed-title"), text: getString("import-changed-text")});
            openImportPreview(options, text, name);
            return;
        }
        try {
            const stats = await applyImport(data, comparison, choices, withSettings);
            options.telemetry("import-now-all-notes-button-clicked");
            options.onimported();
            openImportSummary(stats, comparison.identical, withSettings);
        } catch (e) {
            console.error("[note-import.js::finish]", e);
            onError("note-import.js::finish", e.message);
            openImportDialog(options, e.message);
        }
    };
}

function openImportSummary(stats, identical, withSettings) {
    const rows = [["import-summary-updated", stats.overwritten], ["import-summary-joined", stats.merged], ["import-summary-kept", stats.skipped], ["import-summary-same", identical]].filter(([, value]) => value > 0);
    const list = uiEl("dl", {class: "import-summary"}, rows.map(([key, value]) => uiEl("div", {}, uiEl("dt", {text: getString(key)}), uiEl("dd", {text: String(value)}))),
        uiEl("div", {}, uiEl("dt", {text: getString("settings-button")}), uiEl("dd", {text: getString(withSettings ? "import-settings-done" : "import-settings-not")})));
    uiDialog({
        title: getString("import-done-title"), width: 440, body: [uiNotice({kind: "success", title: getPlural("import-added", stats.imported)}), list],
        actions: [{label: getString("close-button")}, {label: getString("see-notes-button"), kind: "", onclick: () => location.href = "../all-notes/index.html"}]
    });
}

/* ---------- Comparison ---------- */

function createImportText(parts, line = "div") {
    return uiEl(line, {}, parts.map((part) => part.changed && part.text.trim() !== "" ? uiEl("mark", {text: part.text}) : part.text));
}

/**
 * The two texts, with what is only in one of them highlighted
 * @returns {[Node[], Node[]]} - the lines of the note which is here and of the one of the file
 */
function getImportLines(existing, imported) {
    const differences = computeLineDiff(htmlToDiffLines(existing["notes"] || ""), htmlToDiffLines(imported["notes"] || ""));
    const left = [], right = [];
    for (let i = 0; i < differences.length;) {
        if (differences[i].type === "equal") {
            left.push(createImportText([{text: differences[i].text, changed: false}]));
            right.push(createImportText([{text: differences[i].text, changed: false}]));
            i++;
            continue;
        }
        const removed = [], added = [];
        for (; i < differences.length && differences[i].type !== "equal"; i++) (differences[i].type === "removed" ? removed : added).push(differences[i].text);
        for (let j = 0; j < Math.max(removed.length, added.length); j++) {
            const words = computeInlineWordDiff(removed[j] || "", added[j] || "");
            if (removed[j] !== undefined) left.push(createImportText(words.oldParts));
            if (added[j] !== undefined) right.push(createImportText(words.newParts));
        }
    }
    return [left, right];
}

function openImportComparison(conflicts, choices, ondone, onback) {
    let index = 0;
    const seen = new Set();
    const body = uiEl("div", {class: "import-comparison"});
    let dialog = null;

    const createVersion = (conflict, side, note, other, lines) => {
        const value = side === "here" ? "skip" : "overwrite";
        const time = noteDateToTime(note["last-update"]);
        const newer = time > noteDateToTime(other["last-update"]);
        const input = uiEl("input", {type: "radio", name: "import-version", value: value});
        input.checked = choices.get(conflict.key) === value;
        input.addEventListener("change", () => {
            choices.set(conflict.key, value);
            render();
        });
        const isNew = (text, texts) => uiEl(texts.includes(text) ? "span" : "mark", {text: text});
        const title = computeInlineWordDiff(...(side === "here" ? [note["title"] || "", other["title"] || ""] : [other["title"] || "", note["title"] || ""]))[side === "here" ? "oldParts" : "newParts"];
        const colour = getNoteColour(note);
        const details = [];
        if (colour !== "none") details.push(uiEl("span", {class: "import-colour"}, uiSwatch(colour), isNew(getColourName(colour), [getColourName(getNoteColour(other))])));
        if (getNoteFolder(note) !== "") details.push(isNew(getNoteFolder(note), [getNoteFolder(other)]));
        getNoteLabels(note).forEach((label) => details.push(isNew(label, getNoteLabels(other))));
        const screenshots = getNoteAttachments(note).length;
        if (screenshots > 0) details.push(isNew(getPlural("screenshots", screenshots), [getPlural("screenshots", getNoteAttachments(other).length)]));
        const date = time > 0 ? datetimeToDisplay(note["last-update"], "auto") : "";
        return uiEl("label", {class: "import-version"}, uiEl("span", {class: "import-version-head"}, input, uiEl("strong", {text: getString(side === "here" ? "import-here-label" : "import-file-label")})),
            uiEl("small", {class: "ui-muted", text: newer ? getString("import-newer-text").replace("{{date}}", date) : date}),
            uiEl("div", {class: "import-version-text"}, title.length > 0 ? createImportText(title, "strong") : null, lines),
            details.length > 0 ? uiEl("div", {class: "import-version-details"}, details) : null);
    };

    const render = () => {
        const conflict = conflicts[index];
        seen.add(index);
        if (!choices.has(conflict.key)) choices.set(conflict.key, isImportedNewer(conflict) ? "overwrite" : "skip");
        const [left, right] = getImportLines(conflict.existingNote, conflict.importedNote);
        const both = uiCheckbox(getString("import-both-label"), choices.get(conflict.key) === "merge", (checked) => {
            choices.set(conflict.key, checked ? "merge" : isImportedNewer(conflict) ? "overwrite" : "skip");
            render();
        });
        const place = conflict.url === "**global" ? getString("global-label") : conflict.url.replace(/^https?:\/\//, "");
        const focused = document.activeElement && dialog !== null && dialog.element.contains(document.activeElement) ? document.activeElement.dataset.focus : null;
        const arrow = (icon, label, step) => uiIconButton(icon, getString(label), {size: 16, disabled: conflicts[index + step] === undefined, "data-focus": icon, onclick: () => {
            index += step;
            render();
        }});
        body.replaceChildren(
            uiEl("div", {class: "import-position"}, uiEl("span", {class: "ui-grow"}, uiEl("strong", {text: getNoteName(conflict.existingNote)}), uiEl("small", {class: "ui-muted", text: (conflict.archived ? getString("archive-label") + ", " : "") + place})),
                uiEl("span", {class: "ui-muted", text: getString("import-position-text").replace("{{index}}", String(index + 1)).replace("{{count}}", String(conflicts.length))}), arrow("back", "import-previous-label", -1), arrow("next", "import-next-label", 1)),
            uiEl("div", {class: "import-versions", role: "radiogroup", "aria-label": getString("import-compare-title")}, createVersion(conflict, "here", conflict.existingNote, conflict.importedNote, left), createVersion(conflict, "file", conflict.importedNote, conflict.existingNote, right)),
            both);
        if (focused) {
            const button = body.querySelector(`[data-focus="${focused}"]:not(:disabled)`) || body.querySelector("[data-focus]:not(:disabled)");
            if (button !== null) button.focus();
        }
        if (dialog !== null) dialog.submit.lastChild.textContent = getString(index < conflicts.length - 1 ? "import-next-button" : "import-button");
    };
    render();
    dialog = uiDialog({
        title: getString("import-compare-title"), width: 780, body: [body], back: () => {
            dialog.close();
            onback();
        },
        first: uiEl("small", {class: "ui-muted", text: getString("import-differences-text")}),
        actions: [{label: getString("cancel-button")}, {label: getString("import-button"), kind: "", onclick: () => {
            if (index < conflicts.length - 1) {
                index++;
                render();
                return;
            }
            conflicts.forEach((conflict) => {
                if (!choices.has(conflict.key)) choices.set(conflict.key, isImportedNewer(conflict) ? "overwrite" : "skip");
            });
            dialog.close();
            ondone();
        }}]
    });
    render();
}

/**
 * @returns {string} - "<", "=", ">" or "!" when they can't be compared
 */
function checkTwoVersions(version1, version2) {
    const [a, b] = [version1, version2].map((version) => String(version).split(".").map((part) => parseInt(part, 10)));
    if (Number.isNaN(a[0]) || Number.isNaN(b[0])) return "!";
    for (let i = 0; i < Math.max(a.length, b.length); i++) {
        const difference = (a[i] || 0) - (b[i] || 0);
        if (difference !== 0) return difference < 0 ? "<" : ">";
    }
    return "=";
}
