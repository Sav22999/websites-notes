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
    query: "",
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

function getSite(url, entry) {
    if (url === "**global") return url;
    if (entry["domain"]) return entry["domain"];
    const match = url.match(/^[^:]+:\/\/[^/]+/);
    return match !== null ? match[0] : url;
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
 * All the words must be in the note: in its text, title, address, folder, labels or date
 */
function getSearchText(item) {
    if (item.search === undefined) {
        const note = item.note;
        const links = ((note["notes"] || "").match(/(?:href|src)="[^"]*"/g) || []).filter((link) => link.length < 2000);
        item.search = [
            note["title"] || "", noteHtmlToText(note["notes"]), links.join(" "), getReadableAddress(item.url), item.url, getNoteFolder(note), getNoteLabels(note).join(" "),
            note["last-update"] || "", isSettingOn(settings_json, "search-page-content", false) ? note["content"] || "" : ""
        ].join("\n").toLowerCase();
    }
    return item.search;
}

function getWords() {
    return view.query.toLowerCase().split(/\s+/).filter((word) => word !== "");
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
    const words = getWords();
    return items.filter((item) => {
        if (view.section === "sites" && item.site !== view.site) return false;
        if (view.section === "folders" && getNoteFolder(item.note) !== view.folder) return false;
        if (!matchesFilters(item)) return false;
        return words.every((word) => getSearchText(item).includes(word));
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

function createHeader() {
    const input = uiEl("input", {type: "search", placeholder: getString("search-textbox"), "aria-label": getString("search-notes-label")});
    const clear = uiIconButton("close", getString("clear-search-button"), {hidden: true, size: 14, onclick: () => {
        setQuery("");
        input.focus();
    }});
    let timer = null;
    input.addEventListener("input", () => {
        clear.hidden = input.value === "";
        clearTimeout(timer);
        timer = setTimeout(() => {
            view.query = input.value.trim();
            render();
        }, 150);
    });
    input.addEventListener("keydown", (event) => {
        if (event.key === "Escape" && input.value !== "") setQuery("");
    });
    const search = uiEl("label", {}, uiIcon("search", 18), input, clear);
    search.addEventListener("setquery", () => {
        clearTimeout(timer);
        input.value = view.query;
        clear.hidden = view.query === "";
    });
    byId("all-notes-search").replaceChildren(search,
        uiButton(getString("filters-button"), {icon: "filter", id: "filters-button", "aria-expanded": "false", "aria-controls": "filters", onclick: () => {
            byId("filters").hidden = !byId("filters").hidden;
            renderHeader();
            sendTelemetry("filter-button");
        }}),
        uiEl("button", {type: "button", class: "nf-button nf-button--secondary", id: "sort-button", "aria-haspopup": "true", onclick: (event) => openSortMenu(event.currentTarget)}),
        uiButton(getString("labels-and-folders-button"), {icon: "tag", id: "labels-button", title: getString("labels-and-folders-button"), onclick: () => openLabelsDialog()}));
}

function setQuery(query) {
    view.query = query;
    byId("all-notes-search").firstChild.dispatchEvent(new Event("setquery"));
    render();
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
        if (view.query !== "" || count > 0) parts.push(...renderActiveFilters());
        else {
            const all = uiCheckbox(getString("select-all-button"), shownItems.length > 0 && shownItems.every((item) => selectedKeys.has(item.key)), (checked) => {
                shownItems.forEach((item) => checked ? selectedKeys.add(item.key) : selectedKeys.delete(item.key));
                renderSelection();
            });
            all.input.id = "select-all";
            all.input.indeterminate = !all.input.checked && shownItems.some((item) => selectedKeys.has(item.key));
            all.input.disabled = shownItems.length === 0;
            parts.push(all);
        }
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
    parts.push(uiEl("span", {class: "ui-muted", role: "status", text: getPlural("notes-found", shownItems.length)}));
    if (countFilters() > 0) parts.push(uiEl("button", {type: "button", class: "link-button", text: getString("clear-filters-button"), onclick: () => {
        clearFilters();
        render();
    }}));
    return parts;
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
    const words = getWords();
    const next = () => {
        if (token !== renderToken) return;
        queue.splice(0, CARDS_AT_ONCE).forEach(([cards, item]) => cards.append(createCard(item, words)));
        if (queue.length > 0) {
            if (document.hidden) setTimeout(next);
            else requestAnimationFrame(next);
            return;
        }
        list.style.minHeight = "";
        showItemToFind();
    };
    next();
    list.replaceChildren(root);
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
    if (view.query !== "" || countFilters() > 0) {
        const clear = uiButton(getString(view.query !== "" ? "clear-search-button" : "clear-filters-button"), {kind: "", onclick: () => {
            clearFilters();
            setQuery("");
        }});
        const other = uiButton(getString(view.archive ? "search-notes-button" : "search-archive-button"), {onclick: () => showStore(!view.archive)});
        const title = view.query !== "" ? getString("no-results-title").replace("{{text}}", view.query) : getString("no-results-filters-title");
        return state("search", title, "", other, clear);
    }
    if (view.archive) return state("archive", getString("archive-empty-title"), getString("archive-empty-text"));
    if (view.section === "folders" && items.length > 0) return state("folder", getString("folder-empty-title"), getString("folder-empty-text"));
    return state("all-notes", getString("first-note-title"), getString("first-note-text"),
        uiButton(getString("import-file-button"), {onclick: () => openSettings("#import")}),
        ...hasAccount ? [] : [uiButton(getString("sign-in-sync-button"), {kind: "", onclick: () => openSettings("#login")})]);
}

function isCollapsed(site) {
    if (view.query !== "" || countFilters() > 0 || view.section !== "all") return false;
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
    element.append(uiEl("div", {class: "notes-group-head"}, toggle,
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

function createTagsRow(item) {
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
        onlabel: (name, add) => change((note) => setNoteLabel(note, name, add))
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

function createCard(item, words = []) {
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
    if (words.length > 0) highlightWords(text, words);
    listenNoteLinks(text, () => settings_json, sendTelemetry);
    const attachments = getNoteAttachments(note);

    card.append(...[
        uiEl("div", {class: "full-note-head"}, uiEl("span", {class: "ui-check note-select"}, select),
            uiEl("h3", {class: "nf-note-card__title", title: hasTitle ? title : null, text: hasTitle ? title : ""}), createActions(item)),
        text,
        attachments.length > 0 ? uiEl("div", {class: "full-note-attachments"}, createAttachmentThumbs(attachments, (all, index) => openCardAttachment(item, all, index))) : null,
        createPlace(item),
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
    if (isSettingOn(settings_json, "show-fullscreen-button-in-all-notes", false)) actions.push(uiIconButton("expand", getString("fullscreen-button"), {size: 17, onclick: () => showFullscreen(item)}));
    actions.push(uiIconButton("copy", getString("copy-notes-button"), {size: 17, onclick: (event) => copyNote(item, event.currentTarget)}));
    actions.push(view.archive
        ? uiIconButton("edit", getString("edit-notes-button"), {size: 17, onclick: edit})
        : uiIconButton("archive", getString("archive-selected-button"), {size: 17, onclick: move}));
    actions.push(uiIconButton("trash", getString("delete-note-button"), {size: 17, onclick: () => deleteItems([item])}));
    return uiEl("div", {class: "full-note-actions"}, actions);
}

function highlightWords(root, words) {
    const expression = new RegExp("(" + words.map((word) => word.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join("|") + ")", "gi");
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    const texts = [];
    while (walker.nextNode()) texts.push(walker.currentNode);
    texts.forEach((text) => {
        const parts = text.data.split(expression);
        if (parts.length === 1) return;
        text.replaceWith(...parts.map((part, index) => index % 2 === 1 ? uiEl("mark", {class: "search-result", text: part}) : part));
    });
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

function showFullscreen(item) {
    const text = uiEl("div", {class: "ui-note full-note-text", dir: "auto"});
    text.innerHTML = safeNoteHtml(item.note["notes"]);
    listenNoteLinks(text, () => settings_json, sendTelemetry);
    uiDialog({title: getNoteTitleAndText(item.note).title, width: 1400, body: [text]});
    sendTelemetry("open-fullscreen-notes", "all-notes.js", item.url);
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

async function startEditing(item) {
    await finishEditing();
    const note = item.note;
    const store = getStoreName();
    const card = getCard(item.key);
    if (card === null) return;
    const title = uiEl("input", {type: "text", class: "full-note-title", "aria-label": getString("note-title-label"), placeholder: getString("title-notes-placeholder")});
    title.value = note["title"] || "";
    const saved = uiEl("span", {class: "full-note-saved", role: "status"});
    const done = uiButton(getString("done-button"), {kind: "", icon: "check", onclick: () => finishEditing()});
    const text = uiEl("div", {
        class: "ui-note full-note-text", contenteditable: "true", role: "textbox", "aria-multiline": "true", dir: "auto",
        "aria-label": getString("note-text-label"), "data-placeholder": getString("notes-placeholder")
    });
    text.classList.toggle("ui-word-wrap-off", isSettingOn(settings_json, "disable-word-wrap", false));
    const bar = uiEl("div", {class: "nf-format", role: "toolbar", "aria-label": getString("formatting-label")});
    const element = uiEl("article", {class: "nf-note-card full-note editing", "data-key": item.key, "aria-label": getNoteTitleAndText(note).title},
        uiEl("div", {class: "full-note-head"}, title, saved, done), text, bar,
        uiEl("div", {class: "full-note-foot"}, createTagsRow(item)));
    if (item.url !== "**global") element.append(uiEl("div", {class: "full-note-foot"}, createPlace(item), uiEl("button", {
        type: "button", class: "link-button", text: getString("change-address-button"), onclick: () => changeAddress(item)
    })));
    setCardColour(element, note);
    editing = {key: item.key, item: item, store: store, element: element, title: title, text: text, saved: saved, html: note["notes"] || ""};
    editing.editor = createNoteEditor(text, {
        bar: bar, wide: true, settings: () => settings_json, onchange: () => saveEditing(), telemetry: sendTelemetry,
        onspellcheck: (on) => {
            settings_json["spellcheck-detection"] = on;
            changeSettings({"spellcheck-detection": on});
        }
    });
    editing.editor.setContent(note["notes"] || "");
    editing.editor.renderBar();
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
    editing.editor.focusEnd();
    sendTelemetry("start-edit-notes", "all-notes.js", item.url);
}

let waitingEdit = null;

function isEditedTextEmpty(text) {
    return text.innerHTML === "" || text.innerHTML === "<br>";
}

/**
 * A note without a text can't exist: while it's empty nothing is saved, see finishEditing()
 */
function saveEditing() {
    if (editing === null || isEditedTextEmpty(editing.text)) return saveQueue;
    const {item, store, saved} = editing;
    const values = {html: editing.text.innerHTML, title: editing.title.value};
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
        note["last-update"] = getDate();
        await writeNoteStores({[store]: websites});
        saved.textContent = getString("saved-now-text");
    });
}

/**
 * The note has been changed somewhere else while it's open here
 */
function updateEditing() {
    const fresh = items.find((item) => item.key === editing.key);
    if (fresh === undefined) {
        const taken = editing;
        editing = null;
        taken.element.remove();
        render();
        return;
    }
    Object.assign(editing.item, fresh, {search: undefined});
    const html = fresh.note["notes"] || "";
    if (waitingEdit === null && html !== editing.html && !isEditedTextEmpty(editing.text)) {
        const caret = document.activeElement === editing.text ? editing.editor.getCaret() : null;
        editing.editor.setContent(html);
        editing.html = html;
        if (caret !== null) editing.editor.setCaret(caret);
    }
    if (document.activeElement !== editing.title) editing.title.value = fresh.note["title"] || "";
    editing.element.querySelector(".full-note-tags").update();
    setCardColour(editing.element, fresh.note);
}

async function finishEditing() {
    if (editing === null) return;
    const {item, text, element} = editing;
    const empty = isEditedTextEmpty(text);
    if (!empty) saveEditing();
    editing = null;
    refreshWhenDone = false;
    await saveQueue;
    sendTelemetry("finish-edit-notes", "all-notes.js", item.url);
    if (empty) {
        await removeItems([item], false);
        return;
    }
    await load();
    const fresh = items.find((candidate) => candidate.key === item.key);
    if (fresh === undefined) {
        render();
        return;
    }
    const card = createCard(fresh, getWords());
    element.replaceWith(card);
    //the note can go to another place of the list (date, folder, filters) without moving the page
    const top = card.getBoundingClientRect().top;
    render();
    const moved = getCard(item.key);
    if (moved !== null && top > 0) window.scrollBy(0, moved.getBoundingClientRect().top - top);
}

/**
 * The note goes to another page or site
 */
async function changeAddress(item) {
    const store = getStoreName();
    await saveEditing();
    const address = await uiPrompt({
        title: getString("change-address-title"), body: getString("change-address-text"), label: getString("link-url-label"), value: item.url, confirm: getString("save-button"),
        validate: (value) => {
            const target = normalizeNoteAddress(value, item.site);
            if (target === null) return getString("address-not-valid-error");
            if (target.url !== item.url && stores[store][target.url] !== undefined) return getString("address-exists-error");
            return null;
        }
    });
    if (address === null) return;
    const target = normalizeNoteAddress(address, item.site);
    if (target.url === item.url) return;
    await queueSave(async () => {
        const websites = await readNoteStore(store);
        const note = findNote(websites, item.url, item.id);
        if (note === undefined || websites[target.url] !== undefined) return;
        const entry = websites[item.url];
        await recordDeletedNotes([{url: item.url, notes: entry["all-notes"], indexes: [entry["all-notes"].indexOf(note)]}]);
        websites[target.url] = Object.assign({}, entry, {"type": target.type, "domain": target.domain, "all-notes": [markNoteAsMoved(note)]});
        entry["all-notes"] = entry["all-notes"].filter((other) => other !== note);
        if (entry["all-notes"].length === 0) delete websites[item.url];
        await forgetDeletedNotes([{url: target.url, id: note["note-id"]}]);
        await writeNoteStores({[store]: websites});
    });
    editing = null;
    itemToFind = {url: target.url, id: item.id};
    refresh();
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
    if (editing !== null && list.some((item) => item.key === editing.key)) editing = null;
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

loaded();
