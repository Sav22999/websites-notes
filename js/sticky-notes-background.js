/**
 * The sticky notes, seen from the background: which ones are open in a page, what the page needs
 * to show them (js/inject/sticky-notes.js) and how their changes are saved.
 */

//TODO!manually: update this list (using the same list of definitions.js)
const STICKY_FONTS = ["Open Sans", "Shantell Sans", "Inter", "Lora", "Noto Sans", "Noto Serif", "Roboto", "Merienda", "Playfair Display", "Victor Mono", "Source Code Pro"];
const STICKY_THEMES = ["yellow", "lime", "cyan", "pink", "white", "black"];
//what a note forgets when it's closed: next time it opens as a new one, with the colour of its sheet
const STICKY_PLACE_FIELDS = ["coords", "sizes", "opacity", "pinned", "minimized-pos"];

function getDefaultStickySize(settings) {
    const side = {"small": "240px", "large": "360px", "very-large": "420px"}[settings["default-sticky-size"]] || "300px";
    return {w: side, h: side};
}

function getDefaultStickyOpacity(settings) {
    let transparency = Number.parseInt(settings["default-sticky-transparency"], 10);
    if (Number.isNaN(transparency)) transparency = 20;
    return {value: Number((1 - Math.max(0, Math.min(80, transparency)) / 100).toFixed(2))};
}

/**
 * Every address whose notes are shown in the current tab: global, domain, page and its folders
 * @returns {{type: number, url: string}[]} type: 0 global, 1 domain, 2 page, 3 the others
 */
function getStickyUrls(websites) {
    const domain = getDomainUrl(tab_url);
    const urls = [
        {type: 0, url: getGlobalUrl()},
        {type: 1, url: getUrlWithSupportedProtocol(domain, websites)},
        {type: 2, url: getUrlWithSupportedProtocol(getPageUrl(tab_url), websites)},
        ...getAllOtherPossibleUrls(tab_url).map((path) => ({type: 3, url: getUrlWithSupportedProtocol(domain + path, websites)}))
    ];
    return urls.filter((item, index) => websites[item.url] !== undefined && urls.findIndex((other) => other.url === item.url) === index);
}

function getStickyNotes(websites) {
    const notes = [];
    getStickyUrls(websites).forEach(({type, url}) => {
        const list = websites[url]["all-notes"];
        if (!Array.isArray(list)) return;
        list.forEach((note) => {
            if (note["sticky"] === true) notes.push({type: type, url: url, note: note});
        });
    });
    return notes;
}

function hasStickyNotes(websites) {
    return getStickyNotes(websites).length > 0;
}

/**
 * The colours of the browser, for who has chosen them in the settings
 */
async function getStickyBrowserColours() {
    if (settings_json["sticky-theme"] !== "auto" || browser.theme === undefined || browser.theme.getCurrent === undefined) return null;
    const theme = await browser.theme.getCurrent();
    if (!theme || !theme.colors) return null;
    const colours = ["toolbar_text", "toolbar", "toolbar_field", "toolbar_field_text"].map((name) => {
        const colour = theme.colors[name];
        return Array.isArray(colour) ? "rgb(" + colour.slice(0, 3).join(",") + ")" : colour;
    });
    if (colours.some((colour) => typeof colour !== "string")) return null;
    return {sheet: colours[0], ink: colours[1], bar: colours[2], "on-bar": colours[3]};
}

/**
 * What the page shows. null when the tab isn't the current one any more: its notes would be the
 * ones of another page.
 */
async function answerStickyNotes(tab) {
    if (tab === undefined || tab.url !== tab_url) return null;
    const websites = (await sync_local.get("websites"))["websites"] || {};
    migrateWebsites(websites);
    if (ensureNoteIds(websites)) await sync_local.set({"websites": websites});
    if (tab.url !== tab_url) return null;
    websites_json = websites;
    const theme = STICKY_THEMES.includes(settings_json["sticky-theme"]) ? settings_json["sticky-theme"] : "yellow";
    const colours = await getStickyBrowserColours();
    return {
        notes: getStickyNotes(websites).map(({type, url, note}) => {
            const own = STICKY_THEMES.includes(note["sticky-theme"]);
            return {
                key: hashNoteText(url + "\n" + note["note-id"]),
                url: url,
                id: note["note-id"],
                type: type,
                title: note["title"] || "",
                html: note["notes"] || "",
                colour: note["tag-colour"] && note["tag-colour"] !== "none" ? note["tag-colour"] : null,
                theme: own ? note["sticky-theme"] : theme,
                colours: own ? null : colours,
                minimized: note["minimized"] === true,
                pinned: note["pinned"] !== undefined ? note["pinned"] === true : settings_json["default-sticky-pinned"] === true,
                coords: note["coords"] || null,
                sizes: note["sizes"] || getDefaultStickySize(settings_json),
                opacity: Number((note["opacity"] || getDefaultStickyOpacity(settings_json))["value"]),
                minimizedPosition: note["minimized-pos"] || null
            };
        }),
        font: STICKY_FONTS.includes(settings_json["font-family"]) ? settings_json["font-family"] : "Merienda",
        wordWrap: !isSettingOn(settings_json, "disable-word-wrap", false),
        spellcheck: isSettingOn(settings_json, "spellcheck-detection", false),
        linksOnlyWithCtrl: isSettingOn(settings_json, "open-links-only-with-ctrl", true),
        hideTools: isSettingOn(settings_json, "immersive-sticky-notes", true),
        watermark: isSettingOn(settings_json, "show-sticky-watermark", true)
    };
}

/**
 * The files of the add-on can't be read by a page, and nothing is asked to other servers
 */
async function answerStickyFont(name) {
    if (!STICKY_FONTS.includes(name)) return null;
    const file = await fetch(browser.runtime.getURL("font/" + name.toLowerCase().replaceAll(" ", "") + ".ttf"));
    const bytes = new Uint8Array(await file.arrayBuffer());
    let text = "";
    for (let i = 0; i < bytes.length; i += 32768) text += String.fromCharCode.apply(null, bytes.subarray(i, i + 32768));
    return btoa(text);
}

/**
 * The style is added when the page asks for the notes the first time, and not together with the
 * scripts: a page which changes in the meantime would have the notes without their style.
 */
async function answerStickyPage(message, tab) {
    if (message.first === true) await addFilesToPage(tab.id, ["css/inject/sticky-notes.css"], []);
    return answerStickyNotes(tab);
}

let stickyQueue = Promise.resolve();

/**
 * Save what has been changed in the page, one change at a time and starting from what is saved
 * @param ref {{url: string, id: string}} - the note
 * @param data {Object} - text, theme, sticky, minimized, pinned, coords, sizes, opacity, minimizedPosition
 */
function saveStickyNote(ref, data) {
    stickyQueue = stickyQueue.then(async () => {
        const websites = (await sync_local.get("websites"))["websites"] || {};
        migrateWebsites(websites);
        ensureNoteIds(websites);
        const list = websites[ref.url] !== undefined ? websites[ref.url]["all-notes"] : undefined;
        const index = Array.isArray(list) ? list.findIndex((note) => note["note-id"] === ref.id) : -1;
        if (index === -1) return;
        const note = list[index];
        if (data.text === "") {
            // a note whose text becomes empty must not exist: remove it
            await recordDeletedNotes([{url: ref.url, notes: list.slice(), indexes: [index]}]);
            list.splice(index, 1);
            if (list.length === 0) delete websites[ref.url];
        } else {
            if (typeof data.text === "string") note["notes"] = data.text;
            if (STICKY_THEMES.includes(data.theme)) note["sticky-theme"] = data.theme;
            if (typeof data.text === "string" || data.theme !== undefined) note["last-update"] = getChangeDate(websites[ref.url]);
            if (data.sticky !== undefined) note["sticky"] = data.sticky === true;
            if (data.minimized !== undefined) note["minimized"] = data.minimized === true;
            if (data.pinned !== undefined) note["pinned"] = data.pinned === true;
            if (data.coords !== undefined) note["coords"] = {x: data.coords.x, y: data.coords.y};
            if (data.sizes !== undefined) note["sizes"] = {w: data.sizes.w, h: data.sizes.h};
            if (data.opacity !== undefined) note["opacity"] = {value: data.opacity};
            if (data.minimizedPosition !== undefined) note["minimized-pos"] = {top: data.minimizedPosition.top, side: data.minimizedPosition.side};
            if (data.sticky === false) STICKY_PLACE_FIELDS.forEach((field) => delete note[field]);
        }
        websites_json = websites;
        await sync_local.set({"websites": websites, "last-update": getDate()});
        if (data.text === "" && tab_url !== "") checkIcon();
    }).catch((e) => {
        console.error("[sticky-notes-background.js::saveStickyNote] ", e);
        onError("sticky-notes-background.js::saveStickyNote", e.message, tab_url);
    });
    return stickyQueue;
}

/**
 * Show in the current page the open sticky notes, and take away the ones which aren't open any
 * more. The files are added only once to a page: then it's enough to tell it to read the notes.
 */
function refreshStickyNotes(websites = websites_json) {
    const id = tab_id;
    const url = tab_url;
    if (!canInjectIntoUrl(url)) return;
    //one at a time in the same tab, otherwise two close events would add the files twice
    const previous = stickyRefreshes.get(id) || Promise.resolve();
    const next = previous.then(() => showStickyNotes(id, url, websites)).then(() => {
        if (stickyRefreshes.get(id) === next) stickyRefreshes.delete(id);
    });
    stickyRefreshes.set(id, next);
}

const stickyRefreshes = new Map();

async function showStickyNotes(id, url, websites) {
    try {
        if (!(await hasPagePermission(url))) return;
        const open = hasStickyNotes(websites) && await isUnlocked();
        const known = await runInPage(id, () => {
            if (typeof window.notefoxStickyNotes !== "function") return false;
            window.notefoxStickyNotes();
            return true;
        });
        if (known === true || !open || tab_id !== id || tab_url !== url) return;
        const texts = Array.from(new Set(["en", languageToUse])).map((language) => "js/languages/" + LANGUAGE_FOLDERS[language] + "/strings.js");
        await addFilesToPage(id, [],
            ["js/platform.js", "js/languages.js", ...texts, "js/ui-icons.js", "js/note-html.js", "js/note-typing.js", "js/inject/sticky-notes.js"]);
    } catch (e) {
        if (!isExpectedInjectionError(e)) {
            console.error("[sticky-notes-background.js::refreshStickyNotes] ", e);
            onError("sticky-notes-background.js::refreshStickyNotes", e.message, url);
        }
    }
}

async function openNoteInNotefox(ref, tab) {
    await browser.tabs.create({
        url: browser.runtime.getURL("all-notes/index.html") + "#note=" + encodeURIComponent(ref.url + "\n" + ref.id),
        index: tab !== undefined ? tab.index + 1 : undefined
    });
}

browser.runtime.onMessage.addListener((message, sender, sendResponse) => {
    //the popup has opened a note on the page, or has deleted one which may be there
    if (message["open-sticky"] !== undefined || message["close-single-sticky"] !== undefined) {
        tabUpdated();
        return;
    }
    if (message.from !== "sticky") return;
    let task;
    //the message may have woken up the worker, which doesn't know yet the settings and the tab
    if (message.ask === "notes") task = whenStateRead().then(isUnlocked).then((unlocked) => unlocked ? answerStickyPage(message, sender.tab) : {notes: []});
    else if (message.ask === "font") task = answerStickyFont(message.font);
    else if (message.open === true) task = openNoteInNotefox(message.note, sender.tab);
    else if (message.data !== undefined) task = whenStateRead().then(() => saveStickyNote(message.note, message.data));
    else return;
    task.then((answer) => sendResponse(answer === undefined ? true : answer), (e) => {
        console.error("[sticky-notes-background.js] ", e);
        sendResponse(null);
    });
    return true;
});
