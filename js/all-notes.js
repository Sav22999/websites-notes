/**
 * "All notes": the notes and the archive, by site, by folder or all together, with search,
 * filters, selection and the editor inside the page.
 */

const all_strings = strings[languageToUse];

let sync_local = browser.storage.local;
let settings_json = {};
let stores = {"websites": {}, "websites-archive": {}};
let labels = {tags: [], folders: []};
let hasAccount = false;

const SORTS = ["date-90", "date-09", "name-az", "name-za"];
//the choices of this device only
const savedSort = localStorage.getItem("all-notes-sort");

const view = {
    section: "all", //"all", "sites", "folders"
    archive: false,
    site: null,
    folder: null,
    terms: [], //what is searched, each one with its rule: see js/note-search.js
    query: "", //the text which is being written: it counts as one more term
    sort: SORTS.includes(savedSort) ? savedSort : "date-90",
    filters: {folder: new Set(), label: new Set(), colour: new Set(), type: new Set()}
};

let items = []; //all the notes of the current store, see getItems()
let shownItems = []; //the ones shown now
const selectedKeys = new Set();
const collapsedSites = new Map();
let editing = null; //{key, item, element, editor, …} the note which is being changed
let refreshWhenDone = false;
let itemToFind = null; //a note to show as soon as the notes are loaded

function byId(id) {
    return document.getElementById(id);
}

function sendTelemetry(action, context = "all-notes.js", url = null, other = null) {
    onTelemetry(action, context, url, currentOS, other);
}

function getStoreName() {
    return view.archive ? "websites-archive" : "websites";
}

function loaded() {
    setPageLanguage(getString("all-notes-title-page"));
    checkPrivacy();
    checkTheme();
    checkOperatingSystem();
    readAddress();
    createHeader();
    listenAccountProblems(() => openSettings("#login"));
    browser.runtime.onMessage.addListener((message) => {
        if (message["sync_update"] || message["updated"]) refresh();
    });
    browser.storage.local.get("times-opened").then((result) => checkDonationAlert(result["times-opened"] || 0));
    window.addEventListener("hashchange", () => {
        readAddress();
        refresh();
    });
    //what is still being written must not be lost
    window.addEventListener("pagehide", () => {
        if (editing !== null) saveEditing();
    });
    refresh().then(checkUser);
    showServerMessages({isBusy: () => editing !== null});
}

/**
 * The part of the page to show is in the address: #sites, #folders, #archive or #note=…
 */
function readAddress() {
    const hash = location.hash.substring(1);
    if (hash.startsWith("note=")) {
        const [url, id] = decodeURIComponent(hash.substring(5)).split("\n");
        itemToFind = {url: url, id: id};
        view.section = "all";
        view.archive = false;
        clearFilters();
        view.terms = [];
        view.query = "";
        updateSearchField();
        return;
    }
    view.section = ["sites", "folders"].includes(hash) ? hash : "all";
    if (hash === "archive") view.archive = true;
}

function openSettings(hash = "") {
    location.href = "../settings/index.html" + hash;
}

/* ---------- Data ---------- */

let refreshing = null;

/**
 * Read again the notes. More requests together are only one.
 */
function refresh() {
    if (refreshing === null) {
        refreshing = saveQueue.then(async () => {
            refreshing = null;
            await load();
            if (editing !== null) {
                refreshWhenDone = true;
                updateEditing();
                return;
            }
            render();
        }).catch((e) => {
            refreshing = null;
            console.error("[all-notes.js::refresh] ", e);
            onError("all-notes.js::refresh", e.message);
        });
    }
    return refreshing;
}

async function load() {
    const result = await sync_local.get(["websites", "websites-archive", "settings", "labels-registry"]);
    ["websites", "websites-archive"].forEach((name) => {
        stores[name] = result[name] || {};
        migrateWebsites(stores[name]);
        ensureNoteIds(stores[name]);
    });
    settings_json = getSettingsWithDefaults(result["settings"]);
    applyNoteTextSettings(settings_json);
    labels = collectLabelsWithCounts(stores["websites"], stores["websites-archive"], result["labels-registry"]);
    items = getItems(stores[getStoreName()]);
    const account = (await browser.storage.sync.get("notefox-account"))["notefox-account"];
    hasAccount = !!account && account["login-id"] !== undefined;
}

/**
 * The notes one by one
 * @returns {{key: string, url: string, id: string, note: Object, entry: Object, site: string, time: number}[]}
 */
function getItems(websites) {
    const list = [];
    Object.keys(websites).forEach((url) => {
        const entry = websites[url];
        if (!entry || !Array.isArray(entry["all-notes"])) return;
        entry["all-notes"].forEach((note) => {
            if (!note || typeof note !== "object") return;
            list.push({
                key: url + "\n" + note["note-id"], url: url, id: note["note-id"], note: note, entry: entry,
                site: getSite(url, entry), time: noteDateToTime(note["last-update"])
            });
        });
    });
    return list;
}

function getSiteLabel(site) {
    return site === "**global" ? getString("global-place-text") : getReadableAddress(site);
}

/* ---------- Search and filters ---------- */

/**
 * Where the words are looked for: text, title, address, folder, labels and date of the note, and the text of the saved page
 * @returns {{note: string, page: string}}
 */
function getSearchTexts(item) {
    if (item.search === undefined) {
        const note = item.note;
        const links = ((note["notes"] || "").match(/(?:href|src)="[^"]*"/g) || []).filter((link) => link.length < 2000);
        let page = null;
        item.search = {
            note: foldText([
                note["title"] || "", noteHtmlToText(note["notes"]), links.join(" "), getReadableAddress(item.url), item.url, getNoteFolder(note), getNoteLabels(note).join(" "),
                note["last-update"] || ""
            ].join("\n")),
            //the pages can be long: only when somebody looks in them
            get page() {
                if (page === null) page = foldText(getSavedPage(note));
                return page;
            }
        };
    }
    return item.search;
}

function getSavedPage(note) {
    return typeof note["content"] === "string" ? note["content"] : "";
}

function hasSavedPages() {
    return Object.values(stores).some((websites) => getItems(websites).some((item) => getSavedPage(item.note).trim() !== ""));
}

function isSearchingPages() {
    return isSettingOn(settings_json, "search-page-content", false);
}

function isSearching() {
    return view.terms.length > 0 || view.query !== "";
}

function getTerms() {
    const written = readSearchTerm(view.query);
    return written === null ? view.terms : view.terms.concat([written]);
}

function getNoteType(item) {
    return getNotePlace(item.url, item.entry).kind;
}

function matchesFilters(item) {
    const {folder, label, colour, type} = view.filters;
    if (folder.size > 0 && !folder.has(getNoteFolder(item.note))) return false;
    if (label.size > 0) {
        const own = getNoteLabels(item.note).map((name) => name.toLowerCase());
        if (!Array.from(label).every((name) => own.includes(name.toLowerCase()))) return false;
    }
    if (colour.size > 0 && !colour.has(getNoteColour(item.note))) return false;
    if (type.size > 0 && !type.has(getNoteType(item))) return false;
    return true;
}

function countFilters() {
    return Object.values(view.filters).reduce((total, filter) => total + filter.size, 0);
}

function clearFilters() {
    Object.values(view.filters).forEach((filter) => filter.clear());
}

function getShownItems() {
    const terms = getTerms();
    const pages = isSearchingPages();
    return items.filter((item) => {
        if (view.section === "sites" && item.site !== view.site) return false;
        if (view.section === "folders" && getNoteFolder(item.note) !== view.folder) return false;
        if (!matchesFilters(item)) return false;
        return terms.length === 0 || matchesSearch(getSearchTexts(item), terms, pages);
    });
}

/**
 * Notes and groups in the chosen order, the global notes always at the beginning
 */
function getGroups(list) {
    const byName = view.sort.startsWith("name");
    const direction = view.sort === "date-09" || view.sort === "name-az" ? 1 : -1;
    const compareNotes = (a, b) => byName
        ? a.url.localeCompare(b.url) || b.time - a.time
        : (a.time - b.time) * direction || a.url.localeCompare(b.url);
    if (view.section === "folders") return [{site: null, items: list.slice().sort(compareNotes)}];
    const groups = new Map();
    list.forEach((item) => {
        if (!groups.has(item.site)) groups.set(item.site, {site: item.site, items: []});
        groups.get(item.site).items.push(item);
    });
    groups.forEach((group) => {
        group.items.sort(compareNotes);
        const times = group.items.map((item) => item.time);
        group.time = direction === 1 ? Math.min(...times) : Math.max(...times);
    });
    return Array.from(groups.values()).sort((a, b) => {
        if (a.site === "**global" || b.site === "**global") return a.site === "**global" ? -1 : 1;
        if (byName) return getSiteLabel(a.site).localeCompare(getSiteLabel(b.site)) * direction;
        return (a.time - b.time) * direction || a.site.localeCompare(b.site);
    });
}

/* ---------- Header ---------- */

const search = {input: null, clear: null, terms: null, timer: null, tags: new WeakMap()};

function createHeader() {
    const input = uiEl("input", {
        type: "search", id: "search-input", placeholder: getString("search-textbox"), "aria-label": getString("search-notes-label"), "aria-describedby": "search-hint", autocomplete: "off"
    });
    const clear = uiIconButton("close", getString("clear-search-button"), {hidden: true, size: 14, onclick: () => {
        clearSearch();
        input.focus();
    }});
    input.addEventListener("input", () => {
        clear.hidden = input.value === "" && view.terms.length === 0;
        search.terms.scrollTop = search.terms.scrollHeight;
        clearTimeout(search.timer);
        search.timer = setTimeout(readSearch, 150);
    });
    input.addEventListener("keydown", (event) => {
        //the Enter which ends a composition (Japanese, Chinese) belongs to the keyboard
        if (event.isComposing || event.keyCode === 229) return;
        if (event.key === "Escape" && input.value !== "") {
            input.value = "";
            readSearch();
        }
        if (event.key === "Enter") {
            event.preventDefault();
            addSearchTerm();
        }
        //while the key is held down to delete the text, the terms stay
        if (event.key === "Backspace" && input.value === "" && view.terms.length > 0 && !event.repeat) removeSearchTerm(view.terms[view.terms.length - 1]);
    });
    Object.assign(search, {input: input, clear: clear, terms: uiEl("span", {class: "search-terms"})});
    byId("all-notes-search").replaceChildren(uiEl("label", {for: "search-input"}, uiIcon("search", 18), search.terms, clear),
        uiButton(getString("filters-button"), {icon: "filter", id: "filters-button", "aria-expanded": "false", "aria-controls": "filters", onclick: () => {
            byId("filters").hidden = !byId("filters").hidden;
            renderHeader();
            sendTelemetry("filter-button");
        }}),
        uiEl("button", {type: "button", class: "nf-button nf-button--secondary", id: "sort-button", "aria-haspopup": "true", onclick: (event) => openSortMenu(event.currentTarget)}),
        uiButton(getString("labels-and-folders-button"), {icon: "tag", id: "labels-button", title: getString("labels-and-folders-button"), onclick: () => openLabelsDialog()}));
    updateSearchField();
    //the list of the sites and of the folders stays under the header, which can have more rows
    new ResizeObserver(() => byId("all-notes-main").style.setProperty("--header-height", byId("all-notes-header").offsetHeight + "px")).observe(byId("all-notes-header"));
}

/**
 * The terms, in the field before the text which is being written
 */
function updateSearchField() {
    if (search.input === null) return;
    clearTimeout(search.timer);
    search.timer = null;
    const tags = view.terms.map((term) => {
        if (!search.tags.has(term)) search.tags.set(term, createTermTag(term));
        const tag = search.tags.get(term);
        tag.update();
        return tag;
    });
    search.terms.querySelectorAll(".nf-term").forEach((tag) => {
        if (!tags.includes(tag)) tag.remove();
    });
    if (search.input.parentElement === null) search.terms.append(search.input);
    //the ones which are already there aren't moved: their panel can be open
    tags.filter((tag) => !tag.isConnected).forEach((tag) => search.input.before(tag));
    search.input.placeholder = getString(tags.length > 0 ? "search-add-placeholder" : "search-textbox");
    if (search.input.value.trim() !== view.query) search.input.value = view.query;
    search.clear.hidden = !isSearching();
    //with many terms the field scrolls: the text which is being written stays in view
    search.terms.scrollTop = search.terms.scrollHeight;
}

/**
 * A term with its rule. The colour is never the only sign: "must" has a check mark, "not" and the place are written
 */
function createTermTag(term) {
    const open = uiEl("button", {type: "button", class: "nf-term__rule", "aria-haspopup": "dialog", "aria-expanded": "false", onclick: () => openSearchRule(term, open)});
    const label = getString("search-term-remove-button").replace("{{text}}", () => term.text);
    const tag = uiEl("span", {}, open, uiEl("button", {type: "button", class: "nf-term__remove", title: label, "aria-label": label, onclick: () => {
        removeSearchTerm(term);
        focusSearch();
    }}, uiIcon("close", 12)));
    tag.update = () => {
        tag.className = "nf-term nf-term--" + term.mode;
        const [before, after] = getTermText(term).split("{{text}}");
        open.replaceChildren(...term.mode === "must" ? [uiIcon("check", 14)] : [], uiEl("span", {class: "nf-term__text", title: term.text}, before, uiEl("strong", {text: term.text}), after),
            ...term.mode === "not" ? [] : [uiEl("span", {class: "ui-hidden-text", text: ", " + getString("search-rule-" + term.mode)})]);
    };
    return tag;
}

/**
 * "{{text}}", "{{text}} in the page", "without {{text}}"…
 */
function getTermText(term, isListed = false) {
    if (term.mode === "not" && !isListed) return getString("search-not-" + term.where);
    return term.where === "all" ? "{{text}}" : getString("search-term-" + term.where);
}

/**
 * With the fingers the field would open the keyboard, which nobody has asked for
 */
function focusSearch() {
    if (!window.matchMedia("(pointer: coarse)").matches) search.input.focus();
}

/**
 * The rule of a term: in a panel next to it, or in a sheet at the bottom of a small screen
 */
function openSearchRule(term, anchor) {
    const title = getString("search-rule-title").replace("{{text}}", () => term.text);
    const rule = createSearchRule(term);
    if (!window.matchMedia("(max-width: 480px)").matches) {
        uiPopover(anchor, rule, {title: title, className: "nf-rule-panel"});
        return;
    }
    const dialog = uiDialog({title: title, body: [rule], focus: rule.querySelector("[aria-pressed='true']"), actions: [
        {label: getString("search-rule-remove-button"), onclick: (opened) => {
            opened.close();
            removeSearchTerm(term);
        }},
        {label: getString("done-button"), kind: ""}
    ]});
    dialog.element.parentElement.classList.add("ui-sheet");
}

function createSearchRule(term) {
    const change = (name, value) => {
        if (term[name] === value) return;
        term[name] = value;
        update();
        changeSearchTerms(view.terms, `${term.text}: ${getString((name === "mode" ? "search-rule-" : "search-where-") + value)}.`);
        uiPlacePopover();
        sendTelemetry("search-rule", "all-notes.js", null, value);
    };
    const modes = SEARCH_MODES.map((mode) => uiEl("button", {type: "button", "data-value": mode, onclick: () => change("mode", mode)},
        uiEl("strong", {text: getString("search-rule-" + mode)}), uiEl("span", {text: getString(`search-rule-${mode}-text`)})));
    const pages = hasSavedPages();
    const places = SEARCH_PLACES.map((where) => uiEl("button", {
        type: "button", "data-value": where, onclick: () => change("where", where), "aria-describedby": where === "page" && !pages ? "search-no-pages" : null
    }, getString("search-where-" + where)));
    const update = () => {
        modes.forEach((button) => button.setAttribute("aria-pressed", button.dataset.value === term.mode ? "true" : "false"));
        places.forEach((button) => {
            button.setAttribute("aria-pressed", button.dataset.value === term.where ? "true" : "false");
            //where it already looks can always be read, also when the last saved page is gone
            button.disabled = button.dataset.value === "page" && !pages && term.where !== "page";
        });
    };
    update();
    return uiEl("div", {class: "nf-rule"},
        uiEl("div", {class: "nf-rule__modes", role: "group", "aria-label": getString("search-rule-title").replace("{{text}}", () => term.text)}, modes),
        uiEl("strong", {class: "nf-rule__label", text: getString("search-where-label")}),
        uiEl("div", {class: "nf-scope", role: "group", "aria-label": getString("search-where-label")}, places),
        pages ? null : uiEl("p", {class: "nf-rule__note", id: "search-no-pages", text: getString("search-no-pages-text")}));
}

function readSearch() {
    clearTimeout(search.timer);
    search.timer = null;
    const query = search.input.value.trim();
    if (query === view.query) return;
    view.query = query;
    search.clear.hidden = !isSearching();
    render();
    if (isSearching()) uiAnnounce(getPlural("notes", shownItems.length));
}

function changeSearchTerms(terms, message = "") {
    view.terms = terms;
    view.query = search.input.value.trim();
    updateSearchField();
    render();
    uiAnnounce((message + (isSearching() ? " " + getPlural("notes", shownItems.length) : "")).trim());
}

/**
 * The text of the field becomes a term. A term which is already there takes the new rule
 */
function addSearchTerm() {
    const added = readSearchTerm(search.input.value);
    if (added === null) return;
    search.input.value = "";
    const old = view.terms.find((term) => isSameSearchTerm(term, added));
    const rule = getString("search-rule-" + added.mode) + ".";
    if (old === undefined) {
        changeSearchTerms(view.terms.concat([added]), getString("search-term-added").replace("{{text}}", () => added.text) + ". " + rule);
        return;
    }
    const isChanged = old.mode !== added.mode;
    old.mode = added.mode;
    changeSearchTerms(view.terms, isChanged ? `${old.text}: ${rule}` : "");
}

function removeSearchTerm(term) {
    changeSearchTerms(view.terms.filter((other) => other !== term), getString("search-term-removed").replace("{{text}}", () => term.text) + ".");
}

function clearSearch() {
    search.input.value = "";
    changeSearchTerms([]);
}

function openSortMenu(anchor) {
    uiMenu(anchor, SORTS.map((sort) => ({
        label: getString("sort-" + sort), checked: view.sort === sort, onclick: () => {
            view.sort = sort;
            localStorage.setItem("all-notes-sort", sort);
            render();
            window.scrollTo(0, 0);
        }
    })), {title: getString("sort-label")});
}

function renderHeader() {
    const count = countFilters();
    const button = byId("filters-button");
    button.classList.toggle("nf-button--secondary", count === 0);
    button.lastChild.textContent = count === 0 ? getString("filters-button") : getString("filters-active-button").replace("{{count}}", count);
    button.setAttribute("aria-expanded", byId("filters").hidden ? "false" : "true");
    byId("sort-button").replaceChildren(getString("sort-" + view.sort), uiIcon("chevron", 14));

    const scope = uiEl("div", {class: "nf-scope", role: "group", "aria-label": getString("notes-count-label")}, [false, true].map((archive) => uiEl("button", {
        type: "button", "aria-pressed": view.archive === archive ? "true" : "false", id: archive ? "view-archive-button" : "view-notes-button", onclick: () => {
            if (view.archive === archive) return;
            showStore(archive);
        }
    }, getString(archive ? "archive-tab-label" : "notes-count-label"))));
    const parts = [scope];
    if (items.length > 0) {
        const all = uiCheckbox(getString("select-all-button"), shownItems.length > 0 && shownItems.every((item) => selectedKeys.has(item.key)), (checked) => {
            shownItems.forEach((item) => checked ? selectedKeys.add(item.key) : selectedKeys.delete(item.key));
            renderSelection();
        });
        all.input.id = "select-all";
        all.input.indeterminate = !all.input.checked && shownItems.some((item) => selectedKeys.has(item.key));
        all.input.disabled = shownItems.length === 0;
        parts.push(all);
        if (isSearching() || count > 0) parts.push(...renderActiveFilters());
    }
    byId("all-notes-view").replaceChildren(...parts);
    renderFilters();
}

const FILTER_TYPES = {global: "global-label", domain: "domain-label", page: "page-label", address: "other-addresses-short-label"};

function getFilterLabel(kind, value) {
    if (kind === "folder") return value === "" ? getString("no-folder-label") : value;
    if (kind === "colour") return value === "none" ? getString("no-colour-label") : getColourName(value);
    if (kind === "type") return getString(FILTER_TYPES[value]);
    return value;
}

function getFilterTitle(kind) {
    return getString({folder: "folder-label", label: "labels-title", colour: "colour-label", type: "type-label"}[kind]);
}

function renderActiveFilters() {
    const parts = [];
    Object.keys(view.filters).forEach((kind) => view.filters[kind].forEach((value) => {
        const text = kind === "label" ? value : getFilterTitle(kind) + ": " + getFilterLabel(kind, value);
        parts.push(uiEl("button", {type: "button", class: "nf-tag filter-chip", title: getString("remove-filter-button"), onclick: () => {
            view.filters[kind].delete(value);
            render();
        }}, uiEl("span", {text: text}), uiIcon("close", 12)));
    }));
    if (!isSearching()) parts.push(uiEl("span", {class: "ui-muted", text: getPlural("notes-found", shownItems.length)}));
    if (countFilters() > 0) parts.push(uiEl("button", {type: "button", class: "link-button", text: getString("clear-filters-button"), onclick: () => {
        clearFilters();
        render();
    }}));
    if (isSearching()) parts.push(createSearchSummary());
    if (view.query !== "") parts.push(uiEl("span", {class: "ui-muted", id: "search-hint", text: getString("search-add-hint")}));
    return parts;
}

/**
 * How many notes are found and with what: "2 notes with vue or react, always with remote, without senior"
 */
function createSearchSummary() {
    const terms = getTerms();
    const lists = {};
    SEARCH_MODES.forEach((mode) => {
        const texts = terms.filter((term) => term.mode === mode).map((term) => getTermText(term, true).replace("{{text}}", () => term.text));
        if (texts.length > 0) lists[mode] = new Intl.ListFormat(getListLanguage(), {type: mode === "must" ? "conjunction" : "disjunction"}).format(texts);
    });
    const [before, after] = getString("search-found-" + Object.keys(lists).join("-")).split("{{notes}}")
        .map((part) => part.replace(/{{(any|must|not)}}/g, (all, mode) => lists[mode]));
    return uiEl("p", {class: "search-summary", dir: "auto"}, before, uiEl("strong", {text: getPlural("notes", shownItems.length)}), after);
}

/**
 * Browsers don't know how to write lists in Interlingua, and Italian has the same words
 */
function getListLanguage() {
    return Intl.ListFormat.supportedLocalesOf([languageToUse]).length > 0 ? languageToUse : "it";
}

function renderFilters() {
    const panel = byId("filters");
    if (panel.hidden) return;
    const used = new Set(items.map((item) => getNoteColour(item.note)));
    const values = {
        folder: labels.folders.map((folder) => folder.name).concat([""]),
        label: labels.tags.map((tag) => tag.name),
        colour: NOTE_COLOURS.filter((colour) => used.has(colour) || view.filters.colour.has(colour)).concat(["none"]),
        type: Object.keys(FILTER_TYPES)
    };
    const focused = panel.contains(document.activeElement) ? document.activeElement.dataset.filter : null;
    panel.replaceChildren(...Object.keys(values).map((kind) => uiEl("div", {role: "group", "aria-label": getFilterTitle(kind)}, uiEl("strong", {text: getFilterTitle(kind)}), uiEl("div", {}, values[kind].map((value) => {
        const active = view.filters[kind].has(value);
        return uiEl("button", {type: "button", class: "nf-tag", "aria-pressed": active ? "true" : "false", "data-filter": kind + ":" + value, onclick: () => {
            if (active) view.filters[kind].delete(value);
            else view.filters[kind].add(value);
            render();
        }}, active ? uiIcon("check", 14) : (kind === "colour" ? uiSwatch(value) : null), uiEl("span", {text: getFilterLabel(kind, value)}));
    }), values[kind].length === 0 ? uiEl("span", {class: "ui-muted", text: getString("no-tags-available")}) : null))));
    if (focused !== null) panel.querySelector(`[data-filter="${CSS.escape(focused)}"]`)?.focus({preventScroll: true});
}

/* ---------- Sections ---------- */

async function showStore(archive) {
    await finishEditing();
    view.archive = archive;
    selectedKeys.clear();
    items = getItems(stores[getStoreName()]);
    render();
    window.scrollTo(0, 0);
}

async function showSection(section) {
    await finishEditing();
    if (section === view.section) {
        window.scrollTo(0, 0);
        return;
    }
    view.section = section;
    history.replaceState(null, "", section === "all" ? location.pathname : "#" + section);
    selectedKeys.clear();
    render();
    window.scrollTo(0, 0);
}

function getSites() {
    const counts = new Map();
    items.forEach((item) => counts.set(item.site, (counts.get(item.site) || 0) + 1));
    return Array.from(counts, ([site, count]) => ({value: site, label: getSiteLabel(site), count: count, icon: site === "**global" ? "all-notes" : "site"}))
        .sort((a, b) => (b.value === "**global") - (a.value === "**global") || a.label.localeCompare(b.label));
}

function getFolders() {
    const counts = new Map(labels.folders.map((folder) => [folder.name, 0]));
    counts.set("", 0);
    items.forEach((item) => counts.set(getNoteFolder(item.note), (counts.get(getNoteFolder(item.note)) || 0) + 1));
    return Array.from(counts, ([name, count]) => ({value: name, label: name === "" ? getString("no-folder-label") : name, count: count, icon: "folder"}))
        .sort((a, b) => (a.value === "") - (b.value === "") || a.label.localeCompare(b.label));
}

/**
 * The menu and, for the sites and the folders, the list to choose from
 */
function renderSections() {
    const sites = getSites();
    const folders = getFolders();
    renderPageMenu(view.section, {
        all: items.length, sites: sites.filter((site) => site.value !== "**global").length, folders: folders.filter((folder) => folder.value !== "").length
    }, showSection);
    const list = byId("sections-list");
    list.hidden = view.section === "all";
    if (list.hidden) return;
    const [name, values] = view.section === "sites" ? ["site", sites] : ["folder", folders];
    if (!values.some((item) => item.value === view[name])) {
        const first = values.find((item) => item.count > 0 && item.value !== "**global") || values[0];
        view[name] = first !== undefined ? first.value : null;
    }
    const scroll = list.scrollTop;
    const hadFocus = list.contains(document.activeElement);
    list.setAttribute("aria-label", getString(view.section + "-title"));
    list.hidden = values.length === 0;
    list.replaceChildren(uiEl("strong", {text: getString(view.section + "-title")}), ...values.map((item) => uiEl("button", {
        type: "button", "aria-current": item.value === view[name] ? "true" : null, title: item.label, onclick: async () => {
            await finishEditing();
            view[name] = item.value;
            selectedKeys.clear();
            render();
            if (window.scrollY > byId("all-notes-main").offsetTop) window.scrollTo(0, 0);
        }
    }, uiIcon(item.icon, 17), uiEl("span", {text: item.label}), uiEl("small", {text: String(item.count)}))));
    list.scrollTop = scroll;
    if (hadFocus) list.querySelector("[aria-current]")?.focus({preventScroll: true});
}

/* ---------- List ---------- */

const CARDS_AT_ONCE = 40;
let renderToken = 0;

function render() {
    renderSections();
    shownItems = getShownItems();
    //the notes hidden by the filters are unselected, otherwise an action would reach them unseen
    const shown = new Set(shownItems.map((item) => item.key));
    selectedKeys.forEach((key) => {
        if (!shown.has(key)) selectedKeys.delete(key);
    });
    renderHeader();
    renderList();
    renderSelection();
}

function renderList() {
    const token = ++renderToken;
    const list = byId("all-notes-list");
    //the height stays the same while the notes are created again, so that the page doesn't move
    list.style.minHeight = list.offsetHeight + "px";
    const root = document.createDocumentFragment();
    if (shownItems.length === 0) {
        root.append(createEmptyState());
        list.replaceChildren(root);
        list.style.minHeight = "";
        return;
    }
    if (view.section === "folders") root.append(uiEl("h2", {text: getFilterLabel("folder", view.folder)}));
    const queue = [];
    getGroups(shownItems).forEach((group) => {
        const cards = uiEl("div", {class: "nf-cards"});
        if (group.site === null || group.site === "**global") root.append(cards);
        else root.append(createSiteGroup(group, cards));
        group.items.forEach((item) => queue.push([cards, item]));
    });
    const next = () => {
        if (token !== renderToken) return;
        //the notes added now could be reached behind a note as large as the window
        if (editing !== null && editing.leave !== null) {
            setTimeout(next, 200);
            return;
        }
        queue.splice(0, CARDS_AT_ONCE).forEach(([cards, item]) => cards.append(createCard(item)));
        showFinishedCard();
        if (queue.length > 0) {
            if (document.hidden) setTimeout(next);
            else requestAnimationFrame(next);
            return;
        }
        list.style.minHeight = "";
        showItemToFind();
    };
    list.replaceChildren(root);
    next();
}

function showItemToFind() {
    if (itemToFind === null) return;
    const item = items.find((candidate) => candidate.url === itemToFind.url && (candidate.id === itemToFind.id || !itemToFind.id));
    itemToFind = null;
    const card = item !== undefined ? getCard(item.key) : null;
    if (card === null) return;
    const group = card.closest(".notes-group");
    if (group !== null) setCollapsed(group, false);
    card.classList.add("found");
    card.scrollIntoView({block: "center"});
    setTimeout(() => card.classList.remove("found"), 2500);
}

function createEmptyState() {
    const state = (icon, title, text, ...buttons) => uiEl("div", {class: "nf-empty"}, uiIcon(icon, 56), uiEl("h2", {text: title}), text ? uiEl("p", {text: text}) : null, uiEl("div", {}, buttons));
    if (isSearching() || countFilters() > 0) {
        const clear = uiButton(getString(isSearching() ? "clear-search-button" : "clear-filters-button"), {kind: "", onclick: () => {
            clearFilters();
            clearSearch();
        }});
        const other = uiButton(getString(view.archive ? "search-notes-button" : "search-archive-button"), {onclick: () => showStore(!view.archive)});
        const terms = getTerms();
        const isSimple = terms.every((term) => term.mode === "any" && term.where === "all");
        const title = !isSearching() ? getString("no-results-filters-title")
            : isSimple ? getString("no-results-title").replace("{{text}}", () => terms.map((term) => term.text).join(", ")) : getString("no-results-rules-title");
        return state("search", title, "", other, clear);
    }
    if (view.archive) return state("archive", getString("archive-empty-title"), getString("archive-empty-text"));
    if (view.section === "folders" && items.length > 0) return state("folder", getString("folder-empty-title"), getString("folder-empty-text"));
    return state("all-notes", getString("first-note-title"), getString("first-note-text"),
        uiButton(getString("import-file-button"), {onclick: () => openSettings("#import")}),
        ...hasAccount ? [] : [uiButton(getString("sign-in-sync-button"), {kind: "", onclick: () => openSettings("#login")})]);
}

function isCollapsed(site) {
    if (isSearching() || countFilters() > 0 || view.section !== "all") return false;
    return collapsedSites.has(site) ? collapsedSites.get(site) : !isSettingOn(settings_json, "expand-all-websites", true);
}

function setCollapsed(group, collapsed) {
    group.querySelector(".nf-cards").hidden = collapsed;
    group.querySelector(".notes-group-head > button").setAttribute("aria-expanded", collapsed ? "false" : "true");
}

function createSiteGroup(group, cards) {
    const label = getSiteLabel(group.site);
    const element = uiEl("section", {class: "notes-group", "aria-label": label, "data-site": group.site});
    const toggle = uiIconButton("chevron", getString("show-hide-notes-button").replace("{{site}}", label), {size: 16, onclick: () => {
        const collapsed = !cards.hidden;
        collapsedSites.set(group.site, collapsed);
        setCollapsed(element, collapsed);
    }});
    const select = uiEl("input", {type: "checkbox", "aria-label": getString("select-site-label").replace("{{site}}", label), onchange: () => {
        group.items.forEach((item) => select.checked ? selectedKeys.add(item.key) : selectedKeys.delete(item.key));
        renderSelection();
    }});
    element.append(uiEl("div", {class: "notes-group-head", onclick: (event) => {
        if (event.target.closest("a, button, .ui-check") === null) toggle.click();
    }}, toggle,
        uiEl("span", {class: "ui-check note-select"}, select),
        uiEl("a", {href: isUrlSupported(group.site) ? group.site : null, text: label, onclick: (event) => {
            event.preventDefault();
            openSite(group.site);
        }}),
        uiEl("small", {text: getPlural("notes", group.items.length)}),
        uiIconButton("more", getString("site-actions-label"), {onclick: (event) => uiMenu(event.currentTarget, [
            {label: getString("open-site-button"), icon: "external", disabled: !isUrlSupported(group.site), onclick: () => openSite(group.site)},
            {label: getString("select-site-notes-button"), icon: "check", onclick: () => {
                group.items.forEach((item) => selectedKeys.add(item.key));
                renderSelection();
            }},
            null,
            {label: getString(view.archive ? "unarchive-selected-button" : "archive-all-button"), icon: view.archive ? "up" : "archive", onclick: () => moveItems(group.items)},
            {label: getString("export-title"), icon: "export", onclick: () => exportItems(group.items)},
            {label: getString("delete-all-button"), icon: "trash", danger: true, onclick: () => deleteItems(group.items, group.site)}
        ])})), cards);
    setCollapsed(element, isCollapsed(group.site));
    return element;
}

function openSite(site) {
    if (!isUrlSupported(site)) return;
    browser.tabs.create({url: site.replace(/\*$/, "")});
    sendTelemetry("open-website", "all-notes.js", site);
}

function getCard(key) {
    return byId("all-notes-list").querySelector(`[data-key="${CSS.escape(key)}"]`);
}

/* ---------- Card ---------- */

function getPlaceText(place) {
    if (place.kind === "global") return getString("global-place-text");
    if (place.kind === "domain") return getString("domain-place-text");
    if (place.kind === "address") return getString("address-place-text").replace("{{address}}", place.address.replace(/\*$/, ""));
    return getString("page-label") + ", " + place.address;
}

function createPlace(item) {
    const place = getNotePlace(item.url, item.entry);
    const canOpen = place.kind !== "global" && isUrlSupported(item.url);
    return uiEl(canOpen ? "a" : "span", {
        class: "nf-note-card__where", href: canOpen ? item.url.replace(/\*$/, "") : null, title: canOpen ? getString("open-page-button") : null, onclick: (event) => {
            event.preventDefault();
            if (canOpen) openSite(item.url);
        }
    }, uiIcon(place.kind === "global" ? "all-notes" : place.icon, 14), uiEl("span", {text: getPlaceText(place)}));
}

function setCardColour(card, note) {
    const colour = getNoteColour(note);
    card.classList.toggle("nf-note-card--no-color", colour === "none");
    if (colour === "none") card.style.removeProperty("--note");
    else card.style.setProperty("--note", colour);
}

function createTagsRow(item, isEditing = false) {
    const row = uiEl("div", {class: "full-note-tags"});
    const change = async (action) => {
        await changeNotes(getStoreName(), [item], action);
        await reloadItem(item);
    };
    row.update = () => renderNoteTags(row, () => item.note, {
        removable: true,
        oncolour: (colour) => {
            change((note) => note["tag-colour"] = colour);
            sendTelemetry("change-tag-colour", "all-notes.js", item.url, colour);
        },
        onfolder: (folder) => change((note) => note["tag-folder"] = folder),
        onlabel: (name, add) => change((note) => setNoteLabel(note, name, add)),
        onlabelopen: isEditing ? null : (name) => {
            const label = labels.tags.find((tag) => tag.name.toLowerCase() === name.toLowerCase());
            view.filters.label.add(label !== undefined ? label.name : name);
            render();
            window.scrollTo(0, 0);
        }
    });
    row.update();
    return row;
}

/**
 * Only the row of the labels, the colour and the date of the card change: its panel can stay open
 */
async function reloadItem(item) {
    await load();
    const fresh = items.find((candidate) => candidate.key === item.key);
    if (fresh === undefined) {
        refresh();
        return;
    }
    Object.assign(item, fresh, {search: undefined});
    shownItems = shownItems.map((shown) => shown.key === item.key ? item : shown);
    const card = getCard(item.key);
    if (card === null) return;
    card.querySelector(".full-note-tags").update();
    setCardColour(card, item.note);
    const time = card.querySelector("time");
    if (time !== null) time.textContent = datetimeToDisplay(item.note["last-update"]);
    if (editing !== null) refreshWhenDone = true;
    else renderSections();
}

function createCard(item) {
    if (editing !== null && editing.key === item.key) {
        editing.item = item;
        return editing.element;
    }
    const note = item.note;
    const {title} = getNoteTitleAndText(note);
    const hasTitle = (note["title"] || "").trim() !== "";
    const card = uiEl("article", {class: "nf-note-card full-note", "data-key": item.key, "aria-label": title});
    setCardColour(card, note);
    const select = uiEl("input", {type: "checkbox", "aria-label": getString("select-note-label").replace("{{title}}", title), onchange: () => {
        if (select.checked) selectedKeys.add(item.key);
        else selectedKeys.delete(item.key);
        renderSelection();
    }});
    const text = uiEl("div", {class: "ui-note full-note-text", dir: "auto"});
    text.innerHTML = safeNoteHtml(note["notes"]);
    text.classList.toggle("ui-word-wrap-off", isSettingOn(settings_json, "disable-word-wrap", false));
    const name = uiEl("h3", {class: "nf-note-card__title", title: hasTitle ? title : null, text: hasTitle ? title : ""});
    const place = createPlace(item);
    const terms = getTerms();
    const words = getWordsToMark(terms);
    if (words.length > 0) [text, name, place].forEach((part) => highlightWords(part, words));
    const phrase = terms.length > 0 ? findPagePhrase(getSearchTexts(item), getSavedPage(note), terms, isSearchingPages()) : null;
    listenNoteLinks(text, () => settings_json, sendTelemetry);
    const attachments = getNoteAttachments(note);

    card.append(...[
        uiEl("div", {class: "full-note-head"}, uiEl("span", {class: "ui-check note-select"}, select), name, createActions(item)),
        text,
        attachments.length > 0 ? uiEl("div", {class: "full-note-attachments"}, createAttachmentThumbs(attachments, (all, index) => openCardAttachment(item, all, index))) : null,
        phrase !== null ? createPagePhrase(phrase, terms) : null,
        place,
        uiEl("div", {class: "full-note-foot"}, createTagsRow(item), uiEl("time", {text: note["last-update"] ? datetimeToDisplay(note["last-update"]) : ""}))
    ].filter((part) => part !== null));
    return card;
}

function createActions(item) {
    const edit = () => startEditing(item);
    const move = () => moveItems([item]);
    const actions = view.archive
        ? [uiButton(getString("unarchive-selected-button"), {icon: "up", onclick: move})]
        : [uiButton(getString("edit-notes-button"), {icon: "edit", onclick: edit})];
    if (item.note["content"]) actions.push(uiIconButton("file", getString("show-content-button"), {size: 17, onclick: () => showSavedPage(item)}));
    actions.push(uiIconButton("expand", getString("fullscreen-button"), {size: 17, class: "full-note-expand", onclick: () => startEditing(item, true)}));
    actions.push(uiIconButton("copy", getString("copy-notes-button"), {size: 17, onclick: (event) => copyNote(item, event.currentTarget)}));
    actions.push(view.archive
        ? uiIconButton("edit", getString("edit-notes-button"), {size: 17, onclick: edit})
        : uiIconButton("archive", getString("archive-selected-button"), {size: 17, onclick: move}));
    actions.push(uiIconButton("trash", getString("delete-note-button"), {size: 17, onclick: () => deleteItems([item])}));
    return uiEl("div", {class: "full-note-actions"}, actions);
}

function highlightWords(root, words) {
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    const texts = [];
    while (walker.nextNode()) texts.push(walker.currentNode);
    texts.forEach((text) => {
        const found = findSearchWords(text.data, words);
        if (found.length === 0) return;
        const parts = [];
        let last = 0;
        found.forEach(([start, end]) => {
            parts.push(text.data.slice(last, start), uiEl("mark", {class: "search-result", text: text.data.slice(start, end)}));
            last = end;
        });
        text.replaceWith(...parts, text.data.slice(last));
    });
}

/**
 * Why the note is in the list, when a word is only in its saved page
 */
function createPagePhrase(phrase, terms) {
    const [before, after] = getString("search-saved-page-text").split("{{text}}");
    const text = uiEl("span", {text: phrase});
    highlightWords(text, Array.from(new Set(terms.filter((term) => term.mode !== "not" && term.where !== "note").flatMap((term) => term.words))));
    return uiEl("p", {class: "full-note-phrase", dir: "auto"}, before, text, after);
}

/**
 * With the formats where they can be pasted, otherwise only the text
 */
async function copyNote(item, button) {
    const html = cleanNoteHtml(item.note["notes"]);
    const text = noteHtmlToText(item.note["notes"]);
    try {
        await navigator.clipboard.write([new ClipboardItem({"text/html": new Blob([html], {type: "text/html"}), "text/plain": new Blob([text], {type: "text/plain"})})]);
    } catch (e) {
        await navigator.clipboard.writeText(text);
    }
    button.replaceChildren(uiIcon("check", 17));
    button.title = getString("copied-button");
    button.setAttribute("aria-label", button.title);
    setTimeout(() => {
        button.replaceChildren(uiIcon("copy", 17));
        button.title = getString("copy-notes-button");
        button.setAttribute("aria-label", button.title);
    }, 2500);
    sendTelemetry("copy-notes", "all-notes.js", item.url);
}

function showSavedPage(item) {
    uiDialog({title: getString("show-content-button"), width: 780, body: [uiEl("div", {class: "saved-page-text", text: item.note["content"]})], actions: [{label: getString("close-button"), kind: ""}]});
    sendTelemetry("show-content", "all-notes.js", item.url);
}

function openCardAttachment(item, attachments, index) {
    openAttachmentViewer(attachments, index, {
        confirmDelete: !isSettingOn(settings_json, "disable-confirmation-popup", false),
        onshow: async (attachment) => {
            //the page is opened in a new tab: the access to the websites is needed to highlight there
            if (!(await requestPagePermission(attachment.page))) return;
            browser.runtime.sendMessage({
                from: "attachments", type: "show", id: attachment.id, anchor: attachment.anchor, tabId: null, pageUrl: attachment.page,
                strings: {missing: getString("screenshot-element-missing")}
            }).catch(() => null);
        },
        onchange: async (id, action) => {
            await changeNoteAttachment(getStoreName(), item, id, action);
            sendTelemetry("screenshot-" + action, "all-notes.js");
            refresh();
        }
    });
}

/* ---------- Edit ---------- */

/**
 * @param fullscreen {boolean} - the note is opened as large as the window, see openFullscreen()
 */
async function startEditing(item, fullscreen = false) {
    await finishEditing();
    if (search.timer !== null) readSearch();
    const note = item.note;
    const store = getStoreName();
    const card = getCard(item.key);
    if (card === null) return;
    const title = uiEl("input", {type: "text", class: "full-note-title", "aria-label": getString("note-title-label"), placeholder: getString("title-notes-placeholder")});
    title.value = note["title"] || "";
    const saved = uiEl("span", {class: "full-note-saved", role: "status"});
    const expand = uiIconButton("expand", getString("fullscreen-button"), {size: 17, class: "full-note-expand", onclick: () => {
        if (editing.leave === null) openFullscreen();
        else closeFullscreen();
    }});
    //with the mouse the cursor stays in the text
    expand.addEventListener("mousedown", (event) => event.preventDefault());
    const done = uiButton(getString("done-button"), {kind: "", icon: "check", class: "full-note-done", onclick: () => finishEditing()});
    const text = uiEl("div", {
        class: "ui-note full-note-text", contenteditable: "true", role: "textbox", "aria-multiline": "true", dir: "auto",
        "aria-label": getString("note-text-label"), "data-placeholder": getString("notes-placeholder")
    });
    text.classList.toggle("ui-word-wrap-off", isSettingOn(settings_json, "disable-word-wrap", false));
    const bar = uiEl("div", {class: "nf-format", role: "toolbar", "aria-label": getString("formatting-label")});
    const attachments = uiEl("div", {class: "full-note-attachments"});
    const element = uiEl("article", {class: "nf-note-card full-note editing", "data-key": item.key, "aria-label": getNoteTitleAndText(note).title},
        uiEl("div", {class: "full-note-head"}, title, saved, expand, done), text, bar, attachments);
    if (item.url !== "**global") element.append(uiEl("div", {class: "full-note-foot"}, createPlace(item), uiEl("button", {
        type: "button", class: "link-button", text: getString("change-address-button"), onclick: () => changeAddress(item)
    })));
    element.append(uiEl("div", {class: "full-note-foot"}, createTagsRow(item, true), uiEl("time", {text: note["last-update"] ? datetimeToDisplay(note["last-update"]) : ""})));
    setCardColour(element, note);
    editing = {
        key: item.key, item: item, store: store, element: element, title: title, text: text, saved: saved, expand: expand, attachments: attachments,
        html: note["notes"] || "", //the last text which has been saved or read
        shown: null, //the title and the text on the page, when they were saved or read
        canBeEmpty: noteHtmlToText(note["notes"]).trim() === "",
        changed: false, leave: null, fromCard: !fullscreen
    };
    editing.editor = createNoteEditor(text, {
        bar: bar, wide: true, settings: () => settings_json, onchange: () => saveEditing(), telemetry: sendTelemetry,
        onspellcheck: (on) => {
            settings_json["spellcheck-detection"] = on;
            changeSettings({"spellcheck-detection": on});
        }
    });
    editing.editor.setContent(note["notes"] || "");
    editing.shown = getEditingShown();
    editing.editor.renderBar();
    renderEditingAttachments();
    title.addEventListener("input", () => saveEditing());
    title.addEventListener("keydown", (event) => {
        if (event.key === "Enter" && !event.isComposing) {
            event.preventDefault();
            editing.editor.focusEnd();
        }
    });
    element.addEventListener("keydown", (event) => {
        if (event.key === "Escape" && !event.defaultPrevented) finishEditing();
    });
    card.replaceWith(element);
    if (fullscreen) {
        openFullscreen();
        //a long note is read from its beginning
        editing.editor.setCaret([0, 0]);
        text.scrollTop = 0;
        element.scrollTop = 0;
    } else editing.editor.focusEnd();
    sendTelemetry("start-edit-notes", "all-notes.js", item.url);
}

function getEditingShown() {
    return editing.title.value + "\n" + editing.text.innerHTML;
}

function renderEditingAttachments() {
    const attachments = getNoteAttachments(editing.item.note);
    const row = editing.attachments;
    const signature = JSON.stringify(attachments.map((attachment) => attachment.id));
    if (row.dataset.signature === signature) return;
    row.dataset.signature = signature;
    row.hidden = attachments.length === 0;
    row.replaceChildren(...createAttachmentThumbs(attachments, (all, index) => openCardAttachment(editing.item, all, index)));
}

/* ---------- Full screen ---------- */

function setExpandButton(icon, label) {
    editing.expand.replaceChildren(uiIcon(icon, 17));
    editing.expand.title = getString(label);
    editing.expand.setAttribute("aria-label", editing.expand.title);
}

/**
 * The note which is being changed becomes as large as the window. It's the same element of the
 * list: text, cursor and undo go on from where they were.
 */
function openFullscreen() {
    editing.leave = uiFullscreen(editing.element, closeFullscreen);
    setExpandButton("close", "fullscreen-close-button");
    if (editing.fromCard) {
        if (!editing.element.contains(document.activeElement)) editing.editor.focusEnd();
        showCaret();
    }
    sendTelemetry("open-fullscreen-notes", "all-notes.js", editing.item.url);
}

/**
 * A note opened from the list goes back to the list, one which was already being changed there goes on
 */
function closeFullscreen() {
    if (editing === null || editing.leave === null) return;
    if (!editing.fromCard) {
        finishEditing(true);
        return;
    }
    leaveFullscreen();
    saveEditing();
}

function leaveFullscreen() {
    if (editing === null || editing.leave === null) return;
    const {leave} = editing;
    const scroll = window.scrollY;
    editing.leave = null;
    leave();
    setExpandButton("expand", "fullscreen-button");
    window.scrollTo(window.scrollX, scroll);
}

/**
 * The line of the cursor in the part of the text which is seen
 */
function showCaret() {
    const selection = window.getSelection();
    if (selection.rangeCount === 0) return;
    const range = selection.getRangeAt(0);
    const rect = range.getClientRects()[0] || (range.startContainer.nodeType === Node.ELEMENT_NODE ? range.startContainer : range.startContainer.parentElement).getBoundingClientRect();
    const {text, element} = editing;
    const box = text.scrollHeight > text.clientHeight ? text : element;
    const area = box.getBoundingClientRect();
    if (rect.top < area.top || rect.bottom > area.bottom) box.scrollTop += rect.top - area.top - area.height / 2;
}

/* ---------- Save ---------- */

let waitingEdit = null;

function isEditedTextEmpty(text) {
    return text.innerHTML === "" || text.innerHTML === "<br>";
}

/**
 * A note without a text can't exist: while it's empty nothing is saved, see finishEditing(). Only the
 * notes which were already like this, for example with only a title or a screenshot, stay.
 */
function saveEditing() {
    if (editing === null) return saveQueue;
    const empty = isEditedTextEmpty(editing.text);
    if (empty && !editing.canBeEmpty) return saveQueue;
    //what hasn't been touched isn't written again: it could be written in another way, or be older
    const shown = getEditingShown();
    if (shown === editing.shown) return saveQueue;
    editing.shown = shown;
    editing.changed = true;
    const {item, store, saved, element} = editing;
    const values = {html: empty ? "" : editing.text.innerHTML, title: editing.title.value};
    editing.html = values.html;
    if (waitingEdit !== null && waitingEdit.key === item.key) {
        Object.assign(waitingEdit.values, values);
        return saveQueue;
    }
    waitingEdit = {key: item.key, values: values};
    const waiting = waitingEdit;
    return queueSave(async () => {
        if (waitingEdit === waiting) waitingEdit = null;
        const websites = await readNoteStore(store);
        const note = findNote(websites, item.url, item.id);
        if (note === undefined) return;
        if (note["notes"] === waiting.values.html && (note["title"] || "") === waiting.values.title) return;
        note["notes"] = waiting.values.html;
        if (waiting.values.title !== "" || note["title"] !== undefined) note["title"] = waiting.values.title;
        note["last-update"] = getChangeDate(websites[item.url]);
        await writeNoteStores({[store]: websites});
        saved.textContent = getString("saved-now-text");
        element.querySelector("time").textContent = datetimeToDisplay(note["last-update"]);
    });
}

/**
 * The note has been changed somewhere else while it's open here
 */
function updateEditing() {
    const fresh = items.find((item) => item.key === editing.key);
    if (fresh === undefined) {
        leaveFullscreen();
        const taken = editing;
        editing = null;
        taken.element.remove();
        render();
        return;
    }
    Object.assign(editing.item, fresh, {search: undefined});
    const html = fresh.note["notes"] || "";
    if (waitingEdit === null && html !== editing.html && (editing.html === "" || !isEditedTextEmpty(editing.text))) {
        const caret = document.activeElement === editing.text ? editing.editor.getCaret() : null;
        editing.editor.setContent(html);
        editing.html = html;
        editing.shown = getEditingShown();
        if (caret !== null) editing.editor.setCaret(caret);
    }
    if (document.activeElement !== editing.title && waitingEdit === null && editing.title.value !== (fresh.note["title"] || "")) {
        const same = getEditingShown() === editing.shown;
        editing.title.value = fresh.note["title"] || "";
        if (same) editing.shown = getEditingShown();
    }
    editing.element.querySelector(".full-note-tags").update();
    editing.element.querySelector("time").textContent = fresh.note["last-update"] ? datetimeToDisplay(fresh.note["last-update"]) : "";
    renderEditingAttachments();
    setCardColour(editing.element, fresh.note);
}

let finishedCard = null; //{key, show} the note which was being changed, as soon as it's in the list again

function showFinishedCard() {
    const card = finishedCard === null ? null : getCard(finishedCard.key);
    if (card === null) return;
    const {show} = finishedCard;
    finishedCard = null;
    show(card);
}

/**
 * @param focus {boolean} - true to put the focus on the button of the note which opens it as large as the window
 */
async function finishEditing(focus = false) {
    if (editing === null) return;
    leaveFullscreen();
    const {item, text, element, canBeEmpty} = editing;
    const empty = isEditedTextEmpty(text) && !canBeEmpty;
    if (!empty) saveEditing();
    const same = !editing.changed && !refreshWhenDone;
    editing = null;
    refreshWhenDone = false;
    await saveQueue;
    sendTelemetry("finish-edit-notes", "all-notes.js", item.url);
    if (empty) {
        await removeItems([item], false);
        return;
    }
    const showFocus = (card) => {
        if (focus) card.querySelector(".full-note-expand").focus({preventScroll: true});
    };
    if (same) {
        const card = createCard(item);
        element.replaceWith(card);
        renderSelection();
        showFocus(card);
        return;
    }
    await load();
    const fresh = items.find((candidate) => candidate.key === item.key);
    if (fresh === undefined) {
        render();
        return;
    }
    const card = createCard(fresh);
    element.replaceWith(card);
    //the note can go to another place of the list (date, folder, filters) without moving the page
    const top = card.getBoundingClientRect().top;
    finishedCard = {key: item.key, show: (moved) => {
        if (top > 0) window.scrollBy(0, moved.getBoundingClientRect().top - top);
        showFocus(moved);
    }};
    render();
}

/**
 * All the notes of an address go to another page or site, as in the 5.1
 */
async function changeAddress(item) {
    const store = getStoreName();
    await saveEditing();
    const countNotes = (url) => (stores[store][url] && stores[store][url]["all-notes"] || []).length;
    const count = countNotes(item.url);
    const address = await uiPrompt({
        title: getString(count > 1 ? "change-address-button" : "change-address-title"),
        body: count > 1 ? getString("change-address-all-text").replace("{{notes}}", getPlural("notes", count)) : getString("change-address-text"),
        label: getString("link-url-label"), value: item.url, confirm: getString("save-button"),
        validate: (value) => normalizeNoteAddress(value, item.site) === null ? getString("address-not-valid-error") : null,
        describe: (value) => {
            const target = normalizeNoteAddress(value, item.site);
            if (target === null || target.url === item.url) return [];
            const there = countNotes(target.url);
            return [getString("change-address-to-text").replace("{{address}}", () => target.url)]
                .concat(there > 0 ? [getString("change-address-there-text").replace("{{notes}}", getPlural("notes", there))] : []);
        }
    });
    if (address === null) return;
    const target = normalizeNoteAddress(address, item.site);
    if (target.url === item.url) return;
    const moved = await moveNotesToAddress(store, item.url, target);
    leaveFullscreen();
    editing = null;
    const current = moved.notes.find((note) => note.before["note-id"] === item.id);
    if (current !== undefined) itemToFind = {url: target.url, id: current.after["note-id"]};
    await refresh();
    if (moved.notes.length === 0) return;
    uiToast({
        kind: "success", title: getPlural("notes-moved", moved.notes.length),
        action: {label: getString("undo-button"), onclick: async () => {
            await moveNotesBack(moved);
            itemToFind = {url: item.url, id: item.id};
            refresh();
        }}
    });
}

/* ---------- Selection ---------- */

function getSelectedItems() {
    return shownItems.filter((item) => selectedKeys.has(item.key));
}

function renderSelection() {
    const list = byId("all-notes-list");
    list.querySelectorAll(".full-note:not(.editing)").forEach((card) => {
        const checked = selectedKeys.has(card.dataset.key);
        card.classList.toggle("selected", checked);
        card.querySelector(".note-select input").checked = checked;
    });
    const bySite = new Map();
    shownItems.forEach((item) => {
        const count = bySite.get(item.site) || [0, 0];
        bySite.set(item.site, [count[0] + 1, count[1] + (selectedKeys.has(item.key) ? 1 : 0)]);
    });
    list.querySelectorAll(".notes-group").forEach((group) => {
        const [all, checked] = bySite.get(group.dataset.site) || [0, 0];
        const input = group.querySelector(".notes-group-head input");
        input.checked = all > 0 && checked === all;
        input.indeterminate = checked > 0 && checked < all;
    });
    const selected = getSelectedItems();
    const selectAll = byId("select-all");
    if (selectAll !== null) {
        selectAll.checked = selected.length > 0 && selected.length === shownItems.length;
        selectAll.indeterminate = selected.length > 0 && !selectAll.checked;
    }
    const bar = byId("selection-bar");
    list.classList.toggle("with-selection", selected.length > 0);
    bar.hidden = selected.length === 0;
    if (bar.hidden) return;
    const count = uiEl("strong", {role: "status", text: getPlural("notes-selected", selected.length)});
    if (bar.childElementCount > 0 && bar.dataset.archive === String(view.archive)) {
        bar.firstChild.replaceWith(count);
        return;
    }
    bar.dataset.archive = String(view.archive);
    bar.setAttribute("aria-label", getString("selection-actions-label"));
    const button = (label, icon, onclick, kind = "secondary") => uiButton(label, {kind: kind, icon: icon, onclick: (event) => onclick(event.currentTarget)});
    const colour = button(getString("colour-label"), null, openSelectionColours);
    colour.prepend(uiEl("span", {class: "selection-colours"}));
    bar.replaceChildren(count,
        button(getString("deselect-button"), null, () => {
            selectedKeys.clear();
            renderSelection();
        }, "plain"),
        uiEl("span", {class: "ui-grow"}), colour,
        button(getString("labels-title"), "tag", openSelectionLabels),
        button(getString("folder-label"), "folder", openSelectionFolder),
        button(getString(view.archive ? "unarchive-selected-button" : "archive-selected-button"), view.archive ? "up" : "archive", () => moveItems(getSelectedItems())),
        button(getString("export-button"), "export", () => exportItems(getSelectedItems())),
        button(getString("delete-note-button"), "trash", () => deleteItems(getSelectedItems()), "danger-soft"));
}

function getCommonValue(values) {
    return values.every((value) => value === values[0]) ? values[0] : null;
}

function openSelectionColours(anchor) {
    openNoteColours(anchor, getCommonValue(getSelectedItems().map((item) => getNoteColour(item.note))), async (colour) => {
        await changeNotes(getStoreName(), getSelectedItems(), (note) => note["tag-colour"] = colour);
        refresh();
    });
}

function openSelectionFolder(anchor) {
    openNoteFolder(anchor, getCommonValue(getSelectedItems().map((item) => getNoteFolder(item.note))), async (folder) => {
        await changeNotes(getStoreName(), getSelectedItems(), (note) => note["tag-folder"] = folder);
        refresh();
    });
}

function openSelectionLabels(anchor) {
    const countLabel = (name) => getSelectedItems().filter((item) => getNoteLabels(item.note).some((label) => label.toLowerCase() === name)).length;
    const getCommon = () => {
        const selected = getSelectedItems();
        return getNoteLabels(selected[0].note).filter((label) => countLabel(label.toLowerCase()) === selected.length);
    };
    openNoteLabels(anchor, getCommon, async (name, add) => {
        await changeNotes(getStoreName(), getSelectedItems(), (note) => setNoteLabel(note, name, add));
        await refresh();
    }, (name) => countLabel(name) > 0 && countLabel(name) < getSelectedItems().length);
}

function exportItems(list) {
    openExportDialog({selected: list.map((item) => ({url: item.url, id: item.id})), telemetry: sendTelemetry});
}

/* ---------- Delete and archive ---------- */

function moveItems(list) {
    return removeItems(list, true);
}

/**
 * @param site {string|null} - when all the notes of a site are deleted
 */
async function deleteItems(list, site = null) {
    if (list.length === 0) return;
    let answer = "confirm";
    if (!isSettingOn(settings_json, "disable-confirmation-popup", false)) {
        const parts = [];
        if (list.length === 1) parts.push(uiEl("strong", {text: getNoteTitleAndText(list[0].note).title}), uiEl("br"));
        else if (site !== null) parts.push(uiEl("strong", {text: getSiteLabel(site)}), uiEl("br"));
        answer = await uiConfirm({
            title: list.length === 1 ? getString("delete-note-title") : getPlural("delete-notes-title", list.length),
            body: [uiEl("p", {}, parts, getString("delete-note-text"))],
            confirm: getString("delete-note-button"), danger: true, other: view.archive ? null : getString("archive-selected-button")
        });
    }
    if (answer === "confirm") await removeItems(list, false);
    else if (answer === "other") await removeItems(list, true);
}

async function removeItems(list, move) {
    const store = getStoreName();
    const removed = await takeNotesAway(store, list, move);
    if (editing !== null && list.some((item) => item.key === editing.key)) {
        leaveFullscreen();
        editing = null;
    }
    list.forEach((item) => selectedKeys.delete(item.key));
    await refresh();
    if (removed.notes.length === 0) return;
    const action = !move ? "deleted" : (store === "websites" ? "archived" : "unarchived");
    sendTelemetry({deleted: "clear-notes", archived: "archive-note", unarchived: "unarchive-note"}[action]);
    uiToast({
        kind: "success", title: getPlural("notes-" + action, removed.notes.length),
        action: {label: getString("undo-button"), onclick: async () => {
            await putNotesBack(removed);
            refresh();
        }}
    });
}

/* ---------- Labels and folders ---------- */

function openLabelsDialog(kind = "tag") {
    let renaming = null;
    const scope = uiEl("div", {class: "nf-scope", role: "group"});
    const input = uiEl("input", {type: "text", maxlength: 80});
    const add = async () => {
        const name = input.value.trim();
        if (name === "") return;
        input.value = "";
        await registerLabel(kind, name);
        sendMessageUpdateToBackground();
        await update();
        input.focus();
    };
    input.addEventListener("keydown", (event) => {
        if (event.key === "Enter" && !event.isComposing) add();
    });
    const rows = uiEl("div", {class: "labels-rows"});
    const changeEverywhere = async (action) => {
        await queueSave(async () => {
            const result = await sync_local.get(["websites", "websites-archive", "labels-registry"]);
            const changed = action(result["websites"], result["websites-archive"], result["labels-registry"]);
            await writeNoteStores({"websites": changed.active, "websites-archive": changed.archived, "labels-registry": changed.registry});
        });
        await update();
    };
    const createRow = ({name, count}) => {
        const icon = kind === "tag" ? "tag" : "folder";
        if (renaming === name) {
            const field = uiEl("input", {type: "text", value: name, maxlength: 80, "aria-label": getString("new-name-label")});
            const save = () => {
                const value = field.value.trim();
                renaming = null;
                if (value === "" || value === name) renderRows();
                else changeEverywhere((active, archived, registry) => renameLabelAcrossStores(active, archived, registry, kind, name, value));
            };
            field.addEventListener("keydown", (event) => {
                if (event.key === "Enter" && !event.isComposing) save();
                if (event.key === "Escape") {
                    event.stopPropagation();
                    renaming = null;
                    renderRows();
                }
            });
            return uiEl("div", {class: "label-row renaming"}, uiIcon(icon, 16), field, uiButton(getString("save-button"), {kind: "", onclick: save}));
        }
        return uiEl("div", {class: "label-row"}, uiIcon(icon, 16), uiEl("strong", {text: name}), uiEl("small", {text: getPlural("notes", count)}),
            uiIconButton("edit", getString("rename-label").replace("{{name}}", name), {size: 16, onclick: () => {
                renaming = name;
                renderRows();
                const field = rows.querySelector(".renaming input");
                field.focus();
                field.select();
            }}),
            uiIconButton("trash", getString("delete-label").replace("{{name}}", name), {size: 16, onclick: async () => {
                const answer = count === 0 ? "confirm" : await uiConfirm({
                    title: getString("delete-label-title").replace("{{name}}", name), body: getString(kind === "tag" ? "delete-label-text" : "delete-folder-text"),
                    confirm: getString("delete-note-button"), danger: true
                });
                if (answer === "confirm") changeEverywhere((active, archived, registry) => deleteLabelAcrossStores(active, archived, registry, kind, name));
            }}));
    };
    const renderRows = () => {
        const list = kind === "tag" ? labels.tags : labels.folders;
        const label = (name, value, count) => uiEl("button", {type: "button", "aria-pressed": kind === value ? "true" : "false", text: `${getString(name)} (${count})`, onclick: () => {
            kind = value;
            renaming = null;
            renderRows();
        }});
        scope.replaceChildren(label("labels-title", "tag", labels.tags.length), label("folders-title", "folder", labels.folders.length));
        input.placeholder = getString(kind === "tag" ? "new-label-placeholder" : "new-folder-placeholder");
        input.setAttribute("aria-label", input.placeholder.replace("…", ""));
        rows.replaceChildren(...list.map(createRow));
        if (list.length === 0) rows.append(uiEl("p", {text: getString(kind === "tag" ? "no-tags-available" : "no-folders-available")}));
    };
    const update = async () => {
        await refresh();
        renderRows();
    };
    renderRows();
    uiDialog({
        title: getString("labels-and-folders-button"), width: 520, focus: input,
        body: [scope, uiEl("div", {class: "labels-create"}, input, uiButton(getString("add-button"), {icon: "plus", onclick: add})), rows, uiEl("small", {class: "ui-muted", text: getString("labels-dialog-text")})],
        actions: [{label: getString("done-button"), kind: ""}]
    });
    sendTelemetry("manage-labels");
}

whenUnlocked(loaded);
