// Per-note fields: everything that lives inside an all-notes[] entry.
// Only "type" and "domain" stay at the entry level.
const NOTE_FIELDS = ["notes", "title", "last-update", "content", "tag-colour", "tags-text", "tag-folder", "sticky", "minimized", "pinned", "coords", "sizes", "opacity", "minimized-pos"];

/**
 * Convert a single legacy entry (primary note at entry level + notes-extra[])
 * into the unified model (type/domain at entry level + all-notes[]).
 * Idempotent: an entry that already has all-notes is returned untouched.
 */
function migrateEntryToAllNotes(entry) {
    if (!entry || typeof entry !== "object") return entry;
    if (Array.isArray(entry["all-notes"])) return entry;

    let primary = {};
    for (let field of NOTE_FIELDS) {
        if (entry[field] !== undefined) primary[field] = entry[field];
    }
    if (primary["tags-text"] === undefined) primary["tags-text"] = [];
    if (primary["tag-folder"] === undefined) primary["tag-folder"] = "";

    let allNotes = [primary];
    if (Array.isArray(entry["notes-extra"])) {
        for (let extra of entry["notes-extra"]) {
            let note = Object.assign({}, extra);
            if (note["tags-text"] === undefined) note["tags-text"] = [];
            if (note["tag-folder"] === undefined) note["tag-folder"] = "";
            allNotes.push(note);
        }
    }

    for (let field of NOTE_FIELDS) delete entry[field];
    delete entry["notes-extra"];
    entry["all-notes"] = allNotes;
    return entry;
}

/**
 * Migrate every entry of a websites object in place (idempotent).
 */
function migrateWebsites(websites) {
    if (!websites || typeof websites !== "object") return websites;
    for (let url in websites) {
        migrateEntryToAllNotes(websites[url]);
    }
    return websites;
}

function entryHasAnyNotes(entry) {
    if (!entry || !Array.isArray(entry["all-notes"])) return false;
    return entry["all-notes"].some(n => n["notes"] !== undefined && n["notes"] !== "");
}

function entryHasAnyLastUpdate(entry) {
    if (!entry || !Array.isArray(entry["all-notes"])) return false;
    return entry["all-notes"].some(n => n["last-update"] !== undefined && n["last-update"] !== null);
}

//TODO!manually: add new fonts here
const supportedFontFamily = [
    "Open Sans",
    "Shantell Sans",
    "Inter",
    "Lora",
    "Noto Sans",
    "Noto Serif",
    "Roboto",
    "Merienda",
    "Playfair Display",
    "Victor Mono",
    "Source Code Pro",
];

//TODO!manually: add new datetime formats here
const supportedDatetimeFormat = [
    "yyyymmdd1",
    "yyyyddmm1",
    "ddmmyyyy1",
    "ddmmyyyy2",
    "ddmmyyyy1-12h",
    "mmddyyyy1",
];

const supportedTextSize = ["extra-small", "small", "standard", "large", "extra-large"];
const textSizeValues = {
    "extra-small": "0.7em",
    "small": "0.85em",
    "standard": "1em",
    "large": "1.5em",
    "extra-large": "2em",
}

/**
 * Message of an error code of the API: an unknown code falls back to the
 * generic one (499)
 * @param code {number|string} - the code answered by the API
 * @returns {string}
 */
function getAccountErrorString(code) {
    return getString("notefox-account-message-error-" + code, getString("notefox-account-message-error-499", "Unknown error."));
}

let links = {
    donate: "https://liberapay.com/Sav22999",
    telegram: "https://t.me/sav_projects/7",
    support_telegram: "https://t.me/sav_projects/7",
    support_email: "mailto:saverio.morelli@protonmail.com",
    support_github: "https://github.com/Sav22999/websites-notes/issues",
    translate: "https://crowdin.com/project/notefox",
    review: "https://addons.mozilla.org/firefox/addon/websites-notes/",
    privacy: "https://www.notefox.eu/privacy/",
    terms: "https://www.notefox.eu/terms/",
    history_sync_help: "https://notefox.eu/help/how-to-get-history-sync",
};

const links_aside_bar = {
    "all-notes": "../all-notes/index.html",
    settings: "../settings/index.html",
    help: "https://www.notefox.eu/help/",
    review: "https://www.notefox.eu/install/",
    website: "https://www.notefox.eu",
    donate: "https://www.notefox.eu/donate/",
    translate: "https://crowdin.com/project/notefox",
};

var currentOS = "default"; //default: win, linux, ecc. | mac

function isValidURL(url) {
    var urlPattern = /^(https?:\/\/)?([a-zA-Z0-9-]+\.)+[a-zA-Z]{2,}(\/[^\s]*)?$/;
    return urlPattern.test(url);
}

/**
 * The themes: background, background of the sections, main colour and text on it.
 * All the other colours are computed from these ones, see uiThemeTokens() in js/ui.js
 */
const THEMES = {
    "light": ["#ffffff", "#eeeeee", "#ff6200", "#ffffff"],
    "dark": ["#000000", "#222222", "#ffa56f", "#222222"],
    "lighter": ["#ffffff", "#eeeeee", "#333333", "#ffffff"],
    "darker": ["#000000", "#222222", "#ffffff", "#222222"],
    "blue-light": ["#ffffff", "#f1f5f9", "#3b82f6", "#ffffff"],
    "blue-dark": ["#0f172a", "#1e293b", "#3b82f6", "#ffffff"],
    "lavender-light": ["#ffffff", "#f8f6ff", "#7b68ee", "#ffffff"],
    "lavender-dark": ["#1a0f1f", "#2d1b3d", "#8b7cf6", "#ffffff"],
    "retro-pink-light": ["#ffffff", "#fdf2f8", "#be185d", "#ffffff"],
    "retro-pink-dark": ["#1a0a14", "#2d1b26", "#ec4899", "#ffffff"],
    "matcha-light": ["#ffffff", "#f8fcf6", "#4a7c59", "#ffffff"],
    "matcha-dark": ["#0d1510", "#1a2e20", "#7cb342", "#ffffff"],
    "forest-light": ["#ffffff", "#f0fdf4", "#166534", "#ffffff"],
    "forest-dark": ["#0a0f0a", "#1a2518", "#22c55e", "#ffffff"],
    "retro-teal-light": ["#ffffff", "#f0fdfa", "#0f766e", "#ffffff"],
    "retro-teal-dark": ["#0a1514", "#1b2e2a", "#14b8a6", "#ffffff"]
};

/**
 * @param name {string} - a key of THEMES or "auto"
 * @returns {Promise<{name: string, background: string, section: string, primary: string, onPrimary: string}>}
 */
async function getTheme(name) {
    if (name === "auto") {
        const colours = await getBrowserThemeColours();
        if (colours !== null) return Object.assign({name: "auto"}, colours);
        name = window.matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light";
    }
    if (THEMES[name] === undefined) name = "light";
    const [background, section, primary, onPrimary] = THEMES[name];
    return {name: name, background: background, section: section, primary: primary, onPrimary: onPrimary};
}

/**
 * The colours of the theme of Firefox, null when it has none (or in the other browsers)
 */
async function getBrowserThemeColours() {
    if (browser.theme === undefined || browser.theme.getCurrent === undefined) return null;
    const {colors} = await browser.theme.getCurrent().catch(() => ({}));
    if (!colors) return null;
    const css = (colour) => Array.isArray(colour) ? `rgb(${colour.slice(0, 3).join(", ")})` : colour;
    const background = css(colors.frame);
    const section = css(colors.toolbar || colors.frame);
    const primary = css(colors.toolbar_text || colors.bookmark_text || colors.tab_background_text);
    if (!background || !section || !primary) return null;
    return {background: background, section: section, primary: primary, onPrimary: section};
}

/**
 * Load the current theme for the page
 */
function checkTheme() {
    return sync_local.get("settings").then((result) => {
        const settings = result !== undefined && result["settings"] !== undefined ? result["settings"] : {};
        return getTheme(settings["theme"] || "light");
    }).then((theme) => {
        uiApplyTheme(theme);
        return theme;
    });
}

if (typeof window !== "undefined") {
    window.matchMedia("(prefers-color-scheme: dark)").addEventListener("change", () => checkTheme());
    if (browser.theme !== undefined && browser.theme.onUpdated !== undefined) browser.theme.onUpdated.addListener(() => checkTheme());
}

function getDate() {
    let todayDate = new Date();
    let today = "";
    today = todayDate.getFullYear() + "-";
    let month = todayDate.getMonth() + 1;
    if (month < 10) today = today + "0" + month + "-";
    else today = today + "" + month + "-";
    let day = todayDate.getDate();
    if (day < 10) today = today + "0" + day + " ";
    else today = today + "" + day + " ";
    let hour = todayDate.getHours();
    if (hour < 10) today = today + "0" + hour + ":";
    else today = today + "" + hour + ":";
    let minute = todayDate.getMinutes();
    if (minute < 10) today = today + "0" + minute + ":";
    else today = today + "" + minute + ":";
    let second = todayDate.getSeconds();
    if (second < 10) today = today + "0" + second;
    else today = today + "" + second;

    return today;
}

function correctDatetime(datetime) {
    let todayDate = new Date(datetime);
    let today = "";
    today = todayDate.getFullYear() + "-";
    let month = todayDate.getMonth() + 1;
    if (month < 10) today = today + "0" + month + "-";
    else today = today + "" + month + "-";
    let day = todayDate.getDate();
    if (day < 10) today = today + "0" + day + " ";
    else today = today + "" + day + " ";
    let hour = todayDate.getHours();
    if (hour < 10) today = today + "0" + hour + ":";
    else today = today + "" + hour + ":";
    let minute = todayDate.getMinutes();
    if (minute < 10) today = today + "0" + minute + ":";
    else today = today + "" + minute + ":";
    let second = todayDate.getSeconds();
    if (second < 10) today = today + "0" + second;
    else today = today + "" + second;

    return today;
}

/**
 * This function is used to convert a datetime string to a displayable format
 * @param datetime The datetime string to convert
 * @param format The format to use (to force): if undefined, the format will be taken from the settings["datetime-format"]
 * @param also_time If true (default), the time will be included in the displayable format
 * @returns {string} The datetime string in the displayable format
 */
function datetimeToDisplay(datetime, format = undefined, also_time = true) {
    //if datetime is not a valid Date, it probably it's "Never", return it as it is
    if (isNaN(new Date(datetime).getTime())) {
        return datetime;
    }

    let date = new Date(datetime);
    let year = date.getFullYear();
    let month = date.getMonth() + 1;
    if (month < 10) month = "0" + month;
    else month = "" + month;
    let day = date.getDate();
    if (day < 10) day = "0" + day;
    else day = "" + day;
    let hour = date.getHours();
    if (hour < 10) hour = "0" + hour;
    else hour = "" + hour;
    let minute = date.getMinutes();
    if (minute < 10) minute = "0" + minute;
    else minute = "" + minute;
    let second = date.getSeconds();
    if (second < 10) second = "0" + second;
    else second = "" + second;

    let formatToUse = format;
    if (format === undefined) {
        formatToUse = settings_json["datetime-format"];
    }
    if (formatToUse === undefined || formatToUse === "auto") return dateToReadableText(date, also_time);
    if (!supportedDatetimeFormat.includes(formatToUse)) {
        formatToUse = "yyyymmdd1";
    }

    let time_12h = false; //if "-12h" is in the format, the time will be displayed in 12h format (am/pm too)
    if (formatToUse !== undefined && formatToUse.toString().includes("-12h")) {
        time_12h = true;
    }

    let datetimeToReturn = "";

    if (formatToUse === "yyyymmdd1") {
        //YYYY-MM-DD HH:MM:SS
        datetimeToReturn = `${year}-${month}-${day}`;
    } else if (formatToUse === "yyyyddmm1") {
        //YYYY-DD-MM HH:MM:SS
        datetimeToReturn = `${year}-${day}-${month}`;
    } else if (formatToUse === "ddmmyyyy1") {
        //DD/MM/YYYY HH:MM:SS
        datetimeToReturn = `${day}/${month}/${year}`;
    } else if (formatToUse === "ddmmyyyy2") {
        //DD.MM.YYYY HH:MM:SS
        datetimeToReturn = `${day}.${month}.${year}`;
    } else if (formatToUse === "mmddyyyy1") {
        //MM/DD/YYYY HH:MM:SS
        datetimeToReturn = `${month}/${day}/${year}`;
    } else if (formatToUse === "ddmmyyyy1-12h") {
        //DD/MM/YYYY HH:MM:SS a.m./p.m.
        datetimeToReturn = `${day}/${month}/${year}`;
    }

    if (also_time) {
        if (time_12h) {
            let am_pm = "a.m.";
            if (hour >= 12) {
                am_pm = "p.m.";
                if (hour > 12) hour -= 12;
            }
            datetimeToReturn += ` ${hour}:${minute}:${second} ${am_pm}`;
        } else {
            datetimeToReturn += ` ${hour}:${minute}:${second}`;
        }
    }

    return datetimeToReturn;
}

/**
 * "Yesterday, 21:07", "28 December, 9:14", "28 December 2025", in the language of the interface
 */
function dateToReadableText(date, also_time = true) {
    const locale = languageToUse === "pt-br" ? "pt-BR" : languageToUse;
    const startOfDay = (value) => new Date(value.getFullYear(), value.getMonth(), value.getDate()).getTime();
    const now = new Date();
    const days = Math.round((startOfDay(date) - startOfDay(now)) / (24 * 60 * 60 * 1000));
    let day;
    if (days === 0 || days === -1) {
        day = new Intl.RelativeTimeFormat(locale, {numeric: "auto"}).format(days, "day");
    } else {
        const options = {day: "numeric", month: "long"};
        if (date.getFullYear() !== now.getFullYear()) options.year = "numeric";
        day = new Intl.DateTimeFormat(locale, options).format(date);
    }
    if (!also_time) return day;
    return day + ", " + new Intl.DateTimeFormat(locale, {hour: "numeric", minute: "2-digit"}).format(date);
}

/**
 * Use this function to capture errors and save on the local storage (to be used as logs)
 * @param context {string} - context of the error (where it happened) || use format "file::function[::line]"
 * @param text {string} - text to be saved as error || it's automatically saved also the date and time
 * @param url {string} - url of the page where the error happened (if applicable)
 */
const MAX_ERROR_LOGS = 200;

// Only the website is recorded, and only when it is a real one: never the full address of a page,
// which may say what somebody was reading.
function sanitizeErrorUrl(url) {
    if (IS_SAFARI || typeof url !== "string" || !/^https?:\/\//.test(url) || url.startsWith("https://addons.mozilla.org")) return ""; //nothing at all in Safari
    try {
        return new URL(url).origin;
    } catch (e) {
        return "";
    }
}

function sanitizeErrorText(text) {
    return String(text).replace(/https?:\/\/[^\s"'<>]+/g, (url) => sanitizeErrorUrl(url) || "(address)");
}

function onError(context, text, url = undefined) {
    try {
        let safeUrl = sanitizeErrorUrl(url);
        browser.storage.sync.get("anonymous-userid").then((resultSync) => {
            let anonymous_userid = resultSync["anonymous-userid"];
            if (anonymous_userid === undefined) {
                anonymous_userid = generateSecureUUID();
                browser.storage.sync.set({"anonymous-userid": anonymous_userid});
            }
            const error = {
                datetime: getDate(),
                context: context,
                error: sanitizeErrorText(text),
                url: safeUrl,
                "notefox-version": browser.runtime.getManifest().version,
                "anonymous-userid": anonymous_userid,
            };
            browser.storage.local.get("error-logs").then((result) => {
                let error_logs = Array.isArray(result["error-logs"]) ? result["error-logs"] : [];
                error_logs.push(error);
                if (error_logs.length > MAX_ERROR_LOGS) error_logs = error_logs.slice(error_logs.length - MAX_ERROR_LOGS);
                browser.storage.local.set({"error-logs": error_logs});
            });
        });
    } catch (e) {
        // never let error logging throw
    }
}

function onTelemetry(action, context = null, url = null, os, other = null) {
    //only if somebody has chosen to send it
    if (settings_json["send-telemetry"] !== true && settings_json["send-telemetry"] !== "yes") return;
    const notefox_version = browser.runtime.getManifest().version;
    const browser_name = webBrowserUsed;
    let notefox_account = null;
    let anonymous_userid = null;
    let language = languageToUse;
    let browser_version = null;
    const current_datetime = getDate();
    browser.storage.sync
        .get(["notefox-account", "anonymous-userid"])
        .then((resultSync) => {
            if (resultSync !== undefined) {
                notefox_account = resultSync["notefox-account"] !== undefined;
                if (resultSync["anonymous-userid"] !== undefined) {
                    anonymous_userid = resultSync["anonymous-userid"];
                } else {
                    anonymous_userid = generateSecureUUID();
                    browser.storage.sync.set({"anonymous-userid": anonymous_userid});
                }
            } else {
                notefox_account = false;
            }

            //only Firefox has it
            (browser.runtime.getBrowserInfo !== undefined ? browser.runtime.getBrowserInfo() : Promise.resolve(undefined))
                .then((info) => {
                    if (info !== undefined && info.version !== undefined) {
                        browser_version = info.version;
                    } else {
                        browser_version = null;
                    }
                    const telemetry_logs = {
                        "client-datetime": current_datetime,
                        action: action,
                        context: context,
                        url: sanitizeErrorUrl(url) || null,
                        browser: browser_name,
                        "browser-version": browser_version,
                        os: os,
                        "notefox-version": notefox_version,
                        "notefox-account": notefox_account,
                        "anonymous-userid": anonymous_userid,
                        language: language,
                        other: other,
                    };
                    //console.log("Telemetry log:", telemetry_logs);
                    browser.storage.local.get("telemetry").then((result) => {
                        let telemetry = [];
                        if (result["telemetry"] !== undefined) {
                            telemetry = result["telemetry"];
                        }
                        telemetry.push(telemetry_logs);
                        browser.storage.local.set({telemetry: telemetry});
                    });
                })
                .catch((error) => {
                    console.error("Error getting browser info for telemetry:", error);
                    onError(
                        "telemetry::onTelemetry",
                        "Error getting browser info for telemetry: " + error
                    );
                    browser_version = null;
                });
        });
}

function generateSecureUUID() {
    if (crypto && crypto.getRandomValues) {
        // Crittograficamente sicuro
        const array = new Uint8Array(16);
        crypto.getRandomValues(array);

        array[6] = (array[6] & 0x0f) | 0x40; // Version 4
        array[8] = (array[8] & 0x3f) | 0x80; // Variant

        const hex = Array.from(array)
            .map((b) => b.toString(16).padStart(2, "0"))
            .join("");
        return [
            hex.substring(0, 8),
            hex.substring(8, 12),
            hex.substring(12, 16),
            hex.substring(16, 20),
            hex.substring(20, 32),
        ].join("-");
    }

    // Fallback alla tua funzione
    return "xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx".replace(/[xy]/g, function (c) {
        const r = (Math.random() * 16) | 0;
        const v = c === "x" ? r : (r & 0x3) | 0x8;
        return v.toString(16);
    });
}

function checkOperatingSystem() {
    let info = browser.runtime.getPlatformInfo();
    info.then(getOperatingSystem);
    //"mac", "win", "linux", "bsd", "android", "ios", "other", ...
    // Docs: (https://developer.mozilla.org/en-US/docs/Mozilla/Add-ons/WebExtensions/API/runtime/PlatformOs)ˇ
}

function getOperatingSystem(info) {
    if (info.os === "mac") currentOS = "mac";
    else currentOS = info.os;
}

function cloneNoteData(obj) {
    if (obj === undefined || obj === null) return {};
    return JSON.parse(JSON.stringify(obj));
}

/**
 * Append to the existing text only the parts (of the imported one) which it
 * doesn't have yet, so that importing the same file twice adds nothing.
 */
function mergeTextParts(existingText, importedText, separator, caseInsensitive = false) {
    const split = (text) => (text || "").split(separator).map((part) => part.trim()).filter((part) => part !== "");
    const key = (part) => caseInsensitive ? part.toLowerCase() : part;
    const existingParts = split(existingText);
    if (existingParts.length === 0) return importedText || "";
    const known = new Set(existingParts.map(key));
    const newParts = split(importedText).filter((part) => !known.has(key(part)));
    if (newParts.length === 0) return existingText;
    return [existingText].concat(newParts).join(separator);
}

function mergeTwoNotes(existingNote, importedNote) {
    const merged = cloneNoteData(existingNote || {});
    const imp = cloneNoteData(importedNote || {});

    merged["notes"] = mergeTextParts(merged["notes"], imp["notes"], "<br><br>---<br><br>");
    merged["title"] = mergeTextParts(merged["title"], imp["title"], " / ", true);

    const combinedTags = [];
    const seenTags = new Set();
    const addTags = (arr) => {
        if (!Array.isArray(arr)) return;
        arr.forEach((tag) => {
            if (typeof tag !== "string") return;
            const trimmed = tag.trim();
            const lower = trimmed.toLowerCase();
            if (trimmed !== "" && !seenTags.has(lower)) {
                seenTags.add(lower);
                combinedTags.push(trimmed);
            }
        });
    };
    addTags(merged["tags-text"]);
    addTags(imp["tags-text"]);
    merged["tags-text"] = combinedTags;

    //the screenshots of both, once each
    const mergedAttachments = (Array.isArray(merged["attachments"]) ? merged["attachments"] : []).slice();
    (Array.isArray(imp["attachments"]) ? imp["attachments"] : []).forEach((item) => {
        if (item && item["id"] && !mergedAttachments.some((existing) => existing && existing["id"] === item["id"])) mergedAttachments.push(item);
    });
    if (mergedAttachments.length > 0) merged["attachments"] = mergedAttachments;

    if ((!merged["tag-folder"] || merged["tag-folder"] === "") && imp["tag-folder"]) {
        merged["tag-folder"] = imp["tag-folder"];
    }

    if ((!merged["tag-colour"] || merged["tag-colour"] === "none") && imp["tag-colour"] && imp["tag-colour"] !== "none") {
        merged["tag-colour"] = imp["tag-colour"];
    }

    const mergedContent = mergeTextParts(merged["content"], imp["content"], "\n---\n");
    if (mergedContent !== "") merged["content"] = mergedContent;

    const existingTime = merged["last-update"] ? new Date(merged["last-update"]).getTime() : NaN;
    const importedTime = imp["last-update"] ? new Date(imp["last-update"]).getTime() : NaN;
    if (!isNaN(importedTime) && (isNaN(existingTime) || importedTime > existingTime)) {
        merged["last-update"] = imp["last-update"];
    } else if (!merged["last-update"] && imp["last-update"]) {
        merged["last-update"] = imp["last-update"];
    }

    return merged;
}

function normalizeTagColourValue(colour) {
    if (typeof colour !== "string") return "none";
    const trimmed = colour.trim().toLowerCase();
    return trimmed === "" ? "none" : trimmed;
}

function normalizeTagsArrayForComparison(tags) {
    if (!Array.isArray(tags)) return [];
    const seen = new Set();
    const out = [];
    for (let i = 0; i < tags.length; i++) {
        if (typeof tags[i] !== "string") continue;
        const trimmed = tags[i].trim().toLowerCase();
        if (trimmed !== "" && !seen.has(trimmed)) {
            seen.add(trimmed);
            out.push(trimmed);
        }
    }
    out.sort();
    return out;
}

function canonicalizeNoteForComparison(note, entryFallbackColour) {
    const n = note || {};
    const noteColour = normalizeTagColourValue(n["tag-colour"]);
    const effectiveColour = noteColour !== "none"
        ? noteColour
        : normalizeTagColourValue(entryFallbackColour);
    return {
        title: typeof n["title"] === "string" ? n["title"].trim() : "",
        notes: typeof n["notes"] === "string" ? n["notes"].replace(/\r\n/g, "\n").trim() : "",
        tagColour: effectiveColour,
        tagFolder: typeof n["tag-folder"] === "string" ? n["tag-folder"].trim() : "",
        tags: normalizeTagsArrayForComparison(n["tags-text"]),
        content: typeof n["content"] === "string" ? n["content"].replace(/\r\n/g, "\n").trim() : "",
        attachments: (Array.isArray(n["attachments"]) ? n["attachments"] : []).map((item) => item && item["id"]).filter((id) => typeof id === "string").sort().join(","),
    };
}

function areNotesEqual(noteA, noteB, fallbackColourA, fallbackColourB) {
    const a = canonicalizeNoteForComparison(noteA, fallbackColourA);
    const b = canonicalizeNoteForComparison(noteB, fallbackColourB);
    if (a.title !== b.title) return false;
    if (a.notes !== b.notes) return false;
    if (a.tagColour !== b.tagColour) return false;
    if (a.tagFolder !== b.tagFolder) return false;
    if (a.content !== b.content) return false;
    if (a.attachments !== b.attachments) return false;
    if (a.tags.length !== b.tags.length) return false;
    for (let i = 0; i < a.tags.length; i++) {
        if (a.tags[i] !== b.tags[i]) return false;
    }
    return true;
}

function decodeHtmlEntitiesForDiff(str) {
    if (!str) return "";
    return str
        .replace(/&nbsp;/gi, " ")
        .replace(/&quot;/gi, "\"")
        .replace(/&#39;|&#x27;|&apos;/gi, "'")
        .replace(/&lt;/gi, "<")
        .replace(/&gt;/gi, ">")
        .replace(/&#(\d+);/g, (_, code) => {
            const n = parseInt(code, 10);
            return n <= 0x10FFFF ? String.fromCodePoint(n) : _;
        })
        .replace(/&#x([0-9a-f]+);/gi, (_, hex) => {
            const n = parseInt(hex, 16);
            return n <= 0x10FFFF ? String.fromCodePoint(n) : _;
        })
        .replace(/&amp;/gi, "&");
}

function htmlToDiffLines(html) {
    if (typeof html !== "string" || html.trim() === "") return [];
    let text = html.replace(/\r\n/g, "\n").replace(/\r/g, "\n");
    // Collapse empty block placeholders like <div><br></div> or <p><br></p> to a single newline
    text = text.replace(/<(div|p|li|h[1-6]|blockquote)[^>]*>\s*<br\s*\/?>\s*<\/\1>/gi, "\n");
    // A block starts on its own line, also after some text
    text = text.replace(/<(ul|ol|div|p|h[1-6]|blockquote|pre)[^>]*>/gi, "\u0001");
    text = text.replace(/<li[^>]*>/gi, "• ");
    text = text.replace(/<br\s*\/?>/gi, "\n");
    text = text.replace(/<hr\s*\/?>/gi, "\n---\n");
    text = text.replace(/<\/(div|p|li|tr|h[1-6]|blockquote|pre)>/gi, "\n");
    text = text.replace(/<[^>]+>/g, "");
    text = text.replace(/([^\n\u0001])\u0001+/g, "$1\n").replace(/\u0001/g, "");
    text = decodeHtmlEntitiesForDiff(text);
    // Remove a single trailing newline emitted by closing the final block element
    if (text.endsWith("\n")) {
        text = text.slice(0, -1);
    }
    return text === "" ? [] : text.split("\n");
}

function computeLineDiff(oldLines, newLines) {
    const a = Array.isArray(oldLines) ? oldLines : [];
    const b = Array.isArray(newLines) ? newLines : [];

    let prefix = 0;
    while (prefix < a.length && prefix < b.length && a[prefix] === b[prefix]) {
        prefix++;
    }

    let suffix = 0;
    while (
        suffix < (a.length - prefix) &&
        suffix < (b.length - prefix) &&
        a[a.length - 1 - suffix] === b[b.length - 1 - suffix]
    ) {
        suffix++;
    }

    const result = [];
    for (let i = 0; i < prefix; i++) {
        result.push({type: "equal", oldLine: i + 1, newLine: i + 1, text: a[i]});
    }

    const midA = a.slice(prefix, a.length - suffix);
    const midB = b.slice(prefix, b.length - suffix);
    const m = midA.length;
    const n = midB.length;

    if (m === 0 && n === 0) {
        // Nothing in middle
    } else if (m === 0) {
        for (let j = 0; j < n; j++) {
            result.push({type: "added", oldLine: null, newLine: prefix + j + 1, text: midB[j]});
        }
    } else if (n === 0) {
        for (let i = 0; i < m; i++) {
            result.push({type: "removed", oldLine: prefix + i + 1, newLine: null, text: midA[i]});
        }
    } else if (m * n <= 1000000) {
        // LCS DP table using flat Int32Array for speed and low memory
        const cols = n + 1;
        const dp = new Int32Array((m + 1) * cols);
        for (let i = m - 1; i >= 0; i--) {
            const rowOffset = i * cols;
            const nextRowOffset = (i + 1) * cols;
            for (let j = n - 1; j >= 0; j--) {
                if (midA[i] === midB[j]) {
                    dp[rowOffset + j] = dp[nextRowOffset + j + 1] + 1;
                } else {
                    const down = dp[nextRowOffset + j];
                    const right = dp[rowOffset + j + 1];
                    dp[rowOffset + j] = down >= right ? down : right;
                }
            }
        }

        let i = 0;
        let j = 0;
        while (i < m && j < n) {
            if (midA[i] === midB[j]) {
                result.push({type: "equal", oldLine: prefix + i + 1, newLine: prefix + j + 1, text: midA[i]});
                i++;
                j++;
            } else if (dp[(i + 1) * cols + j] >= dp[i * cols + j + 1]) {
                result.push({type: "removed", oldLine: prefix + i + 1, newLine: null, text: midA[i]});
                i++;
            } else {
                result.push({type: "added", oldLine: null, newLine: prefix + j + 1, text: midB[j]});
                j++;
            }
        }
        while (i < m) {
            result.push({type: "removed", oldLine: prefix + i + 1, newLine: null, text: midA[i]});
            i++;
        }
        while (j < n) {
            result.push({type: "added", oldLine: null, newLine: prefix + j + 1, text: midB[j]});
            j++;
        }
    } else {
        // Fallback for extremely large notes
        for (let i = 0; i < m; i++) {
            result.push({type: "removed", oldLine: prefix + i + 1, newLine: null, text: midA[i]});
        }
        for (let j = 0; j < n; j++) {
            result.push({type: "added", oldLine: null, newLine: prefix + j + 1, text: midB[j]});
        }
    }

    for (let k = 0; k < suffix; k++) {
        const oldIdx = a.length - suffix + k;
        const newIdx = b.length - suffix + k;
        result.push({type: "equal", oldLine: oldIdx + 1, newLine: newIdx + 1, text: a[oldIdx]});
    }

    return result;
}

function computeInlineWordDiff(oldText, newText) {
    const a = typeof oldText === "string" ? oldText.split(/(\s+)/).filter((t) => t !== "") : [];
    const b = typeof newText === "string" ? newText.split(/(\s+)/).filter((t) => t !== "") : [];
    const m = a.length;
    const n = b.length;

    if (m === 0 && n === 0) return {oldParts: [], newParts: []};
    if (m * n > 25000) {
        return {
            oldParts: oldText ? [{text: oldText, changed: true}] : [],
            newParts: newText ? [{text: newText, changed: true}] : [],
        };
    }

    const cols = n + 1;
    const dp = new Int32Array((m + 1) * cols);
    for (let i = m - 1; i >= 0; i--) {
        for (let j = n - 1; j >= 0; j--) {
            if (a[i] === b[j]) {
                dp[i * cols + j] = dp[(i + 1) * cols + j + 1] + 1;
            } else {
                const down = dp[(i + 1) * cols + j];
                const right = dp[i * cols + j + 1];
                dp[i * cols + j] = down >= right ? down : right;
            }
        }
    }

    const pushPart = (arr, text, changed) => {
        if (!text) return;
        if (arr.length > 0 && arr[arr.length - 1].changed === changed) {
            arr[arr.length - 1].text += text;
        } else {
            arr.push({text, changed});
        }
    };

    const oldParts = [];
    const newParts = [];
    let i = 0;
    let j = 0;
    while (i < m && j < n) {
        if (a[i] === b[j]) {
            pushPart(oldParts, a[i], false);
            pushPart(newParts, b[j], false);
            i++;
            j++;
        } else if (dp[(i + 1) * cols + j] >= dp[i * cols + j + 1]) {
            pushPart(oldParts, a[i], true);
            i++;
        } else {
            pushPart(newParts, b[j], true);
            j++;
        }
    }
    while (i < m) {
        pushPart(oldParts, a[i], true);
        i++;
    }
    while (j < n) {
        pushPart(newParts, b[j], true);
        j++;
    }

    return {oldParts, newParts};
}

function getFirstNonEmptyDiffLine(html) {
    const lines = htmlToDiffLines(html || "");
    for (let i = 0; i < lines.length; i++) {
        const t = lines[i].trim();
        if (t !== "") return t.toLowerCase();
    }
    return "";
}

/**
 * Copy of a "websites" object without what is not a note: a file to import may
 * contain anything, and an unexpected value must not stop the whole import.
 */
function cleanWebsitesForImport(websites) {
    const result = {};
    if (!websites || typeof websites !== "object" || Array.isArray(websites)) return result;
    Object.keys(websites).forEach((url) => {
        if (url === "__proto__" || !websites[url] || typeof websites[url] !== "object" || Array.isArray(websites[url])) return;
        const entry = migrateEntryToAllNotes(cloneNoteData(websites[url]));
        entry["all-notes"] = entry["all-notes"].filter((note) => note && typeof note === "object" && !Array.isArray(note));
        entry["all-notes"].forEach((note) => {
            ["notes", "title", "content", "last-update", "tag-folder", "tag-colour"].forEach((field) => {
                if (note[field] === undefined || typeof note[field] === "string") return;
                if (typeof note[field] === "number") note[field] = String(note[field]);
                else delete note[field];
            });
            note["tags-text"] = Array.isArray(note["tags-text"]) ? note["tags-text"].filter((tag) => typeof tag === "string") : [];
        });
        result[url] = entry;
    });
    return result;
}

/**
 * Copy of the notes to import without the ones identical to a note of the other store
 */
function removeNotesFoundIn(importedWebsites, otherWebsites) {
    const websites = cleanWebsitesForImport(importedWebsites);
    const others = cleanWebsitesForImport(otherWebsites);
    let removedCount = 0;
    Object.keys(websites).forEach((url) => {
        if (!Object.prototype.hasOwnProperty.call(others, url)) return;
        const available = others[url]["all-notes"].slice();
        const notes = websites[url]["all-notes"].filter((note) => {
            const found = available.findIndex((other) => areNotesEqual(note, other, websites[url]["tag-colour"], others[url]["tag-colour"]));
            if (found === -1) return true;
            available.splice(found, 1);
            removedCount++;
            return false;
        });
        if (notes.length === 0) delete websites[url];
        else websites[url]["all-notes"] = notes;
    });
    return {websites, removedCount};
}

/**
 * Pairs of adjacent words of a note (single characters where words aren't
 * separated by spaces): unlike single words, different notes hardly share them.
 */
function getNoteShingles(note) {
    const text = ((note["title"] || "") + " " + htmlToDiffLines(note["notes"] || "").join(" ")).toLowerCase()
        .replace(/[\u3040-\u30ff\u3400-\u9fff]/g, " $& ");
    const words = text.split(/[\s.,;:!?()"'\[\]{}]+/).filter((word) => word !== "");
    if (words.length < 2) return new Set(words);
    const shingles = new Set();
    for (let i = 0; i < words.length - 1; i++) shingles.add(words[i] + " " + words[i + 1]);
    return shingles;
}

function getShinglesSimilarity(a, b) {
    if (a.size === 0 && b.size === 0) return 1;
    let common = 0;
    a.forEach((item) => {
        if (b.has(item)) common++;
    });
    return 2 * common / (a.size + b.size);
}

const IMPORT_SIMILARITY_THRESHOLD = 0.3;

function matchEntryNotesForImport(existingEntry, importedEntry) {
    const existingNotes = Array.isArray(existingEntry && existingEntry["all-notes"]) ? existingEntry["all-notes"] : [];
    const importedNotes = Array.isArray(importedEntry && importedEntry["all-notes"]) ? importedEntry["all-notes"] : [];
    const exFallbackColour = existingEntry ? existingEntry["tag-colour"] : undefined;
    const impFallbackColour = importedEntry ? importedEntry["tag-colour"] : undefined;

    const claimedExisting = new Set();
    const claimedImported = new Set();
    const identicalPairs = [];
    const conflictPairs = [];
    const newImportedIndices = [];

    // Pass 1: Exact semantic match (identical notes -> NOT conflicts)
    for (let j = 0; j < importedNotes.length; j++) {
        for (let i = 0; i < existingNotes.length; i++) {
            if (claimedExisting.has(i)) continue;
            if (areNotesEqual(existingNotes[i], importedNotes[j], exFallbackColour, impFallbackColour)) {
                claimedExisting.add(i);
                claimedImported.add(j);
                identicalPairs.push({existingIndex: i, importedIndex: j});
                break;
            }
        }
    }

    // Pass 2: Match remaining notes by exact non-empty case-insensitive title
    for (let j = 0; j < importedNotes.length; j++) {
        if (claimedImported.has(j)) continue;
        const impTitle = (importedNotes[j]["title"] || "").trim().toLowerCase();
        if (impTitle === "") continue;
        for (let i = 0; i < existingNotes.length; i++) {
            if (claimedExisting.has(i)) continue;
            if ((existingNotes[i]["title"] || "").trim().toLowerCase() === impTitle) {
                claimedExisting.add(i);
                claimedImported.add(j);
                conflictPairs.push({existingIndex: i, importedIndex: j});
                break;
            }
        }
    }

    // Pass 3: Match remaining untitled/renamed notes by identical first non-empty line
    for (let j = 0; j < importedNotes.length; j++) {
        if (claimedImported.has(j)) continue;
        const impFirst = getFirstNonEmptyDiffLine(importedNotes[j]["notes"]);
        if (impFirst === "") continue;
        for (let i = 0; i < existingNotes.length; i++) {
            if (claimedExisting.has(i)) continue;
            if (getFirstNonEmptyDiffLine(existingNotes[i]["notes"]) === impFirst) {
                claimedExisting.add(i);
                claimedImported.add(j);
                conflictPairs.push({existingIndex: i, importedIndex: j});
                break;
            }
        }
    }

    // Pass 4: Pair the remaining notes only if their text is similar: two
    // unrelated notes are not a conflict, the imported one is a new note
    const remainingExisting = [];
    for (let i = 0; i < existingNotes.length; i++) {
        if (!claimedExisting.has(i)) remainingExisting.push({index: i, shingles: getNoteShingles(existingNotes[i])});
    }
    const remainingImported = [];
    for (let j = 0; j < importedNotes.length; j++) {
        if (!claimedImported.has(j)) remainingImported.push({index: j, shingles: getNoteShingles(importedNotes[j])});
    }

    const similarPairs = [];
    remainingExisting.forEach((existing) => {
        remainingImported.forEach((imported) => {
            const similarity = getShinglesSimilarity(existing.shingles, imported.shingles);
            if (similarity >= IMPORT_SIMILARITY_THRESHOLD) similarPairs.push({existingIndex: existing.index, importedIndex: imported.index, similarity: similarity});
        });
    });
    similarPairs.sort((a, b) => b.similarity - a.similarity);
    similarPairs.forEach((pair) => {
        if (claimedExisting.has(pair.existingIndex) || claimedImported.has(pair.importedIndex)) return;
        claimedExisting.add(pair.existingIndex);
        claimedImported.add(pair.importedIndex);
        conflictPairs.push({existingIndex: pair.existingIndex, importedIndex: pair.importedIndex});
    });
    remainingImported.forEach((imported) => {
        if (!claimedImported.has(imported.index)) newImportedIndices.push(imported.index);
    });

    conflictPairs.sort((a, b) => a.existingIndex - b.existingIndex || a.importedIndex - b.importedIndex);

    return {identicalPairs, conflictPairs, newImportedIndices};
}

function detectImportConflicts(existingWebsites, importedWebsites) {
    const existingCopy = cleanWebsitesForImport(existingWebsites);
    const importedCopy = cleanWebsitesForImport(importedWebsites);

    const conflicts = [];
    const nonConflictUrls = [];
    const newNotesOnExistingUrls = [];
    const identicalUrls = [];
    let identicalCount = 0;
    let newNotesCount = 0;

    for (const url in importedCopy) {
        if (!Object.prototype.hasOwnProperty.call(importedCopy, url)) continue;
        if (Object.prototype.hasOwnProperty.call(existingCopy, url) && existingCopy[url] !== undefined) {
            let entryType = "domain";
            if (url === "**global") {
                entryType = "global";
            } else if (url.endsWith("/*")) {
                entryType = "subdomain";
            } else if (importedCopy[url]["domain"] || existingCopy[url]["domain"]) {
                entryType = "page";
            }

            const matched = matchEntryNotesForImport(existingCopy[url], importedCopy[url]);
            identicalCount += matched.identicalPairs.length;

            if (matched.conflictPairs.length === 0 && matched.newImportedIndices.length === 0) {
                identicalUrls.push(url);
                continue;
            }

            for (let k = 0; k < matched.conflictPairs.length; k++) {
                const pair = matched.conflictPairs[k];
                conflicts.push({
                    conflictKey: `${url}\u0000${pair.existingIndex}\u0000${pair.importedIndex}`,
                    url: url,
                    type: entryType,
                    existingIndex: pair.existingIndex,
                    importedIndex: pair.importedIndex,
                    existingNote: existingCopy[url]["all-notes"][pair.existingIndex],
                    importedNote: importedCopy[url]["all-notes"][pair.importedIndex],
                    existingEntry: existingCopy[url],
                    importedEntry: importedCopy[url],
                });
            }

            for (let k = 0; k < matched.newImportedIndices.length; k++) {
                newNotesOnExistingUrls.push({
                    url: url,
                    importedIndex: matched.newImportedIndices[k],
                });
                newNotesCount++;
            }
        } else {
            nonConflictUrls.push(url);
            const impNotes = Array.isArray(importedCopy[url]["all-notes"]) ? importedCopy[url]["all-notes"] : [];
            newNotesCount += Math.max(1, impNotes.length);
        }
    }

    return {
        conflicts,
        nonConflictUrls,
        newNotesOnExistingUrls,
        newNotesCount,
        identicalUrls,
        identicalCount,
        existingMigrated: existingCopy,
        importedMigrated: importedCopy,
    };
}

/**
 * The synchronisation keeps the newest version of an address: what the user chooses to import must
 * be newer than what was there, otherwise the other devices would put the old one back
 */
function getImportedNoteDate(note, existing) {
    return noteDateToTime(note["last-update"]) > noteDateToTime(existing["last-update"]) ? note["last-update"] : getDate();
}

function applyImportWithResolutions(existingWebsites, importedWebsites, resolutionsMap, defaultAction = "skip") {
    const {
        conflicts,
        nonConflictUrls,
        newNotesOnExistingUrls,
        identicalCount,
        existingMigrated,
        importedMigrated,
    } = detectImportConflicts(existingWebsites, importedWebsites);
    const resultWebsites = cloneNoteData(existingMigrated);
    const stats = {imported: 0, overwritten: 0, skipped: 0, merged: 0, unchanged: identicalCount};

    for (let i = 0; i < nonConflictUrls.length; i++) {
        const url = nonConflictUrls[i];
        resultWebsites[url] = cloneNoteData(importedMigrated[url]);
        const impNotes = resultWebsites[url]["all-notes"];
        impNotes.forEach(renewNoteIdentity);
        stats.imported += Math.max(1, impNotes.length);
    }

    for (let i = 0; i < newNotesOnExistingUrls.length; i++) {
        const {url, importedIndex} = newNotesOnExistingUrls[i];
        if (!Array.isArray(resultWebsites[url]["all-notes"])) {
            resultWebsites[url]["all-notes"] = [];
        }
        const impNote = renewNoteIdentity(cloneNoteData(importedMigrated[url]["all-notes"][importedIndex]));
        if (normalizeTagColourValue(impNote["tag-colour"]) === "none" &&
            normalizeTagColourValue(importedMigrated[url]["tag-colour"]) !== "none") {
            impNote["tag-colour"] = importedMigrated[url]["tag-colour"];
        }
        const newest = resultWebsites[url]["all-notes"].reduce((latest, note) => noteDateToTime(note["last-update"]) > noteDateToTime(latest["last-update"]) ? note : latest, {});
        impNote["last-update"] = getImportedNoteDate(impNote, newest);
        resultWebsites[url]["all-notes"].push(impNote);
        stats.imported++;
    }

    for (let i = 0; i < conflicts.length; i++) {
        const conflict = conflicts[i];
        const url = conflict.url;
        let action = defaultAction;
        if (resolutionsMap && typeof resolutionsMap.get === "function") {
            if (resolutionsMap.has(conflict.conflictKey)) {
                action = resolutionsMap.get(conflict.conflictKey);
            } else if (resolutionsMap.has(url)) {
                action = resolutionsMap.get(url);
            }
        }

        const existingEntry = resultWebsites[url];
        const importedEntry = importedMigrated[url];
        const existingNotes = Array.isArray(existingEntry["all-notes"]) ? existingEntry["all-notes"] : [];
        const importedNotes = Array.isArray(importedEntry["all-notes"]) ? importedEntry["all-notes"] : [];
        const exIdx = conflict.existingIndex;
        const impIdx = conflict.importedIndex;

        if (action === "overwrite") {
            //the note is still the existing one, with another content
            const replacement = cloneNoteData(importedNotes[impIdx]);
            replacement["last-update"] = getImportedNoteDate(replacement, existingNotes[exIdx]);
            ["note-id", "moved-at", "move-count"].forEach((field) => {
                if (existingNotes[exIdx][field] !== undefined) replacement[field] = existingNotes[exIdx][field];
                else delete replacement[field];
            });
            if (normalizeTagColourValue(replacement["tag-colour"]) === "none" &&
                normalizeTagColourValue(importedEntry["tag-colour"]) !== "none") {
                replacement["tag-colour"] = importedEntry["tag-colour"];
            }
            existingNotes[exIdx] = replacement;
            if (existingNotes.length === 1 && importedEntry["tag-colour"] !== undefined) {
                existingEntry["tag-colour"] = importedEntry["tag-colour"];
            }
            stats.overwritten++;
        } else if (action === "merge") {
            const mergedNote = mergeTwoNotes(existingNotes[exIdx], importedNotes[impIdx]);
            mergedNote["last-update"] = getImportedNoteDate(mergedNote, existingNotes[exIdx]);
            existingNotes[exIdx] = mergedNote;
            if (normalizeTagColourValue(existingEntry["tag-colour"]) === "none" &&
                normalizeTagColourValue(importedEntry["tag-colour"]) !== "none") {
                existingEntry["tag-colour"] = importedEntry["tag-colour"];
            }
            stats.merged++;
        } else {
            stats.skipped++;
        }
    }

    return {websites: resultWebsites, stats};
}

function normalizeLabelsRegistry(registry) {
    const out = {tags: [], folders: [], changes: {tags: {}, folders: {}}};
    if (!registry || typeof registry !== "object") return out;

    const addUnique = (arr, target, lowerCompare) => {
        if (!Array.isArray(arr)) return;
        const seen = new Set();
        arr.forEach((item) => {
            if (typeof item !== "string") return;
            const trimmed = item.trim();
            if (!trimmed) return;
            const key = lowerCompare ? trimmed.toLowerCase() : trimmed;
            if (!seen.has(key)) {
                seen.add(key);
                target.push(lowerCompare ? trimmed.toLowerCase() : trimmed);
            }
        });
    };

    addUnique(registry.tags, out.tags, true);
    addUnique(registry.folders, out.folders, false);
    out.tags.sort();
    out.folders.sort();

    ["tags", "folders"].forEach((kind) => {
        const changes = registry.changes && registry.changes[kind];
        if (!changes || typeof changes !== "object") return;
        Object.keys(changes).forEach((name) => {
            const change = changes[name];
            if (change && typeof change["at"] === "string") out.changes[kind][name] = {at: change["at"], deleted: change["deleted"] === true};
        });
    });
    return out;
}

/**
 * Add/remove a label, recording when: without it the synchronisation couldn't
 * tell a label deleted here from a label created on another device.
 * @param registry {object} - a normalized registry (changed in place)
 * @param kind {string} - "tag" or "folder"
 * @returns {boolean} - true if the label has been added
 */
function addLabelToRegistry(registry, kind, name) {
    const key = kind === "tag" ? "tags" : "folders";
    const label = kind === "tag" ? (name || "").trim().toLowerCase() : (name || "").trim();
    if (label === "" || registry[key].includes(label)) return false;
    registry[key].push(label);
    registry[key].sort();
    registry.changes[key][label] = {at: getDate(), deleted: false};
    return true;
}

function removeLabelFromRegistry(registry, kind, name) {
    const key = kind === "tag" ? "tags" : "folders";
    const label = kind === "tag" ? (name || "").trim().toLowerCase() : (name || "").trim();
    if (label === "") return;
    registry[key] = registry[key].filter((item) => item !== label);
    registry.changes[key][label] = {at: getDate(), deleted: true};
}

function parseSelectionKeysByUrl(selectedKeys, keySeparator = "\u0000") {
    const byUrl = new Map();
    if (!selectedKeys) return byUrl;
    selectedKeys.forEach((key) => {
        if (typeof key !== "string") return;
        const sepIdx = key.lastIndexOf(keySeparator);
        if (sepIdx === -1) return;
        const url = key.substring(0, sepIdx);
        const noteIdx = Number.parseInt(key.substring(sepIdx + keySeparator.length), 10);
        if (!Number.isInteger(noteIdx) || noteIdx < 0) return;
        if (!byUrl.has(url)) byUrl.set(url, new Set());
        byUrl.get(url).add(noteIdx);
    });
    return byUrl;
}

/**
 * Record the move (the note must already have its id, see ensureNoteIds()): the
 * synchronisation uses it to understand where the note has to be.
 */
function markNoteAsMoved(note) {
    note["moved-at"] = getDate();
    note["move-count"] = (Number(note["move-count"]) || 0) + 1;
    return note;
}

/**
 * An imported note is a new one, also when a note with the same id has been deleted
 */
function renewNoteIdentity(note) {
    note["note-id"] = generateSecureUUID();
    delete note["moved-at"];
    delete note["move-count"];
    return note;
}

function moveSelectedNotesBetweenStores(sourceWebsites, targetWebsites, selectedKeys, keySeparator = "\u0000") {
    const source = cloneNoteData(sourceWebsites || {});
    const target = cloneNoteData(targetWebsites || {});
    migrateWebsites(source);
    migrateWebsites(target);
    ensureNoteIds(source);
    ensureNoteIds(target);

    const byUrl = parseSelectionKeysByUrl(selectedKeys, keySeparator);
    let movedCount = 0;

    byUrl.forEach((indicesSet, url) => {
        const srcEntry = source[url];
        if (!srcEntry || !Array.isArray(srcEntry["all-notes"])) return;

        const keptNotes = [];
        const movedNotes = [];
        for (let i = 0; i < srcEntry["all-notes"].length; i++) {
            if (indicesSet.has(i)) {
                movedNotes.push(markNoteAsMoved(cloneNoteData(srcEntry["all-notes"][i])));
            } else {
                keptNotes.push(srcEntry["all-notes"][i]);
            }
        }

        if (movedNotes.length === 0) return;
        movedCount += movedNotes.length;

        if (keptNotes.length === 0) {
            delete source[url];
        } else {
            srcEntry["all-notes"] = keptNotes;
        }

        if (target[url] && Array.isArray(target[url]["all-notes"])) {
            target[url]["all-notes"].push(...movedNotes);
        } else {
            const newEntry = cloneNoteData(srcEntry);
            newEntry["all-notes"] = movedNotes;
            target[url] = newEntry;
        }
    });

    return {source, target, movedCount};
}

function collectLabelsWithCounts(activeWebsites, archivedWebsites, registry) {
    const normReg = normalizeLabelsRegistry(registry);
    const tagCounts = new Map();
    const folderCounts = new Map();

    normReg.tags.forEach((t) => tagCounts.set(t.toLowerCase(), 0));
    normReg.folders.forEach((f) => folderCounts.set(f, 0));

    const scanStore = (store) => {
        if (!store || typeof store !== "object") return;
        for (const url in store) {
            const entry = store[url];
            if (!entry || !Array.isArray(entry["all-notes"])) continue;
            for (const note of entry["all-notes"]) {
                if (Array.isArray(note["tags-text"])) {
                    const seenInNote = new Set();
                    for (const rawTag of note["tags-text"]) {
                        if (typeof rawTag !== "string") continue;
                        const t = rawTag.trim().toLowerCase();
                        if (t && !seenInNote.has(t)) {
                            seenInNote.add(t);
                            tagCounts.set(t, (tagCounts.get(t) || 0) + 1);
                        }
                    }
                }
                const folder = (note["tag-folder"] || "").trim();
                if (folder) {
                    folderCounts.set(folder, (folderCounts.get(folder) || 0) + 1);
                }
            }
        }
    };

    scanStore(activeWebsites);
    scanStore(archivedWebsites);

    const tags = Array.from(tagCounts.entries())
        .map(([name, count]) => ({name, count}))
        .sort((a, b) => a.name.localeCompare(b.name));
    const folders = Array.from(folderCounts.entries())
        .map(([name, count]) => ({name, count}))
        .sort((a, b) => a.name.localeCompare(b.name));

    return {tags, folders};
}

function renameLabelAcrossStores(activeWebsites, archivedWebsites, registry, kind, oldName, newName) {
    const active = cloneNoteData(activeWebsites || {});
    const archived = cloneNoteData(archivedWebsites || {});
    migrateWebsites(active);
    migrateWebsites(archived);
    const normReg = normalizeLabelsRegistry(registry);

    const oldTrim = (oldName || "").trim();
    const newTrim = (newName || "").trim();
    if (!oldTrim || !newTrim) return {active, archived, registry: normReg, updatedNotes: 0};

    let updatedNotes = 0;

    if (kind === "tag") {
        const oldLower = oldTrim.toLowerCase();
        const newLower = newTrim.toLowerCase();
        if (oldLower === newLower) return {active, archived, registry: normReg, updatedNotes: 0};

        const renameInStore = (store) => {
            for (const url in store) {
                const entry = store[url];
                if (!entry || !Array.isArray(entry["all-notes"])) continue;
                for (const note of entry["all-notes"]) {
                    if (!Array.isArray(note["tags-text"])) continue;
                    let changed = false;
                    const nextTags = [];
                    const seen = new Set();
                    for (const t of note["tags-text"]) {
                        const lower = (t || "").trim().toLowerCase();
                        if (!lower) continue;
                        const mapped = lower === oldLower ? newLower : lower;
                        if (lower === oldLower) changed = true;
                        if (!seen.has(mapped)) {
                            seen.add(mapped);
                            nextTags.push(mapped);
                        }
                    }
                    if (changed) {
                        note["tags-text"] = nextTags;
                        note["last-update"] = getChangeDate(entry);
                        updatedNotes++;
                    }
                }
            }
        };

        renameInStore(active);
        renameInStore(archived);
        removeLabelFromRegistry(normReg, "tag", oldLower);
        addLabelToRegistry(normReg, "tag", newLower);
    } else if (kind === "folder") {
        if (oldTrim === newTrim) return {active, archived, registry: normReg, updatedNotes: 0};

        const renameInStore = (store) => {
            for (const url in store) {
                const entry = store[url];
                if (!entry || !Array.isArray(entry["all-notes"])) continue;
                for (const note of entry["all-notes"]) {
                    if ((note["tag-folder"] || "").trim() === oldTrim) {
                        note["tag-folder"] = newTrim;
                        note["last-update"] = getChangeDate(entry);
                        updatedNotes++;
                    }
                }
            }
        };

        renameInStore(active);
        renameInStore(archived);
        removeLabelFromRegistry(normReg, "folder", oldTrim);
        addLabelToRegistry(normReg, "folder", newTrim);
    }

    return {active, archived, registry: normReg, updatedNotes};
}

function deleteLabelAcrossStores(activeWebsites, archivedWebsites, registry, kind, name) {
    const active = cloneNoteData(activeWebsites || {});
    const archived = cloneNoteData(archivedWebsites || {});
    migrateWebsites(active);
    migrateWebsites(archived);
    const normReg = normalizeLabelsRegistry(registry);

    const trimName = (name || "").trim();
    if (!trimName) return {active, archived, registry: normReg, updatedNotes: 0};

    let updatedNotes = 0;

    if (kind === "tag") {
        const lowerTarget = trimName.toLowerCase();
        const removeInStore = (store) => {
            for (const url in store) {
                const entry = store[url];
                if (!entry || !Array.isArray(entry["all-notes"])) continue;
                for (const note of entry["all-notes"]) {
                    if (!Array.isArray(note["tags-text"])) continue;
                    const before = note["tags-text"].length;
                    note["tags-text"] = note["tags-text"].filter((t) => (t || "").trim().toLowerCase() !== lowerTarget);
                    if (note["tags-text"].length !== before) {
                        note["last-update"] = getChangeDate(entry);
                        updatedNotes++;
                    }
                }
            }
        };

        removeInStore(active);
        removeInStore(archived);
        removeLabelFromRegistry(normReg, "tag", lowerTarget);
    } else if (kind === "folder") {
        const removeInStore = (store) => {
            for (const url in store) {
                const entry = store[url];
                if (!entry || !Array.isArray(entry["all-notes"])) continue;
                for (const note of entry["all-notes"]) {
                    if ((note["tag-folder"] || "").trim() === trimName) {
                        note["tag-folder"] = "";
                        note["last-update"] = getChangeDate(entry);
                        updatedNotes++;
                    }
                }
            }
        };

        removeInStore(active);
        removeInStore(archived);
        removeLabelFromRegistry(normReg, "folder", trimName);
    }

    return {active, archived, registry: normReg, updatedNotes};
}

const DEFAULT_OPEN_NOTES_PRIORITY = ["page", "subdomain", "domain", "global"];

function normalizeOpenNotesPriority(settings) {
    const valid = DEFAULT_OPEN_NOTES_PRIORITY;
    if (settings && Array.isArray(settings["open-notes-priority"])) {
        const result = [];
        settings["open-notes-priority"].forEach((item) => {
            if (valid.includes(item) && !result.includes(item)) {
                result.push(item);
            }
        });
        if (!result.includes("subdomain")) {
            const pageIdx = result.indexOf("page");
            const domainIdx = result.indexOf("domain");
            if (pageIdx !== -1) {
                result.splice(pageIdx + 1, 0, "subdomain");
            } else if (domainIdx !== -1) {
                result.splice(domainIdx + 1, 0, "subdomain");
            } else {
                result.push("subdomain");
            }
        }
        valid.forEach((item) => {
            if (!result.includes(item)) result.push(item);
        });
        return result;
    }

    const legacyDefault = settings && settings["open-default"];
    if (legacyDefault === "domain") return ["domain", "page", "subdomain", "global"];
    if (legacyDefault === "global") return ["global", "page", "subdomain", "domain"];
    if (legacyDefault === "subdomain") return ["subdomain", "page", "domain", "global"];
    return ["page", "subdomain", "domain", "global"];
}

function resolvePopupTabIndex(params) {
    const {
        opened_by = -1,
        settings = {},
        isUrlSupportedForTab = true,
        canUseSubdomain = undefined,
        check_for_global = false,
        check_for_domain = false,
        check_for_page = false,
        check_for_subdomains = false,
    } = params || {};

    if (opened_by === 0 || opened_by === 1 || opened_by === 2) {
        return opened_by;
    }

    const priority = normalizeOpenNotesPriority(settings);
    const openFirstAvailable = !(settings && (settings["open-first-available-note"] === false || settings["open-first-available-note"] === "no"));
    const subdomainSupported = canUseSubdomain !== undefined ? !!canUseSubdomain : !!check_for_subdomains;

    const isTypeSelectable = (type) => {
        if (type === "global") return true;
        if (type === "domain") return true;
        if (type === "page") return !!isUrlSupportedForTab;
        if (type === "subdomain") return subdomainSupported;
        return false;
    };

    const typeToTabIndex = (type) => {
        if (type === "global") return 0;
        if (type === "domain") return 1;
        if (type === "page") return isUrlSupportedForTab ? 2 : 1;
        if (type === "subdomain") return 3;
        return isUrlSupportedForTab ? 2 : 1;
    };

    const getFirstSelectableFallback = () => {
        for (let i = 0; i < priority.length; i++) {
            if (isTypeSelectable(priority[i])) {
                return typeToTabIndex(priority[i]);
            }
        }
        return isUrlSupportedForTab ? 2 : 1;
    };

    if (!openFirstAvailable) {
        return getFirstSelectableFallback();
    }

    const availability = {
        global: !!check_for_global,
        domain: !!check_for_domain,
        page: !!(isUrlSupportedForTab && check_for_page),
        subdomain: !!(subdomainSupported && check_for_subdomains),
    };

    for (let i = 0; i < priority.length; i++) {
        const type = priority[i];
        if (availability[type]) {
            return typeToTabIndex(type);
        }
    }

    return getFirstSelectableFallback();
}
