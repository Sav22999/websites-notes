/**
 * The messages of Notefox for the people who use it: news, warnings and important ones.
 *
 * The server gives the same list to everybody. Which messages are for this person is decided here, so the language, the
 * system, the version and the account are never sent. What was closed stays on this device: it isn't synchronised, exported
 * or written in the logs. The list is asked only when somebody opens the popup or "All notes", see refreshServerMessages()
 * in js/api-service.js
 */

const SERVER_MESSAGE_FIELDS = ["id", "kind", "products", "systems", "languages", "account", "version-min", "version-max", "start", "end", "url", "texts"];
const SERVER_MESSAGE_SYSTEMS = {mac: "macos", win: "windows", linux: "linux", android: "android", ios: "ios"};

/* ---------- Which ones ---------- */

/**
 * A message with something which this version doesn't know can have a condition which nobody would respect: it isn't shown
 */
function isServerMessage(value) {
    const isObject = (thing) => typeof thing === "object" && thing !== null && !Array.isArray(thing);
    if (!isObject(value) || Object.keys(value).some((field) => !SERVER_MESSAGE_FIELDS.includes(field))) return false;
    const isList = (list) => Array.isArray(list) && list.every((item) => typeof item === "string");
    const isOptional = (field, isGood) => value[field] === null || value[field] === undefined || (typeof value[field] === "string" && isGood(value[field]));
    const isVersion = (text) => /^\d+(\.\d+)*$/.test(text);
    const isDate = (text) => !Number.isNaN(Date.parse(text));
    return Number.isSafeInteger(value["id"]) && ["news", "warning", "important"].includes(value["kind"]) && ["all", "with", "without"].includes(value["account"])
        && ["products", "systems", "languages"].every((field) => isList(value[field]))
        && isOptional("version-min", isVersion) && isOptional("version-max", isVersion) && isOptional("start", isDate) && isOptional("end", isDate) && isOptional("url", () => true)
        && isObject(value["texts"]) && Object.values(value["texts"]).every((text) => isObject(text) && typeof text["title"] === "string" && typeof text["text"] === "string"
            && Object.keys(text).every((field) => ["title", "text", "button"].includes(field)) && ["string", "undefined"].includes(typeof (text["button"] === null ? undefined : text["button"])));
}

/**
 * 6.10 comes after 6.9, and 6.0 is the same as 6.0.0
 */
function compareNotefoxVersions(a, b) {
    const [first, second] = [a, b].map((version) => version.split(".").map((part) => Number.parseInt(part, 10) || 0));
    for (let i = 0; i < Math.max(first.length, second.length); i++) {
        const difference = (first[i] || 0) - (second[i] || 0);
        if (difference !== 0) return difference;
    }
    return 0;
}

/**
 * "pt-BR", then "pt"
 */
function getMessageLanguages(language) {
    const full = language.toLowerCase().replace(/_/g, "-");
    return Array.from(new Set([full, full.split("-")[0]]));
}

/**
 * The messages for this person, the first one to show first: the warnings, then the newest
 * @param reader {{product: string, system: string|null, version: string, language: string, hasAccount: boolean}}
 * @param closed {number[]}
 * @returns {{id: number, kind: string, title: string, text: string, url: string|null, button: string}[]}
 */
function chooseServerMessages(messages, reader, closed, now = Date.now()) {
    const languages = getMessageLanguages(reader.language);
    const isFor = (message) => (message["products"].length === 0 || message["products"].includes(reader.product))
        && (message["systems"].length === 0 || message["systems"].includes(reader.system))
        && (message["languages"].length === 0 || message["languages"].some((language) => languages.includes(language.toLowerCase())))
        && (message["account"] === "all" || (message["account"] === "with") === reader.hasAccount)
        && (!message["version-min"] || compareNotefoxVersions(reader.version, message["version-min"]) >= 0)
        && (!message["version-max"] || compareNotefoxVersions(reader.version, message["version-max"]) <= 0)
        && (!message["start"] || Date.parse(message["start"]) <= now) && (!message["end"] || now <= Date.parse(message["end"]));
    const translate = (message) => {
        const texts = new Map(Object.entries(message["texts"]).map(([language, text]) => [language.toLowerCase(), text]));
        const text = languages.concat(["en"]).map((language) => texts.get(language)).find((candidate) => candidate !== undefined && candidate["title"].trim() !== "");
        if (text === undefined) return [];
        return [{
            id: message["id"], kind: message["kind"], title: text["title"].trim(), text: text["text"].trim(),
            url: isSecureAddress(message["url"]) ? message["url"] : null, button: (text["button"] || "").trim()
        }];
    };
    const getStart = (message) => message["start"] ? Date.parse(message["start"]) : 0;
    return messages.filter(isServerMessage).filter((message) => !closed.includes(message["id"]) && isFor(message))
        .sort((a, b) => Number(b["kind"] === "warning") - Number(a["kind"] === "warning") || getStart(b) - getStart(a) || b["id"] - a["id"])
        .flatMap(translate);
}

function isSecureAddress(url) {
    try {
        return typeof url === "string" && new URL(url).protocol === "https:";
    } catch (e) {
        return false;
    }
}

/* ---------- On the page ---------- */

let isImportantMessageShown = false;
let lastWriting = 0;
document.addEventListener("input", () => lastWriting = Date.now(), true);

/**
 * Show what is already known, and then what the server says
 * @param options.small {boolean} - only a line with the title, in the popup
 * @param options.isBusy {function(): boolean} - true while the person is writing a note: no window appears
 */
function showServerMessages(options = {}) {
    const small = options.small === true;
    const isBusy = options.isBusy || (() => false);
    let shown = null; //the one at the top of the page

    const read = async () => {
        const [local, sync, platform] = await Promise.all([
            browser.storage.local.get(["server-messages", "server-messages-closed"]), browser.storage.sync.get("notefox-account"), browser.runtime.getPlatformInfo()
        ]);
        const list = (local["server-messages"] || {})["messages"];
        const account = sync["notefox-account"];
        return chooseServerMessages(Array.isArray(list) ? list : [], {
            product: webBrowserUsed, system: SERVER_MESSAGE_SYSTEMS[platform.os] || null, version: browser.runtime.getManifest().version, language: languageToUse,
            hasAccount: account !== undefined && account !== null && account["login-id"] !== undefined
        }, Array.isArray(local["server-messages-closed"]) ? local["server-messages-closed"] : []);
    };
    const update = async () => {
        const messages = await read();
        showLine(messages.find((message) => message.kind !== "important") || null);
        const important = messages.find((message) => message.kind === "important");
        if (important !== undefined) await showWindow(important);
    };
    const close = async (message) => {
        await closeServerMessage(message.id);
        await update();
    };
    //closed before the new tab, because the popup goes away with it
    const open = async (message) => {
        await closeServerMessage(message.id);
        await browser.tabs.create({url: message.url});
        await update();
    };

    const showLine = (message) => {
        const key = message === null ? null : JSON.stringify(message);
        if (key === shown) return;
        shown = key;
        hidePageMessage("notefox");
        if (message === null) return;
        const read = {label: getString("message-read-button"), onclick: () => openText(message)};
        const link = message.url === null ? null : {label: message.button || getString("message-read-button"), onclick: () => open(message)};
        showPageMessage("notefox", {
            kind: message.kind === "warning" ? "warning" : "info", icon: message.kind === "warning" ? "warning" : "star", title: message.title,
            text: small || message.text === "" ? "" : createMessageText(message), action: small ? read : link, closeLabel: getString("message-close-button"), onclose: () => close(message)
        });
        setOwnDirection(document.querySelector("#page-messages [data-message='notefox'] strong"));
    };
    //for the important ones, and in the popup, where there is room only for the title
    const openText = (message) => {
        const dialog = uiDialog({
            title: message.title, icon: message.kind === "news" ? null : "warning", width: 440, body: message.text === "" ? [] : [createMessageText(message)], actions: getActions(message)
        });
        setOwnDirection(dialog.element.querySelector("h2"));
    };
    const getActions = (message) => {
        const understood = {label: getString("message-understood-button"), kind: message.url === null ? "" : "plain", onclick: (dialog) => {
            dialog.close();
            close(message);
        }};
        if (message.url === null) return [understood];
        return [understood, {label: message.button || getString("message-read-button"), kind: "", onclick: (dialog) => {
            dialog.close();
            open(message);
        }}];
    };

    //only once, never while somebody is writing and never above another window
    const showWindow = async (message) => {
        if (isImportantMessageShown || uiOpenDialogs.length > 0 || uiOpenPopover !== null || isBusy() || Date.now() - lastWriting < 10000 || document.hidden) return;
        isImportantMessageShown = true;
        await closeServerMessage(message.id);
        openText(message);
    };

    const ask = async () => {
        //before the first page is accepted nothing leaves this device
        if ((await browser.storage.sync.get("privacy"))["privacy"] === undefined) return;
        await update();
        await browser.runtime.sendMessage({api: true, type: "server-messages"});
        await update();
        //in a page which stays open, the important one waits until nobody is writing and the page is in front
        if (small) return;
        setInterval(() => update().catch(() => null), 60000);
        document.addEventListener("visibilitychange", () => update().catch(() => null));
    };
    ask().catch((e) => console.error("[server-messages.js::showServerMessages] ", e));
}

/**
 * Never again on this device
 */
async function closeServerMessage(id) {
    const saved = (await browser.storage.local.get("server-messages-closed"))["server-messages-closed"];
    const closed = Array.isArray(saved) ? saved : [];
    if (!closed.includes(id)) await browser.storage.local.set({"server-messages-closed": closed.concat([id])});
}

/**
 * A message can be in a language which is written in the other direction than the page, for example in English in the Arabic one
 */
function setOwnDirection(title) {
    title.dir = "auto";
    title.classList.add("server-message-title");
}

/**
 * Always as text: nothing which comes from the server becomes part of the page
 */
function createMessageText(message) {
    return uiEl("p", {class: "server-message-text", dir: "auto", text: message.text});
}
