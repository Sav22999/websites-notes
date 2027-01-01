/**
 * The settings. Every section is a list of groups and every group a list of rows, so that the
 * search finds them all. A setting is saved as soon as it changes (see changeSettings()).
 */

let sync_local = browser.storage.local;
let settings_json = {};
let serverPermission = false;
let shortcuts = {};

const SECTIONS = [
    {name: "general", icon: "settings", title: "general-title-settings", groups: getGeneralGroups},
    {name: "shortcuts", icon: "key", title: "shortcuts-section", groups: getShortcutsGroups},
    {name: "appearance", icon: "contrast", title: "appearance-title-settings", groups: getAppearanceGroups},
    {name: "sticky", icon: "pin", title: "sticky-notes-title-settings", groups: getStickyGroups},
    {name: "icon", icon: "browser", title: "toolbar-icon-section", groups: getIconGroups},
    {name: "account", icon: "account", title: "account-section", groups: getAccountGroups},
    {name: "data", icon: "save", title: "data-title-settings", groups: getDataGroups},
    {name: "advanced", icon: "sliders", title: "advanced-title-settings", groups: getAdvancedGroups}
];

let currentSection = "general";
let searchText = "";

/* ---------- Saving ---------- */

let savedTimer = null;

function showSaved() {
    const saved = document.getElementById("settings-saved");
    if (saved === null) return;
    clearTimeout(savedTimer);
    saved.hidden = false;
    savedTimer = setTimeout(() => saved.hidden = true, 2500);
}

/**
 * @param changes {Object} - only what changes, with the names used by all the versions of Notefox
 */
async function saveSetting(changes) {
    settings_json = getSettingsWithDefaults(Object.assign({}, settings_json, changes));
    await changeSettings(changes);
    showSaved();
    Object.keys(changes).forEach((name) => sendTelemetry(name, "settings.js::saveSetting", String(changes[name])));
}

function sendTelemetry(action, context = "settings.js", other = null) {
    onTelemetry(action, context, null, currentOS, other);
}

/* ---------- Rows ---------- */

/**
 * @param options.title {string} - the key of the text
 * @param options.text {string|null} - the key of the explanation
 * @param options.control {Node|null} - on the right
 * @param options.block {Node|null} - under the text, as wide as the row
 */
function createRow({title, text = null, control = null, block = null, sub = false, icon = null, plain = null}) {
    const label = plain === null ? getString(title) : plain;
    const description = text === null ? "" : getString(text);
    const row = uiEl("div", {class: "nf-row" + (sub ? " settings-sub" : "") + (block ? " settings-block" : "")},
        icon ? uiIcon(icon, 20) : null,
        uiEl("span", {}, label, description ? uiEl("small", {}, uiRichText(description)) : null), control, block);
    row.dataset.search = (label + " " + description.replace(/<[^>]+>/g, "") + (block ? " " + block.textContent : "")).toLowerCase();
    return row;
}

/**
 * A setting which is on or off
 * @param options.inverted {boolean} - the name of the setting says the contrary of the title
 * @param options.onchange {function(boolean)} - instead of saving it
 */
function createToggleRow({name, title, text = null, inverted = false, sub = false, onchange = null, value = null}) {
    const on = value === null ? isSettingOn(settings_json, name, false) !== inverted : value;
    const toggle = uiToggle(getString(title), on, (checked, element) => {
        if (onchange) onchange(checked, element);
        else saveSetting({[name]: checked !== inverted});
    });
    const row = createRow({title: title, text: text, control: toggle, sub: sub});
    //the whole row can be pressed, not only the switch
    row.addEventListener("click", (event) => {
        if (!event.target.closest("button, a")) toggle.click();
    });
    row.classList.add("settings-pressable");
    row.dataset.setting = name;
    return row;
}

/**
 * @param options.items {[string, string][]} - values and texts
 * @param options.fonts {boolean} - true to write each item in the font which it names
 */
function createSelect({label, items, value, onchange, fonts = false}) {
    const select = uiEl("select", {"aria-label": label}, items.map(([name, text]) => {
        const option = uiEl("option", {value: name, text: text});
        if (fonts) option.style.fontFamily = `"${name}"`;
        return option;
    }));
    select.value = value;
    select.addEventListener("change", () => onchange(select.value));
    return uiSelect(select);
}

function createButtonRow({title, text = null, button, kind = "secondary", icon = null, onclick, plain = null}) {
    return createRow({title: title, text: text, plain: plain, control: uiButton(getString(button), {kind: kind, icon: icon, onclick: onclick})});
}

/* ---------- General ---------- */

function getGeneralGroups() {
    return [
        {title: "open-first-group", rows: [
            createRow({title: "open-order-title", text: "open-order-text", block: createPriorityList()}),
            createToggleRow({name: "open-first-available-note", title: "open-next-title", text: "open-next-text"})
        ]},
        {title: "writing-group", rows: [
            createToggleRow({name: "multiple-notes-per-type", title: "multiple-notes-title", text: "multiple-notes-text"}),
            createToggleRow({name: "show-title-textbox", title: "note-title-title", text: "note-title-text"}),
            createToggleRow({name: "disable-word-wrap", title: "word-wrap-title", inverted: true}),
            createToggleRow({name: "spellcheck-detection", title: "spellcheck-title"}),
            createToggleRow({name: "open-links-only-with-ctrl", title: "links-with-ctrl-title", text: "links-with-ctrl-text"})
        ]},
        {title: "formatting-group", rows: [
            createToggleRow({name: "html-text-formatting", title: "formatting-bar-title", text: "formatting-bar-text"}),
            createRow({title: "formatting-buttons-title", block: uiEl("div", {class: "settings-checks"}, [
                ["undo-redo", "show-undo-redo-text"], ["bold-italic-underline-strikethrough", "show-bold-italic-underline-strikethrough-text"],
                ["bar-text-colour", "text-colour-label"], ["bar-highlighter", "label-title-highlight"], ["link", "show-link-text"], ["bar-headings", "heading-menu-label"],
                ["bar-ul-list", "label-title-ul-list"], ["bar-ol-list", "label-title-numbered-list"], ["bar-code-block", "label-title-code-block"],
                ["spellcheck", "show-spellcheck-text"], ["bar-clear-formatting", "label-title-clear-formatting"],
                ["superscript-subscript", "show-superscript-subscript-text"], ["small-big", "show-small-big-text"]
            ].map(([name, text]) => uiCheckbox(getString(text), isSettingOn(settings_json, name, false), (checked) => saveSetting({[name]: checked}))))})
        ]},
        {title: "more-group", rows: [
            createToggleRow({name: "disable-confirmation-popup", title: "confirm-delete-title", text: "confirm-delete-text", inverted: true}),
            createToggleRow({name: "context-menu-create-note", title: "context-menu-title", text: "context-menu-text", onchange: (checked) => {
                saveSetting({"context-menu-create-note": checked});
                browser.runtime.sendMessage({"update-context-menu": checked}).catch(() => {
                });
            }}),
            createToggleRow({name: "allow-resize-popup", title: "resize-popup-title", text: "resize-popup-text"}),
            createToggleRow({name: "expand-all-websites", title: "open-sites-title", text: "open-sites-text"})
        ]}
    ];
}

/**
 * The order in which the popup looks for a note: with the mouse, or with the arrows
 */
function createPriorityList() {
    const names = {page: "page-label", subdomain: "other-addresses-label", domain: "domain-label", global: "global-label"};
    const list = uiEl("ol", {class: "settings-order"});
    let order = normalizeOpenNotesPriority(settings_json);
    let dragged = null;

    const save = () => saveSetting({"open-notes-priority": order.slice(), "open-default": order[0]});
    const move = (name, to, focus = null) => {
        const from = order.indexOf(name);
        if (to < 0 || to >= order.length || from === to) return;
        order.splice(to, 0, order.splice(from, 1)[0]);
        render();
        save();
        if (focus === null) return;
        const buttons = list.children[to].querySelectorAll("button");
        (buttons[focus].disabled ? buttons[1 - focus] : buttons[focus]).focus();
    };
    const render = () => list.replaceChildren(...order.map((name, index) => {
        const label = getString(names[name]);
        const item = uiEl("li", {draggable: "true"}, uiIcon("grip", 16), uiEl("small", {text: String(index + 1)}), uiEl("strong", {class: "ui-grow", text: label}),
            uiIconButton("up", getString("priority-move-up-label") + ": " + label, {size: 16, disabled: index === 0, onclick: () => move(name, index - 1, 0)}),
            uiIconButton("down", getString("priority-move-down-label") + ": " + label, {size: 16, disabled: index === order.length - 1, onclick: () => move(name, index + 1, 1)}));
        item.addEventListener("dragstart", (event) => {
            dragged = name;
            event.dataTransfer.effectAllowed = "move";
            event.dataTransfer.setData("text/plain", label);
            item.classList.add("dragged");
        });
        item.addEventListener("dragend", () => {
            dragged = null;
            render();
        });
        item.addEventListener("dragover", (event) => {
            if (dragged === null) return;
            event.preventDefault();
            list.querySelectorAll(".drop").forEach((other) => other.classList.remove("drop"));
            if (dragged !== name) item.classList.add("drop");
        });
        item.addEventListener("drop", (event) => {
            if (dragged === null) return;
            event.preventDefault();
            move(dragged, index);
        });
        return item;
    }));
    render();
    return list;
}

/* ---------- Shortcuts ---------- */

const SHORTCUTS = [
    {names: ["_execute_browser_action", "_execute_action"], setting: "open-popup-default", title: "shortcut-popup-title", text: "shortcut-popup-text"},
    {names: ["opened-by-domain"], setting: "open-popup-domain", title: "shortcut-domain-title"},
    {names: ["opened-by-page"], setting: "open-popup-page", title: "shortcut-page-title"},
    {names: ["_execute_sidebar_action"], setting: "open-popup-sidebar", title: "shortcut-sidebar-title", text: "shortcut-sidebar-text"}
];
const SHORTCUT_KEYS = ["ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789".split("").map((key) => [key, key]), [["Comma", ","], ["Period", "."], ["Up", "↑"], ["Down", "↓"], ["Left", "←"], ["Right", "→"]]].flat();
const SHORTCUT_MODIFIERS = ["Ctrl+Alt", "Ctrl+Shift", "Alt+Shift", "Ctrl", "Alt"];

/**
 * The shortcuts as the browser has them: they can be changed also from its own page
 */
async function readShortcuts() {
    if (browser.commands === undefined || browser.commands.getAll === undefined) return {};
    const commands = await browser.commands.getAll().catch(() => []);
    const result = {};
    commands.forEach((command) => result[command.name] = command.shortcut || "");
    return result;
}

function splitShortcut(shortcut) {
    const parts = shortcut.replace(/Command|MacCtrl/g, "Ctrl").split("+");
    const key = parts.pop();
    const modifiers = SHORTCUT_MODIFIERS.find((value) => value.split("+").length === parts.length && value.split("+").every((part) => parts.includes(part)));
    return {modifiers: modifiers === undefined ? parts.join("+") : modifiers, key: key};
}

function getModifiersLabel(modifiers) {
    const os = currentOS === "mac" ? "mac" : "default";
    return getString("label-" + modifiers.toLowerCase().replace("+", "-") + "-" + os, modifiers);
}

function getShortcutsGroups() {
    const available = SHORTCUTS.map((item) => Object.assign({name: item.names.find((name) => shortcuts[name] !== undefined)}, item)).filter((item) => item.name !== undefined);
    if (canChangeShortcuts()) return [{title: null, rows: available.map(createShortcutRow)}];
    const groups = [{title: null, rows: available.map((item) => createRow({title: item.title, text: item.text || null, control: uiEl("kbd", {text: shortcuts[item.name] || getString("label-disable-shortcut")})}))}];
    //Safari has no page of its own for them
    if (!IS_SAFARI) {
        groups.push({title: null, rows: [createButtonRow({title: "shortcut-browser-title", text: "shortcut-browser-text", button: "open-button", icon: "external", onclick: () => {
            browser.tabs.create({url: /Edg\//.test(navigator.userAgent) ? "edge://extensions/shortcuts" : "chrome://extensions/shortcuts"});
        }})]});
    }
    return groups;
}

function createShortcutRow(item) {
    const label = getString(item.title);
    const modifiers = uiEl("select", {"aria-label": label + ": " + getString("shortcut-modifiers-label")});
    const key = uiEl("select", {"aria-label": label + ": " + getString("shortcut-key-label")}, SHORTCUT_KEYS.map(([value, text]) => uiEl("option", {value: value, text: text})));
    const lists = [uiSelect(modifiers), uiSelect(key)];
    lists[1].classList.add("settings-key");
    const show = () => {
        const current = shortcuts[item.name] ? splitShortcut(shortcuts[item.name]) : {modifiers: "disabled", key: key.value || "O"};
        const values = SHORTCUT_MODIFIERS.includes(current.modifiers) || current.modifiers === "disabled" ? SHORTCUT_MODIFIERS : [current.modifiers, ...SHORTCUT_MODIFIERS];
        modifiers.replaceChildren(...values.map((value) => uiEl("option", {value: value, text: getModifiersLabel(value)})), uiEl("option", {value: "disabled", text: getString("label-disable-shortcut")}));
        if (!SHORTCUT_KEYS.some(([value]) => value === current.key)) key.prepend(uiEl("option", {value: current.key, text: current.key}));
        modifiers.value = current.modifiers;
        key.value = current.key;
        lists[1].hidden = current.modifiers === "disabled";
        lists.forEach((list) => list.refresh());
    };
    const change = async () => {
        const wanted = modifiers.value === "disabled" ? "" : modifiers.value + "+" + key.value;
        const other = SHORTCUTS.find((candidate) => candidate !== item && wanted !== "" && candidate.names.some((name) => shortcuts[name] && getShortcutId(shortcuts[name]) === getShortcutId(wanted)));
        try {
            if (other !== undefined) throw new Error(getString("shortcut-used-text").replace("{{name}}", getString(other.title)));
            await browser.commands.update({name: item.name, shortcut: wanted});
        } catch (e) {
            uiToast({kind: "danger", title: getString("shortcut-refused-title"), text: other !== undefined ? e.message : getString("shortcut-refused-text")});
            show();
            return;
        }
        shortcuts[item.name] = wanted;
        show();
        saveSetting({[item.setting]: wanted === "" ? "disabled" : wanted});
    };
    modifiers.addEventListener("change", change);
    key.addEventListener("change", change);
    show();
    return createRow({title: item.title, text: item.text || null, control: uiEl("div", {class: "settings-controls"}, lists)});
}

function getShortcutId(shortcut) {
    const {modifiers, key} = splitShortcut(shortcut);
    return modifiers + "+" + key;
}

/* ---------- Appearance ---------- */

const THEME_CHOICES = [
    ["light", "theme-choose-light-select"], ["dark", "theme-choose-dark-select"], ["lighter", "theme-choose-lighter-select"], ["darker", "theme-choose-darker-select"],
    ["blue-light", "theme-choose-blue-light-select"], ["blue-dark", "theme-choose-blue-dark-select"], ["lavender-light", "theme-choose-lavender-light-select"], ["lavender-dark", "theme-choose-lavender-dark-select"],
    ["retro-pink-light", "theme-choose-retro-pink-light-select"], ["retro-pink-dark", "theme-choose-retro-pink-dark-select"], ["matcha-light", "theme-choose-matcha-light-select"], ["matcha-dark", "theme-choose-matcha-dark-select"],
    ["forest-light", "theme-choose-forest-light-select"], ["forest-dark", "theme-choose-forest-dark-select"], ["retro-teal-light", "theme-choose-retro-teal-light-select"], ["retro-teal-dark", "theme-choose-retro-teal-dark-select"]
];

function getAppearanceGroups() {
    const colourRow = (name, title) => {
        const button = uiEl("button", {type: "button", class: "nf-button nf-button--secondary", "aria-haspopup": "dialog"});
        const show = () => {
            const colour = normalizeTagColourValue(settings_json[name]);
            button.replaceChildren(uiSwatch(colour), uiEl("span", {text: getColourName(colour)}));
        };
        button.addEventListener("click", () => openNoteColours(button, normalizeTagColourValue(settings_json[name]), (colour) => saveSetting({[name]: colour}).then(show), getString(title)));
        show();
        return createRow({title: title, control: button});
    };
    return [
        {title: "theme-group", rows: [createRow({title: "theme-title", text: "theme-text-short", block: createThemeChooser()})]},
        {title: "notes-text-group", rows: [
            createRow({title: "font-title", control: createSelect({
                label: getString("font-title"), items: supportedFontFamily.slice().sort().map((name) => [name, name]), value: settings_json["font-family"], fonts: true,
                onchange: (value) => saveSetting({"font-family": value}).then(() => showTextPreview())
            })}),
            createRow({title: "text-size-title", block: createTextSizeChooser()}),
            createRow({title: "date-format-title", control: createSelect({
                label: getString("date-format-title"), items: ["auto", ...supportedDatetimeFormat].map((format) => [format, datetimeToDisplay(getDate(), format)]),
                value: settings_json["datetime-format"] || "auto", onchange: (value) => saveSetting({"datetime-format": value})
            })})
        ]},
        {title: "note-colours-group", rows: [
            createToggleRow({name: "notes-background-follow-tag-colour", title: "colour-background-title", text: "colour-background-text"}),
            colourRow("default-tag-colour-domain", "default-colour-domain-title"),
            colourRow("default-tag-colour-page", "default-colour-page-title")
        ]}
    ];
}

function createThemeChooser() {
    const chooser = uiEl("div", {class: "settings-themes", role: "radiogroup", "aria-label": getString("theme-title")});
    const add = (name, label, colours) => {
        const input = uiEl("input", {type: "radio", name: "theme", value: name});
        input.checked = settings_json["theme"] === name;
        input.addEventListener("change", () => saveSetting({"theme": name}).then(checkTheme));
        chooser.append(uiEl("label", {class: "settings-theme"}, input,
            uiEl("span", {class: "settings-theme-preview", "aria-hidden": "true"}, colours.map(([background, section, primary]) => uiEl("i", {"--a": background, "--b": section, "--c": primary}, uiEl("b", {}), uiEl("b", {})))),
            uiEl("span", {text: label})));
    };
    add("auto", getString(browser.theme !== undefined && browser.theme.getCurrent !== undefined ? "theme-browser-label" : "theme-system-label"), [THEMES["light"], THEMES["dark"]]);
    THEME_CHOICES.forEach(([name, label]) => add(name, getString(label), [THEMES[name]]));
    return chooser;
}

/**
 * A card for each size, with the letters as big as in the notes, and a sentence
 * which follows also the card under the mouse or with the focus
 */
function createTextSizeChooser() {
    const cards = uiEl("div", {class: "settings-sizes", role: "radiogroup", "aria-label": getString("text-size-title")}, supportedTextSize.map((size) => {
        const input = uiEl("input", {type: "radio", name: "text-size", value: size});
        input.checked = settings_json["text-size"] === size;
        input.addEventListener("change", () => saveSetting({"text-size": size}).then(() => showTextPreview()));
        input.addEventListener("focus", () => showTextPreview(size));
        input.addEventListener("blur", () => showTextPreview());
        const card = uiEl("label", {class: "settings-size"}, input, uiEl("b", {"aria-hidden": "true", "--size": parseFloat(textSizeValues[size]), text: "Aa"}), uiEl("span", {text: getString(size + "-text-size")}));
        card.addEventListener("mouseenter", () => showTextPreview(size));
        return card;
    }));
    cards.addEventListener("mouseleave", () => showTextPreview());
    return uiEl("div", {class: "settings-text"}, cards, uiEl("p", {id: "settings-text-preview", text: getString("text-preview")}));
}

function showTextPreview(size = settings_json["text-size"]) {
    const preview = document.getElementById("settings-text-preview");
    if (preview === null) return;
    preview.style.setProperty("--size", parseFloat(textSizeValues[size]));
    preview.parentElement.style.setProperty("--font", `"${settings_json["font-family"]}"`);
}

/* ---------- Sticky notes ---------- */

const STICKY_THEMES = [["yellow", "#fffd7d", "#ff6200"], ["lime", "#d4f7a6", "#a6e22e"], ["cyan", "#b3f0ff", "#00b5e2"], ["pink", "#ffccff", "#ff00ff"], ["white", "#f5f5f5", "#cccccc"], ["black", "#333333", "#000000"]];

function getStickyGroups() {
    const colours = uiEl("div", {class: "settings-sheets", role: "radiogroup", "aria-label": getString("sticky-colour-title")}, [...STICKY_THEMES, ["auto", null, null]].map(([name, sheet, bar]) => {
        const input = uiEl("input", {type: "radio", name: "sticky-theme", value: name});
        input.checked = settings_json["sticky-theme"] === name;
        input.addEventListener("change", () => saveSetting({"sticky-theme": name}));
        const label = name === "auto" ? getString("theme-browser-label") : getString("sticky-theme-choose-" + name + "-select");
        return uiEl("label", {class: "settings-sheet"}, input, uiEl("i", {"aria-hidden": "true", "--sheet": sheet || "var(--background)", "--bar": bar || "var(--primary)"}), uiEl("span", {text: label}));
    }));

    const opacity = 100 - (Number.parseInt(settings_json["default-sticky-transparency"], 10) || 0);
    const output = uiEl("output", {text: opacity + "%"});
    const range = uiEl("input", {type: "range", min: "20", max: "100", step: "5", "aria-label": getString("sticky-opacity-title")});
    range.value = String(opacity);
    range.addEventListener("input", () => output.textContent = range.value + "%");
    range.addEventListener("change", () => saveSetting({"default-sticky-transparency": 100 - Number(range.value)}));

    return [
        {title: "sticky-look-group", rows: [
            createRow({title: "sticky-colour-title", text: "sticky-colour-text", block: colours}),
            createRow({title: "sticky-size-title", control: createSelect({
                label: getString("sticky-size-title"), items: ["small", "medium", "large", "very-large"].map((size) => [size, getString("default-sticky-size-" + size)]),
                value: settings_json["default-sticky-size"], onchange: (value) => saveSetting({"default-sticky-size": value})
            })}),
            createRow({title: "sticky-opacity-title", text: "sticky-opacity-text", control: uiEl("div", {class: "settings-range"}, range, output)}),
            createToggleRow({name: "show-sticky-watermark", title: "sticky-watermark-title", text: "sticky-watermark-text"})
        ]},
        {title: "sticky-behaviour-group", rows: [
            createToggleRow({name: "default-sticky-pinned", title: "sticky-pinned-title", text: "sticky-pinned-text"}),
            createToggleRow({name: "immersive-sticky-notes", title: "sticky-tools-title", text: "sticky-tools-text"})
        ]}
    ];
}

/* ---------- Icon in the toolbar ---------- */

function getIconGroups() {
    return [
        {title: "green-icon-group", text: "green-icon-text", rows: [
            createToggleRow({name: "check-green-icon-page", title: "green-icon-page"}),
            createToggleRow({name: "check-green-icon-subdomain", title: "green-icon-addresses"}),
            createToggleRow({name: "check-green-icon-domain", title: "green-icon-domain"}),
            createToggleRow({name: "check-green-icon-global", title: "green-icon-global"})
        ]},
        {title: "icon-details-group", rows: [
            createToggleRow({name: "change-icon-color-based-on-tag-colour", title: "icon-colour-title", text: "icon-colour-text"}),
            createToggleRow({name: "show-icon-badge", title: "icon-badge-title", text: "icon-badge-text"})
        ]}
    ];
}

/* ---------- Data ---------- */

function getDataGroups() {
    return [
        {title: null, rows: [
            createButtonRow({title: "export-row-title", text: "export-row-text", button: "export-dots-button", onclick: () => openExportDialog({telemetry: sendTelemetry})}),
            createButtonRow({title: "import-row-title", text: "import-row-text", button: "import-dots-button", onclick: openImport})
        ]},
        {title: null, rows: [
            createButtonRow({title: "reset-settings-title", text: "reset-settings-text", button: "reset-dots-button", onclick: resetSettings}),
            createButtonRow({title: "delete-all-title", text: "delete-all-text", button: "delete-dots-button", kind: "danger-soft", onclick: openDeleteEverything})
        ]}
    ];
}

function openImport() {
    openImportDialog({telemetry: sendTelemetry, onimported: () => refreshSettings()});
}

async function resetSettings() {
    const answer = await uiConfirm({title: getString("reset-settings-question"), body: getString("reset-settings-body"), confirm: getString("reset-button")});
    if (answer !== "confirm") return;
    await sync_local.set({"settings": {}, "last-update": getDate()});
    browser.runtime.sendMessage({"update-context-menu": false}).catch(() => {
    });
    if (canChangeShortcuts() && browser.commands.reset !== undefined) {
        for (const name of Object.keys(shortcuts)) await browser.commands.reset(name).catch(() => {
        });
    }
    sendMessageUpdateToBackground();
    await refreshSettings();
    checkTheme();
    uiToast({kind: "success", title: getString("settings-reset-done")});
    sendTelemetry("reset-settings");
}

/**
 * The only thing which can't be undone: the numbers first, a copy offered, and a box to tick
 */
async function openDeleteEverything() {
    const [result, account] = await Promise.all([sync_local.get(["websites", "websites-archive"]), readAccount()]);
    const websites = migrateWebsites(result["websites"] || {});
    const archive = migrateWebsites(result["websites-archive"] || {});
    const sure = uiCheckbox(getString("delete-all-sure"), false, (checked) => dialog.submit.disabled = !checked);
    const details = [getPlural("notes", countNotes(websites)), getPlural("archived-notes", countNotes(archive)), getPlural("screenshots", collectAttachmentIds(websites, archive).size), getString("export-all-detail")];
    const dialog = uiDialog({
        title: getString("delete-all-question"), width: 520,
        body: [
            uiNotice({kind: "danger", title: getString("delete-all-forever"), text: details.join(", ") + ". " + getString(account !== null ? "delete-all-account" : "delete-all-here")}),
            uiEl("div", {class: "settings-line"}, uiEl("span", {class: "ui-grow", text: getString("keep-copy-text")}), uiButton(getString("export-first-button"), {onclick: () => openExportDialog({telemetry: sendTelemetry})})),
            sure
        ],
        actions: [{label: getString("cancel-button")}, {label: getString("delete-all-button"), kind: "danger", disabled: true, onclick: async (opened, button) => {
            button.disabled = true;
            await deleteEverything();
            opened.close();
            uiToast({kind: "success", title: getString("delete-all-done")});
        }}]
    });
}

function deleteEverything() {
    return queueSave(async () => {
        const websites = await readNoteStore("websites");
        const archive = await readNoteStore("websites-archive");
        const ids = collectAttachmentIds(websites, archive);
        await recordDeletedNotes([websites, archive].flatMap((store) => Object.keys(store).map((url) => ({url: url, notes: store[url]["all-notes"]}))));
        await deleteAttachmentImages(Array.from(ids));
        await sync_local.set({
            "websites": {}, "websites-archive": {}, "labels-registry": normalizeLabelsRegistry(null), "settings": {}, "sticky-notes": {}, "last-update": getDate()
        });
        await sync_local.remove(["sticky-notes-coords", "sticky-notes-sizes", "sticky-notes-opacity"]);
        sendMessageUpdateToBackground();
        sendTelemetry("clear-all-notes");
    }).then(refreshSettings).then(checkTheme);
}

/* ---------- Advanced ---------- */

function getAdvancedGroups() {
    return [
        {title: "addresses-group", rows: [
            createToggleRow({name: "advanced-managing", title: "addresses-title", text: "addresses-text"}),
            createToggleRow({name: "consider-parameters", title: "parameters-title", text: "parameters-text"}),
            createToggleRow({name: "consider-sections", title: "anchors-title", text: "anchors-text"}),
            createToggleRow({name: "check-with-all-supported-protocols", title: "protocols-title", text: "protocols-text"})
        ]},
        {title: "page-text-group", rows: [
            createToggleRow({name: "save-page-content", title: "page-text-title", text: "page-text-text", onchange: (checked) => {
                saveSetting(checked ? {"save-page-content": true} : {"save-page-content": false, "search-page-content": false}).then(renderSection);
            }}),
            isSettingOn(settings_json, "save-page-content", false) ? createToggleRow({name: "search-page-content", title: "search-page-text-title", text: "search-page-text-text", sub: true}) : null
        ]},
        {title: "improve-group", text: "improve-text", rows: [
            createServerToggleRow("send-telemetry", "telemetry-title", "telemetry-text"),
            createServerToggleRow("sending-error-logs-automatically", "send-errors-title", "send-errors-text"),
            createButtonRow({title: "error-logs-title", text: "error-logs-text", button: "see-button", onclick: openErrorLogs})
        ]},
        {title: "help-group", rows: [
            createLinkRow("help", "support-help-title", links_aside_bar["help"]),
            createLinkRow("email", "support-email-title", links["support_email"]),
            createLinkRow("telegram", "support-telegram-title", links["support_telegram"]),
            createLinkRow("github", "support-github-title", links["support_github"]),
            IS_SAFARI ? null : createLinkRow("star", "support-review-title", links["review"])
        ]},
        {title: "developer-group", rows: [createApiRow()]}
    ];
}

/**
 * What is sent to the server of Notefox needs a permission, which can be taken away from the browser
 */
function createServerToggleRow(name, title, text) {
    return createToggleRow({name: name, title: title, text: text, value: isSettingOn(settings_json, name, false) && serverPermission, onchange: (checked, toggle) => {
        if (!checked) {
            saveSetting({[name]: false});
            return;
        }
        //directly inside the click: Firefox refuses the request of the permission otherwise
        requestServerPermission().then((granted) => {
            serverPermission = granted;
            if (granted) {
                saveSetting({[name]: true});
                return;
            }
            toggle.setAttribute("aria-checked", "false");
            uiToast({kind: "warning", title: getString("permission-needed-title"), text: getString("permission-server-text")});
        });
    }});
}

function createLinkRow(icon, title, url) {
    const row = uiEl("a", {class: "nf-row settings-pressable", href: url, target: "_blank", rel: "noopener"}, uiIcon(icon, 20), uiEl("span", {text: getString(title)}), uiIcon("external", 15));
    row.dataset.search = getString(title).toLowerCase();
    return row;
}

function createApiRow() {
    const custom = settings_json["api-endpoint"];
    const controls = uiEl("div", {class: "settings-controls"},
        custom ? uiButton(getString("reset-button"), {onclick: async () => {
            const result = await sync_local.get("settings");
            const saved = Object.assign({}, result["settings"]);
            delete saved["api-endpoint"];
            await sync_local.set({"settings": saved, "last-update": getDate()});
            sendMessageUpdateToBackground();
            await refreshSettings();
            showSaved();
        }}) : null,
        uiButton(getString("change-dots-button"), {onclick: async () => {
            const value = await uiPrompt({
                title: getString("api-title"), body: getString("api-warning"), label: getString("api-label"), type: "url", value: custom || API_ENDPOINT, placeholder: API_ENDPOINT, confirm: getString("save-button"),
                validate: (text) => getApiAddress(text) === null ? getString("api-invalid") : null
            });
            if (value === null) return;
            await saveSetting({"api-endpoint": getApiAddress(value)});
            renderSection();
        }}));
    const row = createRow({title: "api-title", control: controls});
    row.querySelector("span").append(uiEl("small", {class: "settings-address", text: custom || API_ENDPOINT}));
    return row;
}

const API_ENDPOINT = "https://www.notefox.eu/api/v2";

function getApiAddress(text) {
    try {
        const url = new URL(text.trim());
        if (url.protocol !== "https:" && url.protocol !== "http:") return null;
        return (url.origin + url.pathname).replace(/\/+$/, "");
    } catch (e) {
        return null;
    }
}

async function openErrorLogs() {
    const errors = await readRecords("error-logs");
    const getText = () => JSON.stringify({"notefox": getExportInformation(), "settings": settings_json, "errors": errors}, null, 2);
    const list = uiEl("div", {class: "nf-rows settings-errors"}, errors.slice(-100).reverse().map((error) => uiEl("div", {class: "nf-row"},
        uiEl("span", {}, error["error"], error["count"] > 1 ? uiEl("b", {class: "settings-error-count", dir: "ltr", text: "×" + error["count"]}) : null,
            uiEl("small", {}, error["context"] + ", " + error["notefox-version"])),
        uiEl("em", {text: datetimeToDisplay(error["last-datetime"] || error["datetime"], "auto")}))));
    const actions = [{label: getString("close-button"), kind: errors.length === 0 ? "" : "secondary"}];
    if (errors.length > 0) actions.push({label: getString("download-file-button"), kind: "", icon: "download", onclick: () => saveTextFile(getText(), "notefox-errors-" + getDate().substring(0, 10) + ".json")});
    const dialog = uiDialog({
        title: getString("error-logs-title"), width: 520,
        body: [getString("error-logs-body"), errors.length === 0 ? uiNotice({kind: "success", title: getString("error-logs-empty")}) : list,
            errors.length === 0 ? null : uiButton(getString("delete-logs-button"), {kind: "plain", icon: "trash", onclick: async () => {
                await clearRecords("error-logs");
                dialog.close();
                uiToast({kind: "success", title: getString("error-logs-deleted")});
            }})].filter(Boolean),
        first: errors.length === 0 ? null : {label: getString("copy-button"), kind: "plain", icon: "copy", onclick: async (opened, button) => {
            await navigator.clipboard.writeText(getText());
            button.lastChild.textContent = getString("copied-button");
        }},
        actions: actions
    });
}

/* ---------- The page ---------- */

function createGroup(group) {
    if (group.node !== undefined) return group.node;
    const rows = group.rows.filter((row) => row !== null);
    if (rows.length === 0) return null;
    return uiEl("section", {class: "nf-group"},
        group.title ? uiEl("h2", {text: getString(group.title)}) : null,
        group.text ? uiEl("p", {class: "settings-group-text", text: getString(group.text)}) : null,
        uiEl("div", {class: "nf-rows"}, rows));
}

function renderSections() {
    const nav = document.getElementById("settings-sections");
    if (nav.childElementCount === 0) {
        const input = uiEl("input", {type: "search", placeholder: getString("search-dots-placeholder"), "aria-label": getString("search-settings-label")});
        input.addEventListener("input", () => {
            searchText = input.value.trim().toLowerCase();
            renderSection();
        });
        input.addEventListener("keydown", (event) => {
            if (event.key !== "Escape" || input.value === "") return;
            event.preventDefault();
            input.value = "";
            searchText = "";
            renderSection();
        });
        nav.setAttribute("aria-label", getString("settings-button"));
        nav.append(uiEl("div", {class: "nf-search"}, uiEl("label", {}, uiIcon("search", 18), input)),
            uiEl("div", {class: "settings-links"}, SECTIONS.map((section) => uiEl("a", {href: "#" + section.name, "data-section": section.name}, uiIcon(section.icon, 18), uiEl("span", {text: getString(section.title)})))));
        nav.addEventListener("click", (event) => {
            const link = event.target.closest("a");
            if (link === null || input.value === "") return;
            input.value = "";
            searchText = "";
            if (link.dataset.section === currentSection) renderSection();
        });
    }
    nav.querySelectorAll("a").forEach((link) => {
        if (link.dataset.section === currentSection && searchText === "") {
            link.setAttribute("aria-current", "page");
            //on a narrow screen the sections are on one line, which scrolls
            const line = link.parentElement;
            if (line.scrollWidth > line.clientWidth) line.scrollLeft = link.offsetLeft - line.offsetLeft - (line.clientWidth - link.offsetWidth) / 2;
        } else link.removeAttribute("aria-current");
    });
}

function renderSection() {
    renderSections();
    const main = document.getElementById("settings-main");
    const section = SECTIONS.find((item) => item.name === currentSection);
    const title = searchText === "" ? getString(section.title) : getString("search-results-title");
    const content = searchText === "" ? section.groups().map(createGroup) : getSearchResults();
    main.replaceChildren(uiEl("header", {class: "settings-head"}, uiEl("h1", {text: title}),
        uiEl("span", {id: "settings-saved", class: "settings-saved", role: "status", hidden: true}, uiIcon("check", 16), getString("saved-button"))),
        ...content.filter((group) => group !== null));
    showTextPreview();
}

/**
 * The rows with all the words, under the name of their section
 */
function getSearchResults() {
    const words = searchText.split(/\s+/);
    const results = SECTIONS.map((section) => {
        const rows = section.groups().filter((group) => group.rows !== undefined).flatMap((group) => {
            const title = group.title ? getString(group.title).toLowerCase() + " " : "";
            return group.rows.filter((row) => row !== null && row.dataset.search !== "" && words.every((word) => (title + row.dataset.search).includes(word)));
        });
        return rows.length === 0 ? null : createGroup({title: section.title, rows: rows});
    }).filter((group) => group !== null);
    if (results.length > 0) return results;
    return [uiEl("div", {class: "settings-empty"}, uiIcon("search", 36), uiEl("strong", {text: getString("no-settings-title").replace("{{text}}", searchText)}), uiEl("p", {text: getString("no-settings-text")}))];
}

/**
 * The address says the section, and opens what the other pages ask for
 */
function readAddress() {
    const name = decodeURIComponent(location.hash.replace("#", ""));
    const dialogs = {"login": "account", "signup": "account", "import": "data"};
    currentSection = SECTIONS.some((section) => section.name === name) ? name : dialogs[name] || currentSection;
    renderSection();
    window.scrollTo(0, 0);
    if (dialogs[name] === undefined) return;
    //without the name of the dialog, otherwise it would open again with the page
    history.replaceState(null, "", "#" + currentSection);
    if (name === "import") openImport();
    else accountReady.then(() => {
        if (currentAccount !== null) return;
        if (name === "login") openLogin();
        else openSignup();
    });
}

async function refreshSettings() {
    const [result, commands, permission] = await Promise.all([sync_local.get("settings"), readShortcuts(), hasServerPermission()]);
    settings_json = getSettingsWithDefaults(result["settings"]);
    shortcuts = commands;
    serverPermission = permission;
    if (uiOpenPopover === null) renderSection();
}

async function renderMenu() {
    const result = await sync_local.get(["websites", "websites-archive", "labels-registry"]);
    const websites = migrateWebsites(result["websites"] || {});
    const sites = new Set(Object.keys(websites).filter((url) => url !== "**global").map((url) => getSite(url, websites[url])));
    renderPageMenu("settings", {all: countNotes(websites), sites: sites.size, folders: collectLabelsWithCounts(websites, migrateWebsites(result["websites-archive"] || {}), result["labels-registry"]).folders.length});
}

async function loaded() {
    setPageLanguage(getString("settings-title-page"));
    checkPrivacy();
    checkTheme();
    currentOS = (await browser.runtime.getPlatformInfo().catch(() => ({os: "default"}))).os;
    listenAccountProblems(() => openLogin({expired: true}));
    listenAccount();
    renderMenu();
    await refreshSettings();
    readAddress();
    window.addEventListener("hashchange", readAddress);
    browser.runtime.onMessage.addListener((message) => {
        if (!message["sync_update"] && !message["updated"]) return;
        renderMenu();
        //what the user is doing here must not disappear
        if (document.activeElement === null || document.activeElement === document.body) refreshSettings().then(checkTheme);
    });
    checkUser();
}

whenUnlocked(loaded);
