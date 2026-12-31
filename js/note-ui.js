/**
 * What the popup and "All notes" show in the same way: the colour, the folder and the labels
 * of a note, its card and the place where it's valid.
 */

const NOTE_COLOURS = ["red", "orange", "yellow", "green", "turquoise", "blue", "purple", "pink", "brown", "gray", "black",
    "aquamarine", "coral", "cyan", "darkgreen", "fuchsia", "indigo", "lavender", "lime", "navy", "olive", "plum", "salmon", "snow", "teal", "violet", "white"];
//the ones shown at once, the others are under "More colours"
const NOTE_COLOURS_FIRST = 11;

function getNoteColour(note) {
    const colour = note !== undefined && note !== null ? note["tag-colour"] : undefined;
    return NOTE_COLOURS.includes(colour) ? colour : "none";
}

function getColourName(colour) {
    if (colour === "none") return getString("no-colour-label");
    return getString((colour === "gray" ? "grey" : colour) + "-colour");
}

function getNoteLabels(note) {
    return note && Array.isArray(note["tags-text"]) ? note["tags-text"].filter((label) => typeof label === "string" && label.trim() !== "") : [];
}

function getNoteFolder(note) {
    return note && typeof note["tag-folder"] === "string" ? note["tag-folder"].trim() : "";
}

function openNoteColours(anchor, current, onchoose, title = getString("note-colour-label")) {
    const root = uiEl("div", {class: "note-colours"});
    const show = (all) => {
        const names = all || NOTE_COLOURS.indexOf(current) >= NOTE_COLOURS_FIRST ? NOTE_COLOURS : NOTE_COLOURS.slice(0, NOTE_COLOURS_FIRST);
        root.replaceChildren(uiEl("div", {class: "nf-inks"}, ["none", ...names].map((colour) => uiEl("button", {
            type: "button", "aria-pressed": colour === current ? "true" : "false", onclick: () => {
                uiClosePopover(true);
                onchoose(colour);
            }
        }, uiSwatch(colour), uiEl("span", {class: "note-colour-name", text: getColourName(colour)})))));
        if (names.length < NOTE_COLOURS.length) root.append(uiButton(getString("more-colours-button"), {class: "nf-button--wide", onclick: () => {
            show(true);
            uiPlacePopover();
        }}));
    };
    show(false);
    uiPopover(anchor, root, {title: title, className: "note-colours-popover"});
}

async function getAllLabels() {
    const stores = await sync_local.get(["websites", "websites-archive", "labels-registry"]);
    migrateWebsites(stores["websites"]);
    migrateWebsites(stores["websites-archive"]);
    return collectLabelsWithCounts(stores["websites"], stores["websites-archive"], stores["labels-registry"]);
}

/**
 * Add a new label (or folder) to the list of the existing ones
 * @param kind {string} - "tag" or "folder"
 */
async function registerLabel(kind, name) {
    const result = await sync_local.get("labels-registry");
    const registry = normalizeLabelsRegistry(result["labels-registry"]);
    if (addLabelToRegistry(registry, kind, name)) await sync_local.set({"labels-registry": registry, "last-update": getDate()});
}

function createLabelField(placeholder, onadd) {
    const input = uiEl("input", {type: "text", placeholder: placeholder, "aria-label": placeholder.replace("…", ""), maxlength: 80});
    const add = () => {
        const name = input.value.trim();
        if (name === "") return;
        input.value = "";
        onadd(name);
    };
    input.addEventListener("keydown", (event) => {
        if (event.key === "Enter" && !event.isComposing) {
            event.preventDefault();
            add();
        }
    });
    const field = uiEl("div", {class: "nf-search note-label-field"}, uiEl("label", {}, input), uiIconButton("plus", getString("add-button"), {filled: true, onclick: add}));
    field.input = input;
    return field;
}

async function openNoteFolder(anchor, current, onchoose) {
    const {folders} = await getAllLabels();
    const choose = (name) => {
        uiClosePopover(true);
        onchoose(name);
    };
    const field = createLabelField(getString("new-folder-placeholder"), async (name) => {
        await registerLabel("folder", name);
        choose(name);
    });
    const item = (name, label) => uiEl("button", {type: "button", "aria-pressed": name === current ? "true" : "false", onclick: () => choose(name)},
        uiEl("i", {}, name === "" ? null : uiIcon("folder", 16)), uiEl("span", {text: label}), name === current ? uiIcon("check", 16) : null);
    const list = uiEl("div", {class: "ui-menu note-labels-list"}, item("", getString("no-folder-label")), folders.map((folder) => item(folder.name, folder.name)));
    field.input.addEventListener("input", () => {
        const text = field.input.value.trim().toLowerCase();
        list.querySelectorAll("button").forEach((button) => button.hidden = !button.textContent.toLowerCase().includes(text));
    });
    uiPopover(anchor, uiEl("div", {class: "note-labels-panel"}, field, list), {title: getString("folder-label")});
}

/**
 * @param getCurrent {function(): string[]} - the labels of the note
 * @param onchange {function(string, boolean)} - the label and if it has been added or removed
 * @param getPartial {function(string): boolean} - with more notes: only some of them have the label
 */
async function openNoteLabels(anchor, getCurrent, onchange, getPartial = null) {
    const {tags} = await getAllLabels();
    const names = tags.map((tag) => tag.name);
    const list = uiEl("div", {class: "note-labels-list"});
    const render = (filter = "") => {
        const current = getCurrent().map((label) => label.toLowerCase());
        const shown = names.filter((name) => name.includes(filter));
        list.replaceChildren(...shown.map((name) => {
            const checkbox = uiCheckbox(name, current.includes(name), (checked) => onchange(name, checked));
            if (getPartial !== null) checkbox.input.indeterminate = getPartial(name);
            return checkbox;
        }));
        list.hidden = shown.length === 0;
    };
    const field = createLabelField(getString("new-label-placeholder"), async (text) => {
        const name = text.toLowerCase();
        if (!names.includes(name)) names.push(name);
        names.sort((a, b) => a.localeCompare(b));
        await registerLabel("tag", name);
        await onchange(name, true);
        render();
        uiPlacePopover();
    });
    field.input.addEventListener("input", () => render(field.input.value.trim().toLowerCase()));
    render();
    uiPopover(anchor, uiEl("div", {class: "note-labels-panel"}, field, list), {title: getString("labels-title")});
}

/**
 * The row with the colour, the folder and the labels of a note. It can be called again after
 * every change: while the panel of the labels is open its button stays the same.
 * @param getNote {function(): Object}
 * @param options.oncolour {function(string)}
 * @param options.onfolder {function(string)}
 * @param options.onlabel {function(string, boolean)} - the label, true to add it and false to remove it
 * @param options.removable {boolean} - every label has its button to remove it
 */
function renderNoteTags(root, getNote, options) {
    const note = getNote();
    const colour = getNoteColour(note);
    const folder = getNoteFolder(note);
    const labels = getNoteLabels(note);
    const signature = JSON.stringify([colour, folder, labels]);
    if (root.dataset.signature === signature) return;
    root.dataset.signature = signature;

    const chip = (content, title, onclick, className = "") => uiEl("button", {type: "button", class: "nf-tag" + className, "aria-haspopup": "true", "aria-expanded": "false", title: title, onclick: (event) => onclick(event.currentTarget)}, content);
    const openLabels = (anchor) => openNoteLabels(anchor, () => getNoteLabels(getNote()), options.onlabel);
    const labelChip = (label) => {
        if (!options.removable) return chip([uiIcon("tag", 13), uiEl("span", {text: label})], getString("labels-title"), openLabels, " note-label");
        const remove = getString("remove-label-button").replace("{{name}}", label);
        const name = options.onlabelopen
            ? uiEl("button", {type: "button", class: "note-label-open", title: getString("filter-by-label-button"), text: label, onclick: () => options.onlabelopen(label)})
            : uiEl("span", {text: label});
        return uiEl("span", {class: "nf-tag note-label"}, uiIcon("tag", 13), name,
            uiEl("button", {type: "button", class: "note-label-remove", title: remove, "aria-label": remove, onclick: () => options.onlabel(label, false)}, uiIcon("close", 11)));
    };
    const add = root.querySelector(".nf-tag--add");
    if (add !== null && uiOpenPopover !== null && uiOpenPopover.anchor === add) {
        root.querySelectorAll(".note-label").forEach((item) => item.remove());
        labels.forEach((label) => add.before(labelChip(label)));
        uiPlacePopover();
        return;
    }
    root.replaceChildren(
        chip([uiSwatch(colour), uiEl("span", {text: colour === "none" ? getString("colour-label") : getColourName(colour)}), uiIcon("chevron", 13)], getString("note-colour-label"), (anchor) => openNoteColours(anchor, colour, options.oncolour)),
        chip([uiIcon("folder", 14), uiEl("span", {text: folder === "" ? getString("folder-label") : folder}), uiIcon("chevron", 13)], getString("folder-label"), (anchor) => openNoteFolder(anchor, folder, options.onfolder)),
        ...labels.map(labelChip),
        chip([uiIcon("plus", 13), uiEl("span", {text: getString("add-label-button")})], getString("labels-title"), openLabels, " nf-tag--add"));
}

/**
 * The address of a note without the protocol, easier to read
 */
function getReadableAddress(url) {
    if (url === "**global") return "";
    const address = url.includes("://") ? url.substring(url.indexOf("://") + 3) : url;
    try {
        return decodeURI(address);
    } catch (e) {
        return address;
    }
}

/**
 * Where a note is valid
 * @param entry {{type: number, domain: string}}
 * @returns {{kind: string, icon: string, label: string, address: string}} - kind: "global", "domain", "address" or "page"
 */
function getNotePlace(url, entry) {
    if (url === "**global") return {kind: "global", icon: "globe", label: getString("global-label"), address: ""};
    const address = getReadableAddress(url);
    const slash = address.indexOf("/");
    if (entry && entry["type"] === 1 || slash === -1) return {kind: "domain", icon: "site", label: getString("domain-label"), address: address};
    const path = address.substring(slash);
    if (path.endsWith("/*")) return {kind: "address", icon: "site", label: getString("subdomain-label"), address: path};
    return {kind: "page", icon: "page", label: getString("page-label"), address: path};
}

/**
 * Title of a note: its own one or, when it's missing, its first line
 * @returns {{title: string, text: string}} - "text" is the preview, without the line used as a title
 */
function getNoteTitleAndText(note, length = 200) {
    const text = noteHtmlToText(note["notes"]);
    const lines = text.split("\n");
    const own = (note["title"] || "").trim();
    const title = own !== "" ? own : (lines[0] || "").trim();
    const rest = (own !== "" ? lines : lines.slice(1)).join(" ").trim();
    return {title: title !== "" ? title.substring(0, 120) : getString("note-without-title"), text: rest.length > length ? rest.substring(0, length).trim() + "…" : rest};
}
