/**
 * The dialog to export the data, opened from the settings and from "All notes"
 */

function getExportInformation() {
    const manifest = browser.runtime.getManifest();
    return {
        "version": manifest.version,
        "author": manifest.author,
        "manifest_version": manifest.manifest_version,
        "os": currentOS || "?",
        "browser": webBrowserUsed
    };
}

function countNotes(...stores) {
    return stores.reduce((total, store) => total + Object.keys(store || {}).reduce((sum, url) => sum + (store[url] && Array.isArray(store[url]["all-notes"]) ? store[url]["all-notes"].length : 0), 0), 0);
}

/**
 * Only the notes accepted by "isWanted"
 */
function filterNoteStore(websites, isWanted) {
    const filtered = {};
    Object.keys(websites).forEach((url) => {
        const notes = (websites[url]["all-notes"] || []).filter((note) => isWanted(url, note));
        if (notes.length > 0) filtered[url] = Object.assign({}, websites[url], {"all-notes": notes});
    });
    return filtered;
}

/**
 * Everything is in the export: also the parts this version doesn't know
 */
async function getCompleteExport() {
    const result = await sync_local.get(["sticky-notes-coords", "sticky-notes-opacity", "sticky-notes-sizes", "websites", "websites-archive", "labels-registry", "last-update", "settings", "storage"]);
    const websites = migrateWebsites(result["websites"] || {});
    const archive = migrateWebsites(result["websites-archive"] || {});
    const settings = Object.assign({}, result["settings"]);
    Object.keys(settings).forEach((name) => {
        if (settings[name] === "yes") settings[name] = true;
        else if (settings[name] === "no") settings[name] = false;
    });
    const opacity = Object.assign({value: 0.7}, result["sticky-notes-opacity"]);
    opacity.value = Number.parseFloat(opacity.value).toFixed(2);
    return {
        "notefox": getExportInformation(),
        "settings": settings,
        "websites": websites,
        "websites-archive": archive,
        "labels-registry": normalizeLabelsRegistry(result["labels-registry"]),
        "sticky-notes": {
            coords: result["sticky-notes-coords"] || {x: "20px", y: "20px"},
            sizes: result["sticky-notes-sizes"] || {w: "300px", h: "300px"},
            opacity: opacity
        },
        "storage": result["storage"],
        "last-update": result["last-update"] ? correctDatetime(result["last-update"]) : getDate(),
        //the screenshots attached to the notes, so that the backup is complete also without an account
        "attachments": await getAttachmentImages(collectAttachmentIds(websites, archive))
    };
}

async function getPartialExport(isWanted) {
    const result = await sync_local.get(["websites", "websites-archive"]);
    [result["websites"], result["websites-archive"]].forEach((websites) => ensureNoteIds(migrateWebsites(websites)));
    const websites = filterNoteStore(migrateWebsites(result["websites"] || {}), isWanted);
    const archive = filterNoteStore(migrateWebsites(result["websites-archive"] || {}), isWanted);
    const data = {"notefox": getExportInformation(), "websites": websites, "last-update": getDate()};
    if (countNotes(archive) > 0) data["websites-archive"] = archive;
    const attachments = await getAttachmentImages(collectAttachmentIds(websites, archive));
    if (Object.keys(attachments).length > 0) data["attachments"] = attachments;
    return data;
}

/**
 * @param options.selected {{url: string, id: string}[]} - the notes selected in "All notes"
 * @param options.telemetry {function(string)}
 */
async function openExportDialog({selected = [], telemetry = () => {}} = {}) {
    const result = await sync_local.get(["websites", "websites-archive", "labels-registry"]);
    const websites = migrateWebsites(result["websites"] || {});
    const archive = migrateWebsites(result["websites-archive"] || {});
    const folders = collectLabelsWithCounts(websites, archive, result["labels-registry"]).folders;
    const selectedKeys = new Set(selected.map((item) => item.url + "\n" + item.id));
    const day = getDate().substring(0, 10);

    const folder = uiEl("select", {"aria-label": getString("folder-label")}, folders.map((item) => uiEl("option", {value: item.name, text: item.name})));
    const folderList = uiSelect(folder);
    const fileName = uiEl("strong", {});
    const getFileName = () => {
        if (choices.value === "selected") return `notefox-${selected.length}-${getString("notes-count-label").toLowerCase()}-${day}.json`.replace(/\s+/g, "-");
        if (choices.value === "folder") return `notefox-${folder.value.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, "-")}-${day}.json`;
        return `notefox-${day}.json`;
    };
    const update = () => {
        folderList.hidden = choices.value !== "folder";
        fileName.textContent = getFileName();
    };
    const details = [getPlural("notes", countNotes(websites, archive)), getPlural("screenshots", collectAttachmentIds(websites, archive).size), getString("export-all-detail")];
    const choices = uiChoices({
        name: "export-what", title: getString("export-what-label"), value: selected.length > 0 ? "selected" : "all", onchange: () => update(),
        items: [
            {value: "all", title: getString("export-all-label"), text: details.join(", ")},
            {value: "folder", title: getString("export-folder-label"), text: getString("export-folder-detail"), extra: folderList, disabled: folders.length === 0},
            {
                value: "selected", title: getString("export-selected-label"), disabled: selected.length === 0,
                text: selected.length > 0 ? getPlural("notes-selected", selected.length) : getString("export-selected-detail")
            }
        ]
    });
    folder.addEventListener("change", update);

    const getData = () => {
        if (choices.value === "selected") {
            return getPartialExport((url, note) => selectedKeys.has(url + "\n" + (note["note-id"] || "")));
        }
        if (choices.value === "folder") return getPartialExport((url, note) => (note["tag-folder"] || "").trim() === folder.value);
        return getCompleteExport();
    };
    uiDialog({
        title: getString("export-title"), width: 520,
        body: [choices, uiEl("div", {class: "export-file"}, uiIcon("file", 20), uiEl("span", {class: "ui-grow"}, fileName, uiEl("small", {class: "ui-muted", text: getString("export-file-warning")})))],
        first: {label: getString("copy-as-text-button"), kind: "plain", icon: "copy", onclick: async (dialog, button) => {
            await navigator.clipboard.writeText(JSON.stringify(await getData()));
            button.lastChild.textContent = getString("copied-button");
            telemetry("copy-now-all-notes-button-clicked");
        }},
        actions: [{label: getString("cancel-button")}, {label: getString("download-file-button"), kind: "", icon: "download", onclick: async (dialog, button) => {
            button.disabled = true;
            const name = getFileName();
            const saved = await saveTextFile(JSON.stringify(await getData()), name, "application/json");
            button.disabled = false;
            if (saved === false) return;
            dialog.close();
            telemetry("export-to-file");
            uiToast({kind: "success", title: getString("file-downloaded-title"), text: getString("file-downloaded-text").replace("{{name}}", name)});
        }}]
    });
    update();
}
