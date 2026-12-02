const icons = ["../img/icon.svg", "../img/icon-bordered.svg"];
var settings_json = {};
var websites_json = {};
var notefox_json = {};

var icons_json = {};
var theme_colours_json = {};

const webBrowserUsed = "firefox";//TODO:change manually

var tab_id = 0;
var tab_url = "";
var tab_title = "";
var current_urls = []; //0: global, 1: domain, 2: page

const POPUP_REFRESH_URL_CHANGED_DEBOUNCE_MS = 350;
let previous_checked_tab_url = null;
let popup_refresh_timeout = null;

let all_urls = {} //"url":"value" //value as {0:global, 1:domain, 2:page, 3:subdomain}

var type_to_use = -1;

var coords = {x: "20px", y: "20px"};
var sizes = {w: "300px", h: "300px"};
var opacity = {value: 0.8};
var minimized_pos = {top: "15%", side: "left"};

function getDefaultStickySizeFromSettings(settings) {
    let preset = settings && settings["default-sticky-size"] ? settings["default-sticky-size"] : "medium";
    switch (preset) {
        case "small":
            return {w: "240px", h: "240px"};
        case "large":
            return {w: "360px", h: "360px"};
        case "very-large":
            return {w: "420px", h: "420px"};
        case "medium":
        default:
            return {w: "300px", h: "300px"};
    }
}

function getDefaultStickyOpacityFromSettings(settings) {
    let transparency = Number.parseInt(settings && settings["default-sticky-transparency"] !== undefined ? settings["default-sticky-transparency"] : 20, 10);
    if (Number.isNaN(transparency)) transparency = 20;
    transparency = Math.max(0, Math.min(90, transparency));
    return {value: Number((1 - (transparency / 100)).toFixed(2))};
}

let opening_sticky = false;

function getDefaultStickyPinned() {
    return settings_json["default-sticky-pinned"] === true;
}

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

/**
 * Entry-level roll-up last-update (newest of its notes), used by sync merge.
 */
function getEntryLastUpdate(entry) {
    if (!entry || !Array.isArray(entry["all-notes"])) return null;
    let newest = null;
    for (let note of entry["all-notes"]) {
        let t = syncDateToTime(note["last-update"]);
        if (newest === null || t > newest) newest = t;
    }
    return newest;
}

function getNoteAt(url, noteIndex) {
    let entry = websites_json[url];
    if (!entry || !Array.isArray(entry["all-notes"])) return undefined;
    return entry["all-notes"][noteIndex];
}

function getStickyParamsForNote(url, noteIndex) {
    let defaultPinned = getDefaultStickyPinned();
    let note = getNoteAt(url, noteIndex);
    if (!note) return {sticky: false, minimized: false, pinned: defaultPinned, coords: null, sizes: getDefaultStickySizeFromSettings(settings_json), opacity: getDefaultStickyOpacityFromSettings(settings_json), "minimized-pos": {top: (15 + noteIndex * 5) + "%", side: "left"}};
    return {
        sticky: note["sticky"] === true,
        minimized: note["minimized"] === true,
        pinned: note["pinned"] !== undefined ? note["pinned"] === true : defaultPinned,
        coords: note["coords"] || null,
        sizes: note["sizes"] || getDefaultStickySizeFromSettings(settings_json),
        opacity: note["opacity"] || getDefaultStickyOpacityFromSettings(settings_json),
        "minimized-pos": note["minimized-pos"] || {top: (15 + noteIndex * 5) + "%", side: "left"}
    };
}

function setStickyParamForNote(url, noteIndex, paramName, paramValue) {
    let note = getNoteAt(url, noteIndex);
    if (note) note[paramName] = paramValue;
}

function clearStickyParamsForNote(url, noteIndex) {
    let note = getNoteAt(url, noteIndex);
    if (!note) return;
    let paramsToDelete = ["coords", "sizes", "opacity", "pinned", "minimized-pos"];
    for (let p of paramsToDelete) delete note[p];
}

function getNoteText(url, noteIndex) {
    let note = getNoteAt(url, noteIndex);
    return note ? (note["notes"] || "") : "";
}

function setNoteText(url, noteIndex, text) {
    let note = getNoteAt(url, noteIndex);
    if (note) {
        note["notes"] = text;
        note["last-update"] = getDate();
    }
}

function hasAnyStickyOpen(url) {
    let entry = websites_json[url];
    if (!entry || !Array.isArray(entry["all-notes"])) return false;
    return entry["all-notes"].some(n => n["sticky"] === true);
}

// --- Cross-type sticky support ------------------------------------------------
// Sticky notes of ALL url types (global, domain, page, subdomains) can be open on
// the same page at once. Each open sticky is identified by a composite, CSS-safe
// token "t{typeKey}-{idx}" so DOM ids never collide between types. The content
// script treats this token opaquely (it only concatenates and echoes it back).
let stickyRefByToken = {};

function makeStickyToken(typeKey, idx) {
    return "t" + typeKey + "-" + idx;
}

// Returns [{typeKey, url}] for every url type that has a stored entry for this tab.
function getStickyUrlRefs() {
    let refs = [];
    let g = getGlobalUrl();
    if (websites_json[g] !== undefined) refs.push({typeKey: "0", url: g});
    let dRaw = getDomainUrl(tab_url);
    let d = getUrlWithSupportedProtocol(dRaw, websites_json);
    if (d !== undefined && websites_json[d] !== undefined) refs.push({typeKey: "1", url: d});
    let pRaw = getPageUrl(tab_url);
    let p = getUrlWithSupportedProtocol(pRaw, websites_json);
    if (p !== undefined && websites_json[p] !== undefined) refs.push({typeKey: "2", url: p});
    let subs = getAllOtherPossibleUrls(tab_url);
    subs.forEach((s, k) => {
        let su = getUrlWithSupportedProtocol(dRaw + s, websites_json);
        if (su !== undefined && websites_json[su] !== undefined) refs.push({typeKey: "s" + k, url: su});
    });
    return refs;
}

// Aggregate the open sticky notes across ALL url types and (re)build the token map.
function getAllStickyNotesAllTypes() {
    stickyRefByToken = {};
    let result = [];
    for (let ref of getStickyUrlRefs()) {
        let entry = websites_json[ref.url];
        if (!entry || !Array.isArray(entry["all-notes"])) continue;
        entry["all-notes"].forEach((note, i) => {
            let pi = getStickyParamsForNote(ref.url, i);
            if (pi.sticky) {
                let token = makeStickyToken(ref.typeKey, i);
                stickyRefByToken[token] = {url: ref.url, idx: i, typeKey: ref.typeKey};
                result.push({
                    noteIndex: token,
                    description: note["notes"] || "",
                    tag_colour: note["tag-colour"] || "none",
                    sticky: true,
                    minimized: pi.minimized,
                    pinned: pi.pinned,
                    coords: pi.coords,
                    sizes: pi.sizes,
                    opacity: pi.opacity,
                    "minimized-pos": pi["minimized-pos"]
                });
            }
        });
    }
    return result;
}

// Is any sticky note open for this tab, across all url types?
function anyStickyOpenAllTypes() {
    return getStickyUrlRefs().some(ref => hasAnyStickyOpen(ref.url));
}

// MV3: the service worker can be killed and restarted between messages, so the
// module globals (websites_json, tab_url, current_urls) may be empty when a
// content-script "ask" arrives. Reload them from storage / the sender tab first.
function ensureStickyBackgroundState(sender) {
    return new Promise((resolve) => {
        if ((tab_url === undefined || tab_url === "") && sender && sender.tab && sender.tab.url) {
            tab_id = sender.tab.id;
            tab_url = sender.tab.url;
            tab_title = sender.tab.title || "";
            current_urls = [getGlobalUrl(), getDomainUrl(tab_url), getPageUrl(tab_url)];
        }
        let store = (typeof sync_local !== "undefined" && sync_local !== null) ? sync_local : chrome.storage.local;
        store.get("websites").then((r) => {
            if (r && r["websites"] !== undefined) {
                websites_json = r["websites"];
                migrateWebsites(websites_json);
            }
            resolve();
        }).catch(() => resolve());
    });
}

// Map a composite token back to {url, idx}. Falls back to parsing the token and,
// as a last resort, to the legacy single-type behaviour (numeric index).
function resolveStickyRef(token) {
    if (token !== undefined && stickyRefByToken[token] !== undefined) return stickyRefByToken[token];
    if (typeof token === "string" && token.charAt(0) === "t" && token.indexOf("-") > 0) {
        let body = token.substring(1);
        let dash = body.lastIndexOf("-");
        let typeKey = body.substring(0, dash);
        let idx = parseInt(body.substring(dash + 1), 10);
        let url;
        if (typeKey === "0") url = getGlobalUrl();
        else if (typeKey === "1") url = getUrlWithSupportedProtocol(getDomainUrl(tab_url), websites_json);
        else if (typeKey === "2") url = getUrlWithSupportedProtocol(getPageUrl(tab_url), websites_json);
        else if (typeKey.charAt(0) === "s") {
            let k = parseInt(typeKey.substring(1), 10);
            let subs = getAllOtherPossibleUrls(tab_url);
            if (!isNaN(k) && subs[k] !== undefined) url = getUrlWithSupportedProtocol(getDomainUrl(tab_url) + subs[k], websites_json);
        }
        if (url !== undefined) return {url: url, idx: isNaN(idx) ? 0 : idx, typeKey: typeKey};
    }
    let n = typeof token === "number" ? token : parseInt(token, 10);
    return {url: getTheCorrectUrl(), idx: isNaN(n) ? 0 : n, typeKey: "?"};
}

// Token for a note of a given popup tab (0 global, 1 domain, 2 page, 3 subdomain).
function stickyTokenForTab(tabType, idx) {
    let typeKey = (tabType === 3) ? "s0" : ("" + tabType);
    return makeStickyToken(typeKey, idx);
}

const page_domain_global = {"page": "Page", "domain": "Domain", "global": "Global", "subdomain": "•••"};
const linkFirstLaunch = "https://notefox.eu/help/first-run"
const linkAcceptPrivacy = "/privacy/index.html";

let sync_local = chrome.storage.local;
try {
    checkSyncLocal();
    loadDataFromSync();
} catch (e) {
    console.error(`E-B0: ${e}`);
    onError("background.js::onStartup", e.message, tab_url);
}

let _domainUrl = undefined
let _pageUrl = undefined
let _globalUrl = undefined
let _allPossibleUrls = undefined
const MAX_COMBINATIONS = 20;
const MAX_PARAMETERS = 5;

/*chrome.runtime.onInstalled.addListener(async ({reason, temporary}) => {
    //if (temporary) return; // skip during development

    console.log(reason);

    switch (reason) {
        case "install": {
            // or: await chrome.windows.create({ url, type: "popup", height: 600, width: 600, });
        }
            break;
        // see below
    }
});*/

/**
 * Use this function to capture errors and save on the local storage (to be used as logs)
 * @param context {string} - context of the error (where it happened) || use format "file::function[::line]"
 * @param text {string} - text to be saved as error || it's automatically saved also the date and time
 * @param url {string} - url of the page where the error happened (if applicable)
 */
// Max number of error logs kept locally (avoids unbounded growth when the user
// never enables automatic sending, which clears the queue).
const MAX_ERROR_LOGS = 200;

// Only record a url when it is a real web page; internal/extension/store pages are
// dropped from the "url" field for privacy, but the error itself is still logged.
function sanitizeErrorUrl(url) {
    if (typeof url === "string" && (url.startsWith("http://") || url.startsWith("https://")) && !url.startsWith("https://addons.mozilla.org")) {
        return url;
    }
    return "";
}

function onError(context, text, url = undefined) {
    try {
        let safeUrl = sanitizeErrorUrl(url);
        chrome.storage.sync.get("anonymous-userid").then(resultSync => {
            let anonymous_userid = resultSync["anonymous-userid"];
            if (anonymous_userid === undefined) {
                anonymous_userid = generateSecureUUID();
                chrome.storage.sync.set({"anonymous-userid": anonymous_userid});
            }
            const error = {
                "datetime": getDate(),
                "context": context,
                "error": text,
                url: safeUrl,
                "notefox-version": chrome.runtime.getManifest().version,
                "anonymous-userid": anonymous_userid
            };
            chrome.storage.local.get("error-logs").then(result => {
                let error_logs = Array.isArray(result["error-logs"]) ? result["error-logs"] : [];
                error_logs.push(error);
                if (error_logs.length > MAX_ERROR_LOGS) error_logs = error_logs.slice(error_logs.length - MAX_ERROR_LOGS);
                chrome.storage.local.set({"error-logs": error_logs});
            });
        });
    } catch (e) {
        // never let error logging throw
    }
}

function checkSyncLocal() {
    sync_local = chrome.storage.local;
    // One-time, idempotent migration of the stored notes to the all-notes[] model,
    // persisted before anything else reads the websites data.
    migrateLocalWebsites().then(() => {
        checkSyncLocalBody();
    }).catch((e) => {
        console.error(`E-migrate: ${e}`);
        checkSyncLocalBody();
    });
}

function migrateLocalWebsites() {
    return chrome.storage.local.get("websites").then(result => {
        let websites = result["websites"];
        if (websites === undefined || websites === null) return;
        migrateWebsites(websites);
        websites_json = websites;
        return chrome.storage.local.set({"websites": websites});
    });
}

function checkSyncLocalBody() {
    chrome.storage.sync.get("privacy").then(result => {
        if (result.privacy !== undefined) {
            checkInstallationDate();
        } else {
            //Check if the user has accepted the privacy policy (and saved it in the local storage)
            chrome.storage.local.get("privacy").then(result => {
                if (result.privacy !== undefined) {
                    chrome.storage.sync.set({"privacy": result.privacy});
                    //delete the local storage
                    chrome.storage.local.remove("privacy").then(() => {
                    });
                    checkInstallationDate();
                } else {
                    //not accepted privacy policy -> open 'privacy' page
                    chrome.tabs.create({url: linkAcceptPrivacy});
                }
            });
        }
    });

    checkVersion();

    checkSyncData();
    checkErrorLogs();
    checkTelemetryLogs();
}

/**Check if it's the first time the user use the current version of Notefox
 * Useful for the "update" page*/
function checkVersion() {
    const currentVersion = chrome.runtime.getManifest().version;
    chrome.storage.sync.get(`versions`).then(result => {
        if (result === undefined || result[currentVersion] === undefined) {
            let resultToSet = {};
            if (result !== undefined) {
                resultToSet = result;
            }

            resultToSet[currentVersion] = {"date": getDate()};

            //first time using this version
            chrome.storage.sync.set({"versions": resultToSet}).then(() => {
                //open 'update' page
                //chrome.tabs.create({url: "https://notefox.eu/help/update?version=" + currentVersion});

                //reset error logs
                chrome.storage.local.set({"error-logs": []});
            });
        } else {
            //console.log(`Already checked this version (${currentVersion})`);
        }
    });
}

function checkInstallationDate() {
    chrome.storage.sync.get("installation").then(result => {
        if (result.installation === undefined) {
            chrome.storage.sync.set({
                "installation": {
                    "date": getDate(), "version": chrome.runtime.getManifest().version
                }
            })

            //open 'first launch' page
            chrome.tabs.create({url: linkFirstLaunch});
        } else {
            let date = new Date(getDate());
            let now = new Date();
            let diff = now - date;
            let days = Math.floor(diff / (1000 * 60 * 60 * 24));
            //console.log("Installation date: " + result.installation.date);
            //console.log("Installation version: " + result.installation.version);
        }
    });
}

function checkSyncData(just_once = false) {
    //console.log("Check sync data")
    chrome.storage.sync.get(["notefox-account"]).then(resultSync => {
        //console.log("Sync data: " + JSON.stringify(resultSync));
        if (resultSync["notefox-account"] !== undefined) {
            //the revision state machine decides everything (js/sync-service.js)
            syncPull().catch((e) => {
                console.error(`E-B3: ${e}`);
                onError("background.js::checkSyncData", e.message, tab_url);
            }).then(() => processAttachments());

            syncData(1 * 60 * 1000, just_once); //1 minute if the user is logged in
        } else {
            processAttachments(); //only the cleanup of this device: there is no server to talk to
            syncData(5 * 60 * 1000, just_once); //5 minutes if the user is not logged in
        }
    });
}

/**
 * Sync data with the server
 * @param force_time time in milliseconds (default 1 minute)
 * @param just_once if true, it will sync data just once (default false)
 */
function syncData(force_time = 1 * 60 * 1000, just_once = false) {
    //console.log(`Sync data each ${force_time} ms`);

    sync_local.set({"last-sync": getDate()});

    if (!just_once) {
        setTimeout(function () {
            checkSyncData();
        }, force_time);
    }
}

/**
 * The access to the Notefox servers is an optional permission (requested when the Notefox account,
 * the telemetry or the automatic sending of the error logs are enabled)
 * @returns {Promise<boolean>}
 */
function hasNotefoxServerPermission() {
    return chrome.permissions.contains({origins: ["https://*.notefox.eu/*"]}).catch(() => false);
}

/**
 * Check if there are error logs in the local storage each 10 minutes
 */
function checkErrorLogs() {
    //console.log("Check error logs");
    sync_local.get(["settings", "error-logs"]).then(async result => {
        settings_json = {};
        if (result["settings"] !== undefined) settings_json = result["settings"];
        if (settings_json["sending-error-logs-automatically"] === undefined) settings_json["sending-error-logs-automatically"] = false;

        //the error logs stay saved locally anyway (they can be exported from Settings)
        if (settings_json["sending-error-logs-automatically"] && await hasNotefoxServerPermission()) {
            if (result["error-logs"] !== undefined && result["error-logs"].length > 0) {
                //console.error("Error logs: ", result["error-logs"]);
                const answer = await api_request({
                    "api": true, "type": "send-error-logs", "data": {"error-logs": result["error-logs"]}
                });

                if (answer !== undefined && answer !== null && answer.code === 200) {
                    //sent: the queue can be emptied
                    sync_local.set({"error-logs": []});
                } else if (answer !== undefined && answer !== null && !isRateLimited(answer.code) && !isNetworkFailure(answer.code)) {
                    //rate limited or unreachable: the logs stay queued for the next round
                    console.error("[background.js::checkErrorLogs] Error: ", answer);
                }
            }
        }
    })

    const time = 10 * 60 * 1000; //10 minutes

    setTimeout(function () {
        checkErrorLogs();
    }, time); //10 minutes
}

/**
 * Check if there are telemetry logs in the local storage each 10 minutes
 */
function checkTelemetryLogs() {
    //console.log("Check error logs");
    sync_local.get(["settings", "telemetry"]).then(async result => {
        settings_json = {};
        if (result["settings"] !== undefined) settings_json = result["settings"];
        if (settings_json["send-telemetry"] === undefined) settings_json["send-telemetry"] = true

        if (settings_json["send-telemetry"] && !(await hasNotefoxServerPermission())) {
            //without the access to the Notefox servers the telemetry can't be sent: don't keep it
            if (result["telemetry"] !== undefined && result["telemetry"].length > 0) sync_local.set({"telemetry": []});
        } else if (settings_json["send-telemetry"]) {
            if (result["telemetry"] !== undefined && result["telemetry"].length > 0) {
                //console.error("Telemetry: ", result["telemetry"]);
                const answer = await api_request({
                    "api": true, "type": "send-telemetry", "data": {"telemetry": result["telemetry"]}
                });

                if (answer !== undefined && answer !== null && answer.code === 200) {
                    //sent: the queue can be emptied
                    sync_local.set({"telemetry": []});
                } else if (answer !== undefined && answer !== null && !isRateLimited(answer.code) && !isNetworkFailure(answer.code)) {
                    //rate limited or unreachable: the logs stay queued for the next round
                    console.error("[background.js::checkTelemetryLogs] Error: ", answer);
                }
            }
        }
    })

    const time = 10 * 60 * 1000; //10 minutes

    setTimeout(function () {
        checkTelemetryLogs();
    }, time); //10 minutes
}

/**
 * Send the snapshot of this device to the server.
 * The snapshot is built and the revision is handled by js/sync-service.js: the
 * server decides with its own revision, never by comparing the dates, so a
 * device whose clock is wrong is no longer able to win (or to lose) forever.
 */
function sendLocalDataToServer() {
    //console.log("Sending...")
    syncPush().catch((e) => {
        console.error(`E-B1: ${e}`);
        onError("background.js::sendLocalDataToServer", e.message, tab_url);
    });
}

function syncUpdateFromServer() {
    //console.log("Receiving...")
    chrome.runtime.sendMessage({"sync_update": true}).then(response => {
        //console.log("Sync update from server: " + response);
    }).catch((e) => {
        setTimeout(function () {
            syncUpdateFromServer();
        }, 5 * 60 * 1000); //5 minutes if any issues
        console.error(`E-B2: ${e}`);
        onError("background.js::syncUpdateFromServer", JSON.stringify(e), tab_url);
    });

    loaded();
}

function correctDatetime(datetime) {
    let date = new Date(datetime);
    let year = date.getFullYear();
    let month = date.getMonth() + 1;
    let day = date.getDate();
    let hours = date.getHours();
    let minutes = date.getMinutes();
    let seconds = date.getSeconds();

    return `${year}-${month}-${day} ${hours}:${minutes}:${seconds}`;
}

function svgToDataUrl(svgString) {
    const encoded = encodeURIComponent(svgString)
        .replace(/'/g, '%27')
        .replace(/"/g, '%22');
    return `data:image/svg+xml,${encoded}`;
}

// Rasterize an SVG string to ImageData at the given size, inside the service worker.
async function svgToImageData(svgString, size) {
    // give the SVG an explicit pixel size so createImageBitmap rasterizes correctly
    let sized = svgString.replace(/width="100%"/, 'width="' + size + '"').replace(/height="100%"/, 'height="' + size + '"');
    const res = await fetch(svgToDataUrl(sized));
    const blob = await res.blob();
    const bitmap = await createImageBitmap(blob);
    const canvas = new OffscreenCanvas(size, size);
    const ctx = canvas.getContext("2d");
    ctx.clearRect(0, 0, size, size);
    ctx.drawImage(bitmap, 0, 0, size, size);
    return ctx.getImageData(0, 0, size, size);
}

// Tint the brand PNG silhouette to a colour (works in the service worker since
// createImageBitmap decodes PNG fine, unlike SVG). Used when SVG rasterization is
// unavailable, so the toolbar icon still reflects the state colour (green/orange/tag).
async function tintedImageData(tintColor, size) {
    const res = await fetch(chrome.runtime.getURL("img/icons/icon-48.png"));
    const blob = await res.blob();
    const bmp = await createImageBitmap(blob);
    const canvas = new OffscreenCanvas(size, size);
    const ctx = canvas.getContext("2d");
    ctx.clearRect(0, 0, size, size);
    ctx.drawImage(bmp, 0, 0, size, size);
    ctx.globalCompositeOperation = "source-in";
    ctx.fillStyle = tintColor || "#FF6200";
    ctx.fillRect(0, 0, size, size);
    return ctx.getImageData(0, 0, size, size);
}

// Use the multi-tone brand PNG as-is (best look for the default/no-notes state).
function setPlainBrandIcon(tabId) {
    chrome.action.setIcon({
        path: {"16": "img/icons/icon-16.png", "48": "img/icons/icon-48.png", "128": "img/icons/icon-128.png"},
        tabId: tabId
    }).catch(() => {});
}

function setTintedActionIcon(tintColor, tabId) {
    Promise.all([16, 32, 48].map(s => tintedImageData(tintColor, s).then(d => [s, d])))
        .then(pairs => {
            let imageData = {};
            for (let [s, d] of pairs) imageData[s] = d;
            return chrome.action.setIcon({imageData: imageData, tabId: tabId});
        })
        .catch(() => {
            chrome.action.setIcon({
                path: {"16": "img/icons/icon-16.png", "48": "img/icons/icon-48.png", "128": "img/icons/icon-128.png"},
                tabId: tabId
            }).catch(() => {});
        });
}

// Set the toolbar action icon from the dynamic SVG; if SVG rasterization is not
// available in this service worker, fall back to the brand PNG tinted with the
// state colour so the icon still turns green/orange (or the tag colour).
function setActionIconFromSvg(svgString, tabId, tintColor) {
    Promise.all([16, 32, 48].map(s => svgToImageData(svgString, s).then(d => [s, d])))
        .then(pairs => {
            let imageData = {};
            for (let [s, d] of pairs) imageData[s] = d;
            return chrome.action.setIcon({imageData: imageData, tabId: tabId});
        })
        .catch(() => setTintedActionIcon(tintColor, tabId));
}

/**
 * Update the browser action icon with customised colour
 * @param color {string} - Hex colour code (e.g. "#ff0000" for red)
 * @param tabId {number} - The ID of the tab where the icon should be updated
 * @param enabled {boolean} - Whether the icon should be enabled or not (default: false)
 */
function updateIcon(color, tabId, enabled = true) {
    const colorPencil = color;
    let colorBackground = color;
    // reduce colorBackground intensity by 20% (e.g. if colorPencil is #000000, colorBackground should be #222222)
    if (colorBackground.startsWith("#")) {
        const r = Math.max(0, parseInt(colorBackground.slice(1, 3), 16) - 51).toString(16).padStart(2, '0');
        const g = Math.max(0, parseInt(colorBackground.slice(3, 5), 16) - 51).toString(16).padStart(2, '0');
        const b = Math.max(0, parseInt(colorBackground.slice(5, 7), 16) - 51).toString(16).padStart(2, '0');
        colorBackground = `#${r}${g}${b}`;
    }

    let colorBorder = "#ffffffb3"; // default border color, b3 is for 70% opacity
    //check readability of the color on the colorBackground (change from #fff to #000 if the color is too light)
    if (getContrastRatio(colorBorder, colorBackground) < 2.5) {
        colorBorder = "#000000B3"; // Switch to black if contrast is too low (B3 is for 70% opacity)
    }

    if (colorPencil === "#FF6200") {
        colorBackground = "#FFB788";
        colorBorder = "#ffffffb3"; //b3 is for 70% opacity
    } else if (colorPencil === "#00361C") {
        colorBackground = "#00A81C";
        colorBorder = "#ffffffb3"; //b3 is for 70% opacity
    }

    const colorText = enabled ? colorBorder : colorBackground;

    const svgString = getIconSvg(enabled, colorBorder, colorBackground, colorPencil, colorText);

    // Chrome's action.setIcon cannot decode an SVG data URL; rasterize to ImageData
    // in the service worker (OffscreenCanvas). For the default state (no notes) the
    // multi-tone brand PNG already is the right (orange) icon, so use it as-is for the
    // best look; for the other states tint the brand silhouette with the state colour.
    if (colorPencil === "#FF6200") {
        setPlainBrandIcon(tabId);
    } else {
        let tintColor = (colorPencil === "#00361C") ? "#00A81C" : colorPencil; // brighter green for the "has notes" state
        setActionIconFromSvg(svgString, tabId, tintColor);
    }

    // sidebarAction is Firefox-only; it does not exist on Chrome
    if (typeof chrome.sidebarAction !== "undefined" && chrome.sidebarAction !== null) {
        chrome.sidebarAction.setIcon({
            path: svgToDataUrl(svgString), tabId: tabId
        });
    }

    //update badge if settings_json["show-icon-badge"] is true
    if (enabled && settings_json["show-icon-badge"] !== undefined && settings_json["show-icon-badge"] === true) {
        const numberOfNotes = getNumberOfNotes();
        if (numberOfNotes > 0) {
            // .catch: the tab may be gone (e.g. while closing the browser) -> "No tab with id"
            chrome.action.setBadgeText({text: numberOfNotes.toString(), tabId: tabId}).catch(() => {});
            chrome.action.setBadgeBackgroundColor({color: colorBackground, tabId: tabId}).catch(() => {});
            // setBadgeTextColor is Firefox-only on the action API
            if (typeof chrome.action.setBadgeTextColor === "function") {
                chrome.action.setBadgeTextColor({color: colorText, tabId: tabId}).catch(() => {});
            }
        }
    } else {
        chrome.action.setBadgeText({text: "", tabId: tabId}).catch(() => {});
    }
}

function getLuminance(hex) {
    const rgb = hex.match(/\w\w/g).map(x => parseInt(x, 16) / 255);
    const adjusted = rgb.map(c => c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4));
    return 0.2126 * adjusted[0] + 0.7152 * adjusted[1] + 0.0722 * adjusted[2];
}

function getContrastRatio(color1, color2) {
    const lum1 = getLuminance(color1);
    const lum2 = getLuminance(color2);
    return (Math.max(lum1, lum2) + 0.05) / (Math.min(lum1, lum2) + 0.05);
}

function changeIcon(index, colour = "#00361C") {
    const conditionSettings = settings_json["change-icon-color-based-on-tag-colour"] !== undefined && settings_json["change-icon-color-based-on-tag-colour"] === true;

    if (index >= 2 && conditionSettings) {
        this.updateIcon(colour, tab_id, index !== 0);
    } else {
        this.updateIcon(index === 0 ? "#FF6200" : "#00361C", tab_id, index !== 0);
    }
    //chrome.action.setIcon({path: icons[index], tabId: tab_id});
}

// var without initializer: loaded() already runs from the top of this file (line ~293), before
// this line; a "= false" here would reset the flag and register the listeners a second time
var tabListenersRegistered;

/**
 * The listeners of the tabs/windows and of the "updated" message, registered only once.
 * loaded() runs again after every synchronisation which brings data from the server
 * (syncUpdateFromServer): registering them there each time made them pile up, so every
 * tab change ran tabUpdated()/checkStatus() many times. On MV3 they must also be
 * registered synchronously (not inside a callback), so the events can wake the service worker.
 */
function registerTabListeners() {
    if (tabListenersRegistered) return;
    tabListenersRegistered = true;

    //catch changing of tab
    chrome.tabs.onActivated.addListener(function () {
        tabUpdated();
        type_to_use = -1;
    });

    // only react to meaningful tab changes (status reaching "complete", or a url
    // change), and never pass the tabId as the "update" argument
    chrome.tabs.onUpdated.addListener(function (tabId, changeInfo) {
        if (changeInfo && (changeInfo.status === "complete" || changeInfo.url !== undefined)) {
            tabUpdated();
        }
    });
    chrome.windows.onFocusChanged.addListener(function () {
        tabUpdated();
    });

    chrome.runtime.onMessage.addListener((message) => {
        if (message["updated"] !== undefined && message["updated"]) {
            checkStatus();
            checkStickyNotes();
        }
    });
}

function loaded() {
    notefox_json = {
        "version": chrome.runtime.getManifest().version,
        "author": chrome.runtime.getManifest().author,
        "manifest_version": chrome.runtime.getManifest().manifest_version,
        "os": "?",
        "browser": webBrowserUsed,
    };
    chrome.runtime.getPlatformInfo((platformInfo) => {
        notefox_json["os"] = platformInfo.os
    });

    registerTabListeners();

    chrome.tabs.query({active: true, currentWindow: true}, function (tabs) {
        // since only one tab should be active and in the current window at once
        // the return variable should only have one entry
        if (tabs !== undefined && tabs.length > 0) {
            let activeTab = tabs[0];
            tab_id = activeTab.id;
            tab_url = activeTab.url;
            tab_title = activeTab.title;

            checkStatus();
        }
    });

    initContextMenu();
}

function loadDataFromSync() {
    listenerShortcuts();
    listenerStickyNotes();
    listenerAllNotes();

    chrome.runtime.onMessage.addListener((message) => {
        if (message["sync-now"] !== undefined && message["sync-now"]) {
            //console.log("Syncing now");
            checkSyncData(true);
        }
        if (message["check-user"] !== undefined && message["check-user"]) {
            //console.log("Check user validity");
            checkUserPeriodically(0, true);
        }
        if (message["update-context-menu"] !== undefined) {
            updateContextMenu(message["update-context-menu"]);
        }
    });

    checkUserPeriodically();

    loaded();
}

/**
 * Check user (login-id and token validity) periodically
 * @param time time in milliseconds (default 5 minutes)
 * @param just_once if true, it won't check user periodically (default false)
 */
function checkUserPeriodically(time = 1 * 60 * 1000, just_once = false) {
    setTimeout(function () {
        chrome.storage.sync.get(["notefox-account"]).then(resultSync => {
            if (resultSync["notefox-account"] !== undefined) {
                //logged in
                check_user(resultSync["notefox-account"]["login-id"], resultSync["notefox-account"]["token"]);

                if (!just_once) checkUserPeriodically();
            } else {
                //not logged in
                if (!just_once) checkUserPeriodically();
            }
        });
    }, time);
}

function tabUpdated(update = false) {
    // Query the active tab FIRST and bail out early. tabs.onUpdated fires for every
    // tab (including the many, possibly still-loading, background tabs); without this
    // guard each of those events would trigger disk-heavy storage reads + checkStatus,
    // causing an event/process storm with many tabs open (issue #226 / #223).
    chrome.tabs.query({active: true, currentWindow: true}).then(tabs => {
        let currentTab = (tabs !== undefined && tabs.length > 0) ? tabs[0] : undefined;
        if (!currentTab) return;
        // only act once the active tab has finished loading (onUpdated fires repeatedly while loading)
        if (currentTab.status !== undefined && currentTab.status !== "complete") return;

        this._pageUrl = undefined;
        this._domainUrl = undefined;
        this._globalUrl = undefined;
        this._allPossibleUrls = undefined;

        sync_local = chrome.storage.local;
        chrome.storage.local.get("storage").then(result => {
            if (result.storage === "sync") sync_local = chrome.storage.sync; else if (result.storage === "local") sync_local = chrome.storage.local; else {
                chrome.storage.local.set({"storage": "local"});
                sync_local = chrome.storage.local;
            }

            tab_id = currentTab.id;
            tab_url = currentTab.url;
            tab_title = currentTab.title;

            checkStatus(update);
        });
    });
}

function schedulePopupInfoRefresh(reason = "url-changed") {
    if (popup_refresh_timeout !== null) clearTimeout(popup_refresh_timeout);
    popup_refresh_timeout = setTimeout(() => {
        popup_refresh_timeout = null;
        chrome.runtime.sendMessage({
            "popup-refresh-info": true,
            "reason": reason,
            "url": tab_url,
            "tab-id": tab_id
        }).catch(() => {
        });
    }, POPUP_REFRESH_URL_CHANGED_DEBOUNCE_MS);
}

function checkStatus(update = false) {
    const hasPreviousUrl = previous_checked_tab_url !== null && previous_checked_tab_url !== "";
    const hasUrlChanged = hasPreviousUrl && previous_checked_tab_url !== tab_url;
    previous_checked_tab_url = tab_url;
    if (hasUrlChanged) schedulePopupInfoRefresh();

    current_urls = [getGlobalUrl(), getDomainUrl(tab_url), getPageUrl(tab_url)];
    let useLegacyStickySizeFallback = true;
    let useLegacyStickyTransparencyFallback = true;
    sync_local.get("settings")
        .then(value => {
            settings_json = {};
            if (value["settings"] !== undefined) settings_json = value["settings"];
            const hasExplicitValidDefaultStickySize = ["small", "medium", "large", "very-large"].includes(settings_json["default-sticky-size"]);
            const hasExplicitDefaultStickyTransparency = settings_json["default-sticky-transparency"] !== undefined;
            useLegacyStickySizeFallback = !hasExplicitValidDefaultStickySize;
            useLegacyStickyTransparencyFallback = !hasExplicitDefaultStickyTransparency;
            if (settings_json["open-default"] === undefined) settings_json["open-default"] = "page";
            if (settings_json["consider-parameters"] === undefined) settings_json["consider-parameters"] = false;
            if (settings_json["consider-sections"] === undefined) settings_json["consider-sections"] = false;
            if (settings_json["check-green-icon-global"] === undefined) settings_json["check-green-icon-global"] = true;
            if (settings_json["check-green-icon-domain"] === undefined) settings_json["check-green-icon-domain"] = true;
            if (settings_json["check-green-icon-page"] === undefined) settings_json["check-green-icon-page"] = true;
            if (settings_json["check-green-icon-subdomain"] === undefined) settings_json["check-green-icon-subdomain"] = true;
            if (settings_json["check-with-all-supported-protocols"] === undefined) settings_json["check-with-all-supported-protocols"] = false;
            if (settings_json["show-icon-badge"] === undefined) settings_json["show-icon-badge"] = false;
            if (settings_json["default-sticky-size"] === undefined || !["small", "medium", "large", "very-large"].includes(settings_json["default-sticky-size"])) settings_json["default-sticky-size"] = "medium";
            if (settings_json["default-sticky-transparency"] === undefined) settings_json["default-sticky-transparency"] = 20;
            if (settings_json["show-sticky-watermark"] === undefined) settings_json["show-sticky-watermark"] = true;
            //console.log(JSON.stringify(settings_json));
            //console.log("checkStatus");
            //console.log(value);

            if (settings_json["sticky-secondary-color"] === undefined) settings_json["sticky-secondary-color"] = "#ff6200";
            if (settings_json["sticky-on-secondary-color"] === undefined) settings_json["sticky-on-secondary-color"] = "#ffffff";

            let close_sticky_icon_svg = btoa(getIconSvgEncoded("close", settings_json["sticky-on-secondary-color"]));
            let minimize_sticky_icon_svg = btoa(getIconSvgEncoded("minimize", settings_json["sticky-on-secondary-color"]));
            let restore_sticky_icon_svg = btoa(getIconSvgEncoded("restore", settings_json["sticky-on-secondary-color"]));
            icons_json = {
                "close": close_sticky_icon_svg,
                "minimize": minimize_sticky_icon_svg,
                "restore": restore_sticky_icon_svg
            };

            theme_colours_json = {
                "primary": getStickyNotesColoursByElement("yellow")[0],
                "on-primary": getStickyNotesColoursByElement("yellow")[1],
                "secondary": getStickyNotesColoursByElement("yellow")[2],
                "on-secondary": getStickyNotesColoursByElement("yellow")[3]
            };
            sync_local.get("settings").then(result => {
                let primary;
                let secondary;
                let on_primary;
                let on_secondary;
                let default_theme = false;

                if (result !== undefined && result["settings"] !== undefined && result["settings"]["sticky-theme"] !== undefined) {
                    let theme = result["settings"]["sticky-theme"];
                    if (theme === "auto") {
                        // chrome.theme is Firefox-only; on Chrome fall back to the default sticky theme
                        if (typeof chrome.theme === "undefined" || chrome.theme.getCurrent === undefined) default_theme = true; else chrome.theme.getCurrent().then(theme => {
                            if (theme !== undefined && theme["colors"] !== undefined && theme["colors"] !== null) {
                                //console.log(JSON.stringify(theme.colors));
                                primary = theme.colors.toolbar_text;
                                secondary = theme.colors.toolbar_field;
                                on_primary = theme.colors.toolbar;
                                on_secondary = theme.colors.toolbar_field_text;

                                theme_colours_json = {
                                    "primary": primary,
                                    "on-primary": on_primary,
                                    "secondary": secondary,
                                    "on-secondary": on_secondary
                                };

                                if (primary === undefined || secondary === undefined || on_primary === undefined || on_secondary === undefined) {
                                    default_theme = true;
                                }
                            } else {
                                default_theme = true;
                            }
                        });
                    } else {
                        let colours = getStickyNotesColoursByElement(theme);
                        theme_colours_json = {
                            "primary": colours[0],
                            "on-primary": colours[1],
                            "secondary": colours[2],
                            "on-secondary": colours[3]
                        };
                    }
                } else {
                    default_theme = true;
                }

                if (default_theme) {
                    //use the default one
                    let colours = getStickyNotesColoursByElement("yellow");
                    theme_colours_json = {
                        "primary": colours[0],
                        "on-primary": colours[1],
                        "secondary": colours[2],
                        "on-secondary": colours[3]
                    };
                }
            });
        })
        .then(() => {
            sync_local.get(["websites", "sticky-notes-coords", "sticky-notes-sizes", "sticky-notes-opacity", "sticky-notes-minimized-pos"])
                .then(value => {
                    if (value["websites"] !== undefined) {
                        websites_json = value["websites"];
                        migrateWebsites(websites_json);

                        //console.log(JSON.stringify(websites_json[getTheCorrectUrl()]));
                        //console.log(tab_title);
                        let tabNote0 = getNoteAt(tab_url, 0);
                        if (tabNote0 !== undefined && tabNote0["title"] === undefined) {
                            //if the title it's not specified yet, so it's set with the title of the tab
                            tabNote0["title"] = tab_title;
                            //console.log("QAZ-1")
                            sync_local.set({
                                "websites": websites_json, "last-update": getDate()
                            }).then(resultSet => {
                            });
                        }

                        let url = getTheCorrectUrl();
                        //console.log(">>>" + url);
                        //console.log(websites_json[url]);

                        checkIcon();

                        let note0 = getNoteAt(url, 0);
                        if (note0 !== undefined && note0["coords"] !== undefined && note0["coords"]["x"] !== undefined && note0["coords"]["y"] !== undefined) {
                            coords = {x: note0["coords"]["x"], y: note0["coords"]["y"]};
                        } else {
                            if (value["sticky-notes-coords"] !== undefined && value["sticky-notes-coords"]["x"] !== undefined && value["sticky-notes-coords"]["y"] !== undefined) {
                                coords = {
                                    x: value["sticky-notes-coords"]["x"], y: value["sticky-notes-coords"]["y"]
                                };
                            } else {
                                coords = {x: "20px", y: "20px"};
                            }
                        }
                        if (note0 !== undefined && note0["sizes"] !== undefined && note0["sizes"]["w"] !== undefined && note0["sizes"]["h"] !== undefined) {
                            sizes = {w: note0["sizes"]["w"], h: note0["sizes"]["h"]};
                        } else {
                            if (useLegacyStickySizeFallback && value["sticky-notes-sizes"] !== undefined && value["sticky-notes-sizes"]["w"] !== undefined && value["sticky-notes-sizes"]["h"] !== undefined) {
                                sizes = {w: value["sticky-notes-sizes"]["w"], h: value["sticky-notes-sizes"]["h"]};
                            } else {
                                sizes = getDefaultStickySizeFromSettings(settings_json);
                            }
                        }
                        if (note0 !== undefined && note0["opacity"] !== undefined && note0["opacity"]["value"] !== undefined) {
                            opacity = {value: note0["opacity"]["value"]};
                        } else {
                            if (useLegacyStickyTransparencyFallback && value["sticky-notes-opacity"] !== undefined && value["sticky-notes-opacity"]["value"] !== undefined) {
                                opacity = {value: value["sticky-notes-opacity"]["value"]};
                            } else {
                                opacity = getDefaultStickyOpacityFromSettings(settings_json);
                            }
                        }

                        if (note0 !== undefined && note0["minimized-pos"] !== undefined && note0["minimized-pos"]["top"] !== undefined) {
                            minimized_pos = {
                                top: note0["minimized-pos"]["top"],
                                side: note0["minimized-pos"]["side"] || "left"
                            };
                        } else if (value["sticky-notes-minimized-pos"] !== undefined && value["sticky-notes-minimized-pos"]["top"] !== undefined) {
                            minimized_pos = {
                                top: value["sticky-notes-minimized-pos"]["top"],
                                side: value["sticky-notes-minimized-pos"]["side"] || "left"
                            };
                        } else {
                            minimized_pos = {top: "15%", side: "left"};
                        }

                        // console.log("coords: " + JSON.stringify(coords));
                        // console.log("sizes: " + JSON.stringify(sizes));
                        // console.log("opacity: " + JSON.stringify(opacity));

                        //console.log(url);
                        if (anyStickyOpenAllTypes()) {
                            openAsStickyNotes();
                        } else {
                            closeStickyNotes(update);
                        }
                    } else {
                        changeIcon(0);
                    }
                    //console.log(JSON.stringify(websites_json));
                });
            //console.log("checkStatus (continued)");
        });
}

/**
 * Get the sticky notes theme colour
 * @param colour it's the name of the theme ("yellow", "lime", "cyan", "pink", "white", "black") -- not "auto"!
 * @returns {(string)[]} it returns an array with the [primary, on-primary, secondary, on-secondary] colours
 */
function getStickyNotesColoursByElement(colour) {
    let primary = "#fffd7d";
    let on_primary = "#111111";
    let secondary = "#ff6200";
    let on_secondary = "#ffffff";

    switch (colour) {
        case "yellow":
            primary = "#fffd7d";
            on_primary = "#111111";
            secondary = "#ff6200";
            on_secondary = "#ffffff";
            break;

        case "lime":
            primary = "#d4f7a6";
            on_primary = "#111111";
            secondary = "#a6e22e";
            on_secondary = "#111111";
            break;

        case "cyan":
            primary = "#b3f0ff";
            on_primary = "#111111";
            secondary = "#00b5e2";
            on_secondary = "#ffffff";
            break;

        case "pink":
            primary = "#ffccff";
            on_primary = "#111111";
            secondary = "#ff00ff";
            on_secondary = "#ffffff";
            break;

        case "white":
            primary = "#f5f5f5";
            on_primary = "#111111";
            secondary = "#cccccc";
            on_secondary = "#111111";
            break;

        case "black":
            primary = "#333333";
            on_primary = "#ffffff";
            secondary = "#000000";
            on_secondary = "#ffffff";
            break;
    }

    return [primary, on_primary, secondary, on_secondary];
}

function getIconSvgEncoded(icon, color) {
    let svgToReturn = "";
    switch (icon) {
        case "close":
            svgToReturn = '<svg clip-rule="evenodd" fill-rule="evenodd" stroke-linejoin="round" stroke-miterlimit="2" viewBox="0 0 800 800"\n' + '     xmlns="http://www.w3.org/2000/svg">\n' + '    <g fill="' + color + '">\n' + '        <path d="m66.667 600c0-62.853 0-94.28 19.526-113.807 19.526-19.526 50.953-19.526 113.807-19.526s94.281 0 113.807 19.526c19.526 19.527 19.526 50.954 19.526 113.807s0 94.28-19.526 113.807c-19.526 19.526-50.953 19.526-113.807 19.526s-94.281 0-113.807-19.526c-19.526-19.527-19.526-50.954-19.526-113.807z"\n' + '              fill-rule="nonzero"/>\n' + '        <path d="m115.482 115.482c-48.815 48.816-48.815 127.383-48.815 284.518 0 13.187 0 25.82.029 37.927 16.936-11.104 35.598-15.967 53.491-18.374 21.52-2.893 47.976-2.89 76.83-2.886h5.967c28.854-.004 55.31-.007 76.83 2.886 23.699 3.187 48.747 10.684 69.349 31.284 20.6 20.603 28.097 45.65 31.284 69.35 2.893 21.52 2.89 47.976 2.886 76.83v5.966c.004 28.857.007 55.31-2.886 76.83-2.407 17.894-7.267 36.554-18.374 53.49 12.11.03 24.74.03 37.927.03 157.133 0 235.703 0 284.517-48.816 48.816-48.814 48.816-127.384 48.816-284.517 0-157.135 0-235.702-48.816-284.518-48.814-48.815-127.384-48.815-284.517-48.815-157.135 0-235.702 0-284.518 48.815zm326.185 92.851c-13.807 0-25 11.193-25 25s11.193 25 25 25h64.643l-123.987 123.99c-9.763 9.764-9.763 25.59 0 35.354 9.764 9.763 25.59 9.763 35.354 0l123.99-123.988v64.644c0 13.807 11.193 25 25 25 13.806 0 25-11.193 25-25v-125c0-13.807-11.194-25-25-25z"/>\n' + '    </g>\n' + '</svg>'
            break;

        case "restore":
            svgToReturn = '<svg clip-rule="evenodd" fill-rule="evenodd" stroke-linejoin="round" stroke-miterlimit="2" viewBox="0 0 334 334"\n' + '     xmlns="http://www.w3.org/2000/svg">\n' + '    <g fill="' + color + '" transform="scale(.416667)">\n' + '        <path d="m54.167 400c0 13.807 11.193 25 25 25h365.753l-65.357 56.02c-10.483 8.983-11.696 24.767-2.71 35.25 8.984 10.483 24.767 11.697 35.25 2.71l116.667-100c5.54-4.747 8.73-11.683 8.73-18.98s-3.19-14.233-8.73-18.98l-116.667-100.001c-10.483-8.986-26.266-7.772-35.25 2.711-8.986 10.483-7.773 26.266 2.71 35.251l65.357 56.019h-365.753c-13.807 0-25 11.193-25 25z"/>\n' + '        <path d="m312.5 325.001h12.609c-8.618-24.453-4.306-52.709 13.781-73.809 26.957-31.449 74.303-35.092 105.753-8.135l116.667 100c16.623 14.25 26.19 35.05 26.19 56.943 0 21.897-9.567 42.697-26.19 56.947l-116.667 100c-31.45 26.956-78.796 23.313-105.753-8.137-18.087-21.1-22.399-49.357-13.781-73.81h-12.609v58.333c0 94.28 0 141.42 29.29 170.71s76.43 29.29 170.71 29.29h33.333c94.28 0 141.42 0 170.71-29.29s29.29-76.43 29.29-170.71v-266.666c0-94.281 0-141.422-29.29-170.711s-76.43-29.289-170.71-29.289h-33.333c-94.28 0-141.42 0-170.71 29.289s-29.29 76.43-29.29 170.711z"\n' + '              fill-rule="nonzero"/>\n' + '    </g>\n' + '</svg>';
            break;

        case "minimize":
            svgToReturn = '<svg clip-rule="evenodd" fill-rule="evenodd" stroke-linejoin="round" stroke-miterlimit="2" viewBox="0 0 334 334"\n' + '     xmlns="http://www.w3.org/2000/svg">\n' + '    <g fill="' + color + '" transform="scale(.416667)">\n' + '        <path d="m537.5 400c0-13.807-11.193-25-25-25h-365.752l65.355-56.019c10.483-8.985 11.697-24.768 2.712-35.251-8.986-10.483-24.768-11.697-35.251-2.711l-116.667 100.001c-5.541 4.747-8.73 11.683-8.73 18.98s3.189 14.233 8.73 18.98l116.667 100c10.483 8.987 26.265 7.773 35.251-2.71 8.985-10.483 7.771-26.267-2.712-35.25l-65.355-56.02h365.752c13.807 0 25-11.193 25-25z"/>\n' + '        <path d="m312.5 266.667c0 23.406 0 35.109 5.617 43.516 2.432 3.641 5.558 6.766 9.198 9.199 8.408 5.617 20.112 5.617 43.518 5.617h141.667c41.42 0 75 33.578 75 75.001 0 41.42-33.58 75-75 75h-141.667c-23.406 0-35.113 0-43.52 5.617-3.639 2.433-6.763 5.556-9.195 9.196-5.618 8.407-5.618 20.11-5.618 43.52 0 94.28 0 141.42 29.29 170.71s76.423 29.29 170.703 29.29h33.334c94.28 0 141.42 0 170.71-29.29s29.29-76.43 29.29-170.71v-266.666c0-94.281 0-141.422-29.29-170.711s-76.43-29.289-170.71-29.289h-33.334c-94.28 0-141.413 0-170.703 29.289s-29.29 76.43-29.29 170.711z"\n' + '              fill-rule="nonzero"/>\n' + '    </g>\n' + '</svg>';
            break;
    }
    return svgToReturn;
}

function checkAllSupportedProtocols(url, json) {
    //Supported: http, https, moz-extension
    let checkInAllSupportedProtocols = settings_json["check-with-all-supported-protocols"] === "yes";
    if (checkInAllSupportedProtocols) {
        if (json["http://" + getUrlWithoutProtocol(url)] !== undefined || json["https://" + getUrlWithoutProtocol(url)] !== undefined || json["moz-extension://" + getUrlWithoutProtocol(url)] !== undefined) return true; else return false;
    } else {
        return json[getTheProtocol(url) + "://" + getUrlWithoutProtocol(url)] !== undefined;
    }
}

function entryHasAnySticky(entry) {
    if (!entry || !Array.isArray(entry["all-notes"])) return false;
    return entry["all-notes"].some(n => n["sticky"] === true);
}

function checkAllSupportedProtocolsSticky(url, json) {
    //Supported: http, https, moz-extension
    let checkInAllSupportedProtocols = settings_json["check-with-all-supported-protocols"] === "yes";
    if (checkInAllSupportedProtocols) {
        return entryHasAnySticky(json["http://" + getUrlWithoutProtocol(url)]) || entryHasAnySticky(json["https://" + getUrlWithoutProtocol(url)]) || entryHasAnySticky(json["moz-extension://" + getUrlWithoutProtocol(url)]);
    } else {
        return entryHasAnySticky(json[getTheProtocol(url) + "://" + getUrlWithoutProtocol(url)]);
    }
}

function entryHasAnyLastUpdate(entry) {
    if (!entry || !Array.isArray(entry["all-notes"])) return false;
    return entry["all-notes"].some(n => n["last-update"] !== undefined && n["last-update"] !== null);
}

function entryHasAnyNotes(entry) {
    if (!entry || !Array.isArray(entry["all-notes"])) return false;
    return entry["all-notes"].some(n => n["notes"] !== undefined && n["notes"] !== "");
}

function checkAllSupportedProtocolsLastUpdate(url, json) {
    //Supported: http, https, moz-extension
    let checkInAllSupportedProtocols = settings_json["check-with-all-supported-protocols"] === "yes";
    if (checkInAllSupportedProtocols) {
        return entryHasAnyLastUpdate(json["http://" + getUrlWithoutProtocol(url)]) || entryHasAnyLastUpdate(json["https://" + getUrlWithoutProtocol(url)]) || entryHasAnyLastUpdate(json["moz-extension://" + getUrlWithoutProtocol(url)]);
    } else {
        return entryHasAnyLastUpdate(json[getTheProtocol(url) + "://" + getUrlWithoutProtocol(url)]);
    }
}

function checkAllSupportedProtocolsNotes(url, json) {
    //Supported: http, https, moz-extension
    let checkInAllSupportedProtocols = settings_json["check-with-all-supported-protocols"] === "yes";
    if (checkInAllSupportedProtocols) {
        return entryHasAnyNotes(json["http://" + getUrlWithoutProtocol(url)]) || entryHasAnyNotes(json["https://" + getUrlWithoutProtocol(url)]) || entryHasAnyNotes(json["moz-extension://" + getUrlWithoutProtocol(url)]);
    } else {
        return entryHasAnyNotes(json[getTheProtocol(url) + "://" + getUrlWithoutProtocol(url)]);
    }
}

/**
 * Get the tag colour for the given url and json data.
 * @param url the url to check
 * @param json the json data containing the tag colors
 * @return {string | undefined} the tag colour if found and not 'none', otherwise undefined
 */
function getTagColor(url, json) {
    //Supported: http, https, moz-extension

    let colorToReturn = undefined;

    let entry = json[url];
    if (entry !== undefined && Array.isArray(entry["all-notes"])) {
        for (let note of entry["all-notes"]) {
            if (note["tag-colour"] !== undefined && note["tag-colour"] !== "none") {
                colorToReturn = note["tag-colour"];
                break;
            }
        }
    }

    if (colorToReturn !== undefined) {
        //transform the color "red", "yellow", "black", "orange", "pink", "purple", "gray", "green", "blue", "white", "aquamarine", "turquoise", "brown", "coral", "cyan", "darkgreen", "violet", "lime", "fuchsia", "indigo", "lavender", "teal", "navy", "olive", "plum", "salmon", "snow" to hex color
        if (colorToReturn === "red") colorToReturn = "#ff0000";
        else if (colorToReturn === "yellow") colorToReturn = "#ffff00";
        else if (colorToReturn === "black") colorToReturn = "#000000";
        else if (colorToReturn === "orange") colorToReturn = "#ffa500";
        else if (colorToReturn === "pink") colorToReturn = "#ffc0cb";
        else if (colorToReturn === "purple") colorToReturn = "#800080";
        else if (colorToReturn === "gray") colorToReturn = "#808080";
        else if (colorToReturn === "green") colorToReturn = "#008000";
        else if (colorToReturn === "blue") colorToReturn = "#0000ff";
        else if (colorToReturn === "white") colorToReturn = "#ffffff";
        else if (colorToReturn === "aquamarine") colorToReturn = "#7fffd4";
        else if (colorToReturn === "turquoise") colorToReturn = "#40e0d0";
        else if (colorToReturn === "brown") colorToReturn = "#a52a2a";
        else if (colorToReturn === "coral") colorToReturn = "#ff7f50";
        else if (colorToReturn === "cyan") colorToReturn = "#00ffff";
        else if (colorToReturn === "darkgreen") colorToReturn = "#006400";
        else if (colorToReturn === "violet") colorToReturn = "#ee82ee";
        else if (colorToReturn === "lime") colorToReturn = "#00ff00";
        else if (colorToReturn === "fuchsia") colorToReturn = "#ff00ff";
        else if (colorToReturn === "indigo") colorToReturn = "#4b0082";
        else if (colorToReturn === "lavender") colorToReturn = "#e6e6fa";
        else if (colorToReturn === "teal") colorToReturn = "#008080";
        else if (colorToReturn === "navy") colorToReturn = "#000080";
        else if (colorToReturn === "olive") colorToReturn = "#808000";
        else if (colorToReturn === "plum") colorToReturn = "#dda0dd";
        else if (colorToReturn === "salmon") colorToReturn = "#fa8072";
        else if (colorToReturn === "snow") colorToReturn = "#fffafa";
    }

    return colorToReturn;
}

function getUrlWithSupportedProtocol(url, json) {
    //Supported: http, https, moz-extension
    let checkInAllSupportedProtocols = settings_json["check-with-all-supported-protocols"] === "yes";
    if (checkInAllSupportedProtocols) {
        if (json["http://" + getUrlWithoutProtocol(url)] !== undefined) return "http://" + getUrlWithoutProtocol(url); else if (json["https://" + getUrlWithoutProtocol(url)] !== undefined) return "https://" + getUrlWithoutProtocol(url); else if (json["moz-extension://" + getUrlWithoutProtocol(url)] !== undefined) return "moz-extension://" + getUrlWithoutProtocol(url); else return "";
    } else {
        return getTheProtocol(url) + "://" + getUrlWithoutProtocol(url);
    }
}

function getUrlWithSupportedProtocolSticky(url, json) {
    //Supported: http, https, moz-extension
    let checkInAllSupportedProtocols = settings_json["check-with-all-supported-protocols"] === "yes";
    if (checkInAllSupportedProtocols) {
        if (json["http://" + getUrlWithoutProtocol(url)] !== undefined && json["http://" + getUrlWithoutProtocol(url)] !== undefined) return "http://" + getUrlWithoutProtocol(url); else if (json["https://" + getUrlWithoutProtocol(url)] !== undefined && json["https://" + getUrlWithoutProtocol(url)] !== undefined) return "https://" + getUrlWithoutProtocol(url); else if (json["moz-extension://" + getUrlWithoutProtocol(url)] !== undefined && json["moz-extension://" + getUrlWithoutProtocol(url)] !== undefined) return "moz-extension://" + getUrlWithoutProtocol(url); else return "";
    } else {
        return getTheProtocol(url) + "://" + getUrlWithoutProtocol(url);
    }
}

function getUrlWithoutProtocol(url) {
    return url.split("://")[1];
}

function getGlobalUrl() {
    return "**global";
}

/**Returns the domain url without the protocol (https, http, ftp, ...)!*/
function getDomainUrl(url, with_protocol = true) {
    let urlToReturn = "";
    let protocol = getTheProtocol(url);
    if (url.includes(":")) {
        let urlParts = url.split(":");
        urlToReturn = urlParts[1];
    }
    if (this._domainUrl === undefined) {
        if (urlToReturn.includes("/")) {
            let urlPartsTemp = urlToReturn.split("/");
            if (urlPartsTemp[0] === "" && urlPartsTemp[1] === "") {
                urlToReturn = urlPartsTemp[2];
            }
        }
        this._domainUrl = urlToReturn;
    } else {
        urlToReturn = this._domainUrl;
    }
    if (with_protocol) return protocol + "://" + urlToReturn; else return urlToReturn;
}

/**Returns the page url without the protocol (https, http, ftp, ...)!*/
function getPageUrl(url, with_protocol = true) {
    let urlToReturn = "";
    let protocol = getTheProtocol(url);
    if (url.includes(":")) {
        let urlParts = url.split(":");
        urlToReturn = urlParts[1];
    }
    if (this._pageUrl === undefined) {
        if (urlToReturn.includes("/")) {
            let urlPartsTemp = urlToReturn.split("/");
            if (urlPartsTemp[0] === "" && urlPartsTemp[1] === "") {
                urlToReturn = urlPartsTemp[2];
                for (let i = 3; i < urlPartsTemp.length; i++) {
                    urlToReturn += "/" + urlPartsTemp[i];
                }
            }
        }

        //https://page.example/search#section1
        if (settings_json["consider-sections"] === "no" || settings_json["consider-sections"] === false) {
            if (url.includes("#")) urlToReturn = urlToReturn.split("#")[0];
        }

        //https://page.example/search?parameters
        if (settings_json["consider-parameters"] === "no" || settings_json["consider-parameters"] === false) {
            if (url.includes("?")) {
                urlToReturn = urlToReturn.split("?")[0];
                if (urlToReturn.includes("#")) {
                    //if it includes sections, then check if consider-sections is "no"
                    //if it's "no", then remove the section
                    if (settings_json["consider-sections"] === "no" || settings_json["consider-sections"] === false) {
                        urlToReturn = urlToReturn.replace(urlToReturn.split("#")[0], "");
                    }
                }
            }
        }

        this._pageUrl = urlToReturn;
    } else {
        urlToReturn = this._pageUrl;
    }

    if (with_protocol) return protocol + "://" + urlToReturn; else return urlToReturn;
}

function getTheProtocol(url) {
    return url.split(":")[0];
}

function listenerShortcuts() {
    // chrome.commands is absent when the manifest declares no "commands" section
    // (as on the Chrome MV3 build). Guard it so the rest of the init keeps running.
    if (typeof chrome.commands === "undefined" || chrome.commands === null || chrome.commands.onCommand === undefined) return;
    chrome.commands.onCommand.addListener((command) => {
        if (command === "opened-by-domain") {
            //domain
            chrome.action.openPopup();
            sync_local.set({"opened-by-shortcut": "domain"});
        } else if (command === "opened-by-page") {
            //page
            chrome.action.openPopup();
            sync_local.set({"opened-by-shortcut": "page"});
        } else if (command === "opened-by-global") {
            //global
            chrome.action.openPopup();
            sync_local.set({"opened-by-shortcut": "global"});
        }
    });
}

function listenerStickyNotes() {
    chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
        if (message["open-sticky"] !== undefined && message["open-sticky"]["open"] !== undefined && message["open-sticky"]["open"]) {
            //from main script (script.js)
            //the type indicated 0: global, 1: domain, 2: page, 3: subdomain
            if (message["open-sticky"]["type"] !== undefined) {
                type_to_use = message["open-sticky"]["type"];
                all_urls[tab_url] = type_to_use;
                //console.log("--->" + all_urls[tab_url] + " : " + type_to_use);
            }
            //console.log(">9>" + JSON.stringify(all_urls));
            //setOpenedSticky(true, false);
            //openAsStickyNotes();
            tabUpdated();
        }

        if (message["close-single-sticky"] !== undefined) {
            // sent by the popup when a note is deleted: the note is already removed from
            // storage, so only the DOM element must go (no sticky-flag clearing here).
            let ni = message["close-single-sticky"].noteIndex !== undefined ? message["close-single-sticky"].noteIndex : 0;
            let t = message["close-single-sticky"].type !== undefined ? message["close-single-sticky"].type : 2;
            closeSingleSticky(stickyTokenForTab(t, ni));
        }

        if (message.from !== undefined && message.from === "sticky") {
            //from sticky-notes — noteIndex is a composite token "t{typeKey}-{idx}"
            let noteIndex = message.noteIndex !== undefined ? message.noteIndex : 0;

            if (message.data !== undefined) {
                //communicate something
                if (message.data.sticky !== undefined) {
                    setOpenedSticky(message.data.sticky, message.data.minimized, noteIndex, message.data.initial_params);
                }

                if (message.data.new_text !== undefined) {
                    setNewTextFromSticky(message.data.new_text, noteIndex);
                }

                if (message.data.coords !== undefined) {
                    sync_local.get("websites").then(result => {
                        if (result !== undefined && result["websites"] !== undefined) {
                            websites_json = result["websites"];
                            migrateWebsites(websites_json);
                            let ref = resolveStickyRef(noteIndex);
                            if (websites_json[ref.url]) {
                                setStickyParamForNote(ref.url, ref.idx, "coords", {x: message.data.coords.x, y: message.data.coords.y});
                                sync_local.set({"websites": websites_json, "last-update": getDate()});
                            }
                        }
                    });
                }

                if (message.data.sizes !== undefined) {
                    sync_local.get("websites").then(result => {
                        if (result !== undefined && result["websites"] !== undefined) {
                            websites_json = result["websites"];
                            migrateWebsites(websites_json);
                            let ref = resolveStickyRef(noteIndex);
                            if (websites_json[ref.url]) {
                                setStickyParamForNote(ref.url, ref.idx, "sizes", {w: message.data.sizes.w, h: message.data.sizes.h});
                                sync_local.set({"websites": websites_json, "last-update": getDate()});
                            }
                        }
                    });
                }

                if (message.data.opacity !== undefined) {
                    sync_local.get("websites").then(result => {
                        if (result !== undefined && result["websites"] !== undefined) {
                            websites_json = result["websites"];
                            migrateWebsites(websites_json);
                            let ref = resolveStickyRef(noteIndex);
                            if (websites_json[ref.url]) {
                                setStickyParamForNote(ref.url, ref.idx, "opacity", {value: message.data.opacity.value});
                                sync_local.set({"websites": websites_json, "last-update": getDate()});
                            }
                        }
                    });
                }

                if (message.data.pinned !== undefined) {
                    sync_local.get("websites").then(result => {
                        if (result !== undefined && result["websites"] !== undefined) {
                            websites_json = result["websites"];
                            migrateWebsites(websites_json);
                            let ref = resolveStickyRef(noteIndex);
                            if (websites_json[ref.url]) {
                                setStickyParamForNote(ref.url, ref.idx, "pinned", message.data.pinned);
                                if (message.data.coords !== undefined) {
                                    setStickyParamForNote(ref.url, ref.idx, "coords", {x: message.data.coords.x, y: message.data.coords.y});
                                }
                                sync_local.set({"websites": websites_json, "last-update": getDate()});
                            }
                        }
                    });
                }

                if (message.data.minimized_pos !== undefined) {
                    let newPos = {
                        top: message.data.minimized_pos.top,
                        side: message.data.minimized_pos.side
                    };

                    sync_local.get("websites").then(result => {
                        if (result !== undefined && result["websites"] !== undefined) {
                            websites_json = result["websites"];
                            migrateWebsites(websites_json);
                            let ref = resolveStickyRef(noteIndex);
                            if (websites_json[ref.url] !== undefined) {
                                setStickyParamForNote(ref.url, ref.idx, "minimized-pos", newPos);
                            }
                            sync_local.set({"websites": websites_json, "last-update": getDate()});
                        }
                    });
                }
            } else if (message.ask !== undefined) {
                //TODO!manually: update this list (using the same list of definitions.js)
                const supportedFontFamily = ["Open Sans", "Shantell Sans", "Inter", "Lora", "Noto Sans", "Noto Serif", "Roboto", "Merienda", "Playfair Display", "Victor Mono", "Source Code Pro"];

                // MV3: make sure state is loaded (the service worker may have just woken up), then respond asynchronously
                ensureStickyBackgroundState(sender).then(() => {
                if (message.ask === "all-sticky-notes") {
                    let page_domain_global_to_use = getTypeToShow(type_to_use);
                    let allSticky = getAllStickyNotesAllTypes();
                    sendResponse({
                        notes: allSticky,
                        url: getTheCorrectUrl(),
                        page_domain_global: page_domain_global_to_use,
                        tag_colour: (allSticky[0] || {}).tag_colour || "none",
                        settings: settings_json,
                        icons: icons_json,
                        theme_colours: theme_colours_json,
                        supported_font_family: supportedFontFamily
                    });
                }

                if (message.ask === "coords-sizes-opacity") {
                    let ref = resolveStickyRef(noteIndex);
                    let params = getStickyParamsForNote(ref.url, ref.idx);
                    sendResponse({
                        coords: params.coords,
                        sizes: params.sizes,
                        opacity: params.opacity
                    });
                }

                if (message.ask === "notes") {
                    let ref = resolveStickyRef(noteIndex);
                    let url_to_use = ref.url;
                    let refTypeNum = ref.typeKey === "0" ? 0 : (ref.typeKey === "1" ? 1 : (ref.typeKey === "2" ? 2 : 3));
                    let page_domain_global_to_use = getTypeToShow(refTypeNum);
                    if (websites_json !== undefined && websites_json[url_to_use] !== undefined) {
                        let noteDescription = getNoteText(url_to_use, ref.idx);
                        let params = getStickyParamsForNote(url_to_use, ref.idx);
                        let noteAtIndex = getNoteAt(url_to_use, ref.idx);
                        let noteTagColour = (noteAtIndex && noteAtIndex["tag-colour"]) ? noteAtIndex["tag-colour"] : "none";
                        sendResponse({
                            notes: {
                                description: noteDescription,
                                url: url_to_use,
                                tag_colour: noteTagColour,
                                website: websites_json[url_to_use],
                                page_domain_global: page_domain_global_to_use,
                                sticky_params: {
                                    coords: params.coords,
                                    sizes: params.sizes,
                                    opacity: params.opacity
                                }
                            },
                            websites: websites_json,
                            settings: settings_json,
                            icons: icons_json,
                            theme_colours: theme_colours_json,
                            supported_font_family: supportedFontFamily
                        });
                    }
                }
                if (message.ask === "sticky-minimized") {
                    let ref = resolveStickyRef(noteIndex);
                    let url_to_use = ref.url;
                    if (websites_json !== undefined && websites_json[url_to_use] !== undefined) {
                        let params = getStickyParamsForNote(url_to_use, ref.idx);
                        let noteAtIndex = getNoteAt(url_to_use, ref.idx);
                        let tag_colour = (noteAtIndex && noteAtIndex["tag-colour"]) ? noteAtIndex["tag-colour"] : "none";
                        sendResponse({
                            sticky: params.sticky,
                            minimized: params.minimized,
                            tag_colour: tag_colour,
                            settings_json: settings_json,
                            icons: icons_json,
                            theme_colours: theme_colours_json,
                            supported_font_family: supportedFontFamily,
                            minimized_pos: params["minimized-pos"]
                        })
                    } else {
                        sendResponse({
                            sticky: true, minimized: false
                        })
                    }
                }
                });
                return true;
            }
        }
    });
}

function listenerAllNotes() {
    chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
        if (message.from !== undefined && message.from === "all-notes") {
            if (message.type !== undefined && message.type === "inline-edit") {
                if (message.url !== undefined && message.url !== "") {
                    sync_local.get("websites").then(result => {
                        websites_json = result["websites"];
                        migrateWebsites(websites_json);
                        let entry = websites_json !== undefined ? websites_json[message.url] : undefined;
                        if (entry !== undefined && Array.isArray(entry["all-notes"])) {
                            let ni = message.noteIndex !== undefined ? message.noteIndex : 0;
                            let note = entry["all-notes"][ni];
                            ensureNoteIds({[message.url]: entry});
                            const previousNotes = entry["all-notes"].map((item) => Object.assign({}, item));
                            if (note) {
                                if (message.data.title !== undefined) note["title"] = message.data.title;
                                if (message.data.notes !== undefined) note["notes"] = message.data.notes;
                                if (message.data.lastUpdate !== undefined) note["last-update"] = message.data.lastUpdate;
                            }

                            let deleted = false;
                            if (note && (note["notes"] === "" || note["notes"] === undefined || note["notes"] === "<br>")) {
                                recordDeletedNotes([{url: message.url, notes: previousNotes, indexes: [ni]}]);
                                entry["all-notes"].splice(ni, 1);
                                if (entry["all-notes"].length === 0) {
                                    delete websites_json[message.url];
                                }
                                deleted = true;
                            }

                            sync_local.set({
                                "websites": websites_json, "last-update": getDate()
                            });

                            if (deleted) chrome.runtime.sendMessage({"updated": true});
                        }
                    });
                }
            }
        }
    });
}

/**
 * Get "Page" or "Domain" or "Global" (translated!)
 */
function getTypeToShow(type) {
    let valueToReturn = "";
    switch (type) {
        case 0:
            //global
            valueToReturn = page_domain_global.global
            break;
        case 1:
            //domain
            valueToReturn = page_domain_global.domain
            break;
        case 2:
            //page
            valueToReturn = page_domain_global.page
            break;
        case 3:
            //subdomains
            valueToReturn = page_domain_global.subdomain
            break;
    }
    return valueToReturn;
}

/**
 * @param url the url which you want to check if it's a page or not
 * @returns {boolean} returns true if it's a page OR global, otherwise returns false
 */
function isAPage(url) {
    return (url.replace("http://", "").replace("https://", "").split("/").length > 1);
}

/**
 * Returns the correct url (if exists "page" returns that, else if exists "domain" returns that one)
 */
function getTheCorrectUrl(do_not_check_opened = false) {
    //same of normalizeOpenNotesPriority() (js/definitions.js is not loaded in the background scripts)
    const validPriorityTypes = ["page", "subdomain", "domain", "global"];
    let priorityOrder = ["page", "subdomain", "domain", "global"];
    if (settings_json !== undefined && Array.isArray(settings_json["open-notes-priority"])) {
        const normalized = [];
        settings_json["open-notes-priority"].forEach(item => {
            if (validPriorityTypes.includes(item) && !normalized.includes(item)) normalized.push(item);
        });
        if (!normalized.includes("subdomain")) {
            const pageIdx = normalized.indexOf("page");
            const domainIdx = normalized.indexOf("domain");
            if (pageIdx !== -1) normalized.splice(pageIdx + 1, 0, "subdomain");
            else if (domainIdx !== -1) normalized.splice(domainIdx + 1, 0, "subdomain");
            else normalized.push("subdomain");
        }
        validPriorityTypes.forEach(item => { if (!normalized.includes(item)) normalized.push(item); });
        priorityOrder = normalized;
    } else if (settings_json !== undefined && settings_json["open-default"] !== undefined) {
        if (settings_json["open-default"] === "domain") priorityOrder = ["domain", "page", "subdomain", "global"];
        else if (settings_json["open-default"] === "global") priorityOrder = ["global", "page", "subdomain", "domain"];
        else if (settings_json["open-default"] === "subdomain") priorityOrder = ["subdomain", "page", "domain", "global"];
    }

    const typeNameToIndex = (name) => name === "global" ? 0 : (name === "domain" ? 1 : (name === "page" ? 2 : 3));
    let default_url_index = typeNameToIndex(priorityOrder[0]);

    //console.log(JSON.stringify(all_urls));

    let type = type_to_use;
    if (type === undefined || type === -1) {
        //set by default if it's "-1" (or undefined)
        type = default_url_index;
    }

    if (all_urls[tab_url] !== undefined) {
        //set using the index saved in the current session
        type = all_urls[tab_url];
    }

    let url_to_use = "";

    // console.log(`type ${type_to_use}`);

    const _getDomain = getDomainUrl(tab_url);
    const _getPage = getPageUrl(tab_url);

    let global_condition = websites_json[getGlobalUrl()] !== undefined && (entryHasAnySticky(websites_json[getGlobalUrl()]) || do_not_check_opened);
    let domain_condition = checkAllSupportedProtocols(_getDomain, websites_json) && checkAllSupportedProtocolsSticky(_getDomain, websites_json) && getUrlWithSupportedProtocolSticky(_getDomain, websites_json) || do_not_check_opened;
    let page_condition = checkAllSupportedProtocols(_getPage, websites_json) && checkAllSupportedProtocolsSticky(_getPage, websites_json) && getUrlWithSupportedProtocolSticky(_getPage, websites_json) || do_not_check_opened;
    let subdomains_condition = false;
    let subdomain_url_to_use = "";
    let subdomains = getAllOtherPossibleUrls(tab_url);
    subdomains.forEach(subdomain => {
        let subdomain_url = _getDomain + subdomain;
        let tmp_check = entryHasAnyLastUpdate(websites_json[subdomain_url]) && entryHasAnyNotes(websites_json[subdomain_url]);
        if (tmp_check) {
            subdomains_condition = true;
            subdomain_url_to_use = subdomain_url;
        }
        //console.log(url + " : " + tmp_check);
    });

    // console.log(`page ${page_condition} - domain ${domain_condition} - global ${global_condition} - subdomain ${subdomains_condition}`)

    let exists = (page_condition || domain_condition || global_condition || subdomains_condition);

    let default_condition = false;
    if (type === 0) default_condition = global_condition; else if (type === 1) default_condition = domain_condition; else if (type === 2) default_condition = page_condition; else if (type === 3) default_condition = subdomains_condition;

    if (exists) {
        if (default_condition) {
            //console.log(`Default condition true! (${type})`);
            if (type === 3) url_to_use = subdomain_url_to_use; else if (type === 0 || type === 1 || type === 2) url_to_use = current_urls[type];
        } else {
            const condMap = {
                global: global_condition,
                domain: domain_condition,
                page: page_condition,
                subdomain: subdomains_condition,
            };
            for (let i = 0; i < priorityOrder.length; i++) {
                const candidate = priorityOrder[i];
                if (condMap[candidate]) {
                    const idx = typeNameToIndex(candidate);
                    url_to_use = idx === 3 ? subdomain_url_to_use : current_urls[idx];
                    type = idx;
                    break;
                }
            }
        }
    } else {
        //No otes available
        //console.log("No notes available or sticky-notes disabled!");
    }

    type_to_use = type;

    return url_to_use;
}

/**
 * get number of notes for the given url
 */
function countExtraNotes(url) {
    let entry = websites_json[url];
    if (!entry || !Array.isArray(entry["all-notes"])) return 0;
    return Math.max(0, entry["all-notes"].length - 1);
}

function getNumberOfNotes() {
    let numberToReturn = 0;

    const _getDomain = getDomainUrl(tab_url);
    const _getPage = getPageUrl(tab_url);

    let domain_url = getUrlWithSupportedProtocol(_getDomain, websites_json);
    let page_url = getUrlWithSupportedProtocol(_getPage, websites_json);
    let global_url = getGlobalUrl();
    let check_domain = checkAllSupportedProtocols(_getDomain, websites_json) && checkAllSupportedProtocolsLastUpdate(_getDomain, websites_json) && checkAllSupportedProtocolsNotes(_getDomain, websites_json);
    if (check_domain) {
        numberToReturn += 1;
        numberToReturn += countExtraNotes(domain_url);
    }
    let check_page = checkAllSupportedProtocols(_getPage, websites_json) && checkAllSupportedProtocolsLastUpdate(_getPage, websites_json) && checkAllSupportedProtocolsNotes(_getPage, websites_json);
    if (check_page) {
        numberToReturn += 1;
        numberToReturn += countExtraNotes(page_url);
    }
    let check_global = entryHasAnyLastUpdate(websites_json[global_url]) && entryHasAnyNotes(websites_json[global_url]);
    if (check_global) {
        numberToReturn += 1;
        numberToReturn += countExtraNotes(global_url);
    }
    let check_subdomains = false;
    let subdomains = getAllOtherPossibleUrls(tab_url);
    subdomains.forEach(subdomain => {
        let subdomain_url = domain_url + subdomain;
        let tmp_check = checkAllSupportedProtocols(subdomain_url, websites_json) && checkAllSupportedProtocolsLastUpdate(subdomain_url, websites_json) && checkAllSupportedProtocolsNotes(subdomain_url, websites_json);
        if (tmp_check) {
            check_subdomains = true;
            numberToReturn += 1;
            numberToReturn += countExtraNotes(subdomain_url);
        }
    });

    return numberToReturn;
}

/**
 * open sticky notes
 */
// Pages the extension cannot script into (browser/extension pages and stores, plus
// new-tab overrides). Injection there fails with a host-permission error that is
// expected and harmless (there is nothing to show/remove on those pages).
function canInjectIntoUrl(url) {
    if (!url) return false;
    let blocked = ["chrome://", "chrome-extension://", "about:", "edge://", "brave://", "opera://", "vivaldi://", "moz-extension://", "view-source:", "devtools://", "https://chrome.google.com/", "https://chromewebstore.google.com/", "https://microsoftedge.microsoft.com/"];
    for (let p of blocked) if (url.startsWith(p)) return false;
    return true;
}

// true when an executeScript error is the expected "no access to this page" case
function isExpectedInjectionError(error) {
    let msg = (error && error.message) ? error.message : String(error);
    return msg.indexOf("Cannot access") !== -1 || msg.indexOf("host permission") !== -1 || msg.indexOf("Missing host permission") !== -1 || msg.indexOf("cannot be scripted") !== -1 || msg.indexOf("showing error page") !== -1 || msg.indexOf("No tab with id") !== -1 || msg.indexOf("No window with id") !== -1 || msg.indexOf("is not a valid URL") !== -1;
}

function openAsStickyNotes() {
    //before to open, check if the permissions are granted
    const permissionsToRequest = {
        origins: ["<all_urls>"]
    }
    try {
        chrome.permissions.contains(permissionsToRequest).then((response) => {
            if (response) {
                if (!opening_sticky) {
                    opening_sticky = true;

                    chrome.tabs.query({active: true, currentWindow: true}, function (tabs) {
                        if (tabs !== undefined && tabs.length > 0) {
                            const activeTab = tabs[0];
                            if (activeTab && canInjectIntoUrl(activeTab.url)) {
                                chrome.scripting.executeScript({
                                    target: {tabId: activeTab.id},
                                    files: ["./js/inject/sticky-notes.js"]
                                }).then(function () {
                                    //console.log("Sticky notes ('open')");
                                    opening_sticky = false;
                                }).catch(function (error) {
                                    if (!isExpectedInjectionError(error)) console.error("E2: " + error);
                                    opening_sticky = false;
                                });
                            } else {
                                opening_sticky = false;
                            }
                        }
                    });
                }
            }
        });
    } catch (error) {
        console.error("E-CP2: " + error + "\nin " + _pageUrl);
        onError("background.js::openAsStickyNotes::E-CP2", error.message, _pageUrl);
    }
}

/**
 * close sticky notes if exists and the status changed to "closed"
 */
function closeStickyNotes(update = true) {
    //before to close, check if the permissions are granted
    try {
        chrome.permissions.getAll().then(
            (permissions) => {
                //console.log("Permissions: ", permissions);
                if (permissions.origins.includes("<all_urls>")) {
                    checkIcon();
                    chrome.tabs.query({active: true, currentWindow: true}, function (tabs) {
                        if (tabs !== undefined && tabs.length > 0) {
                            const activeTab = tabs[0];
                            if (activeTab && canInjectIntoUrl(activeTab.url)) {
                                chrome.scripting.executeScript({
                                    target: {tabId: activeTab.id},
                                    func: () => {
                                        document.querySelectorAll('[id^="sticky-notes-notefox-addon-"]').forEach(function (el) { el.remove(); });
                                        document.querySelectorAll('[id^="restore--sticky-notes-notefox-addon-"]').forEach(function (el) { el.remove(); });
                                        document.querySelectorAll('style[data-notefox-sticky]').forEach(function (el) { el.remove(); });
                                    }
                                }).then(function () {
                                    //console.log("Sticky notes ('close')");
                                    if (update) tabUpdated(false);
                                }).catch(function (error) {
                                    if (!isExpectedInjectionError(error)) console.error("E1: " + error + "\nin " + activeTab.url);
                                    if (update) tabUpdated(false);
                                });
                            } else if (update) {
                                tabUpdated(false);
                            }
                        }
                    });
                    opening_sticky = false;
                } else {
                    //console.error("All URLs permission not granted");
                }
            }
        )
    } catch (error) {
        console.error("E-CP1: " + error + "\nin " + _pageUrl);
        onError("background.js::closeStickyNotes::E-CP1", error.message, _pageUrl);
    }
}

function checkIcon() {
    const _getDomain = getDomainUrl(tab_url);
    const _getPage = getPageUrl(tab_url);

    let domain_url = getUrlWithSupportedProtocol(_getDomain, websites_json);
    let page_url = getUrlWithSupportedProtocol(_getPage, websites_json);
    let global_url = getGlobalUrl();
    let check_domain = (settings_json["check-green-icon-domain"] === "yes" || settings_json["check-green-icon-domain"] === true) && checkAllSupportedProtocols(_getDomain, websites_json) && checkAllSupportedProtocolsLastUpdate(_getDomain, websites_json) && checkAllSupportedProtocolsNotes(_getDomain, websites_json);
    //let check_tab_url = (settings_json["check-green-icon-domain"] === "yes" || settings_json["check-green-icon-domain"] === true || settings_json["check-green-icon-page"] === "yes" || settings_json["check-green-icon-page"] === true) && websites_json[tab_url] !== undefined && websites_json[tab_url]["last-update"] !== undefined && websites_json[tab_url]["last-update"] != null && websites_json[tab_url]["notes"] !== undefined && websites_json[tab_url]["notes"] !== "";
    //let check_tab_url = false;
    let check_page = (settings_json["check-green-icon-page"] === "yes" || settings_json["check-green-icon-page"] === true) && checkAllSupportedProtocols(_getPage, websites_json) && checkAllSupportedProtocolsLastUpdate(_getPage, websites_json) && checkAllSupportedProtocolsNotes(_getPage, websites_json);
    let check_global = (settings_json["check-green-icon-global"] === "yes" || settings_json["check-green-icon-global"] === true) && entryHasAnyLastUpdate(websites_json[global_url]) && entryHasAnyNotes(websites_json[global_url]);
    let check_subdomains = false;
    let subdomains = getAllOtherPossibleUrls(tab_url);
    if (settings_json["check-green-icon-subdomain"] === "yes" || settings_json["check-green-icon-subdomain"] === true) {
        subdomains.forEach(subdomain => {
            let subdomain_url = domain_url + subdomain;
            let tmp_check = checkAllSupportedProtocols(subdomain_url, websites_json) && checkAllSupportedProtocolsLastUpdate(subdomain_url, websites_json) && checkAllSupportedProtocolsNotes(subdomain_url, websites_json);
            if (tmp_check) {
                check_subdomains = true;
            }
            //console.log(url + " : " + tmp_check);
        });
    }

    if (check_domain || check_page || check_global || check_subdomains) {
        let tag_color = undefined
        if (check_domain) tag_color = getTagColor(_getDomain, websites_json);
        else if (check_page) tag_color = getTagColor(_getPage, websites_json);
        else if (check_global) tag_color = getTagColor(global_url, websites_json);
        else if (check_subdomains) {
            if (subdomains.length === 1) tag_color = getTagColor(subdomains[0], websites_json);
            else tag_color = undefined;
        }

        if (tag_color !== undefined) changeIcon(2, tag_color);
        else changeIcon(1);
    } else {
        changeIcon(0);
    }
}

function getAllOtherPossibleUrls(url) {
    let urlToReturn = "";
    if (url.includes(":")) {
        let urlParts = url.split(":");
        urlToReturn = urlParts[1];
    }

    let urlsToReturn = [];
    if (this._allPossibleUrls === undefined) {
        if (urlToReturn.includes("/")) {
            //remove before the "?" and "#" if it exists

            let urlPartsTemp = [];

            urlPartsTemp = urlToReturn.split("/");
            if (urlToReturn.includes("?")) {
                urlPartsTemp = urlToReturn.split("?")[0].split("/");
            }
            if (urlToReturn.includes("#")) {
                urlPartsTemp = urlToReturn.split("#")[0].split("/");
            }

            const _getDomain = getDomainUrl(url);

            let urlConcat = "/";
            for (let urlFor = 3; urlFor < urlPartsTemp.length; urlFor++) {
                if (urlPartsTemp[urlFor] !== "") {
                    urlConcat += urlPartsTemp[urlFor];
                    if (urlConcat !== _getDomain) {
                        urlsToReturn.push(urlConcat + "/*");
                    }
                    urlConcat += "/";
                }
            }
        }

        //get also the all possible combinations of parameters
        //example: https://example.com/search?param1=1&param2=2&param3=3
        //it should add urls like: https://example.com/search?param1=1, https://example.com/search?param2=2, https://example.com/search?param3=3, https://example.com/search?param1=1&param2=2, https://example.com/search?param1=1&param3=3, https://example.com/search?param2=2&param3=3, https://example.com/search?param1=1&param2=2&param3=3

        if (urlToReturn.includes("/")) {
            if (settings_json["consider-parameters"] === "no" || settings_json["consider-parameters"] === false) {
                //split the url by "/" to get the domain and the pages
                let urlPartsTemp = urlToReturn.split("/");
                //remove the main domain (not the directories) and the empty parts
                let urlPartsTemp2 = [];
                for (let i = 0; i < urlPartsTemp.length; i++) {
                    if (urlPartsTemp[i] !== "") {
                        urlPartsTemp2.push(urlPartsTemp[i]);
                    }
                }
                //remove the first element of the array (the domain)
                urlPartsTemp2.shift();

                //join the url with "/" (and add the "/" at the beginning)
                let urlToReturnTemp = "/" + urlPartsTemp2.join("/");

                if (urlToReturn.includes("#")) {
                    urlToReturnTemp = urlToReturnTemp.split("#")[0];
                }

                //console.log("urlToReturn", urlToReturn)
                //console.log("urlToReturnTemp", urlToReturnTemp)

                if (urlToReturn.includes("?")) {
                    let urlPartsTemp = urlToReturnTemp.split("?");
                    urlToReturnTemp = urlPartsTemp[0];
                    let parameters = urlPartsTemp[1].split("&");
                    let parametersToReturn = [];
                    for (let i = 0; i < parameters.length; i++) {
                        let parameterParts = parameters[i].split("=");
                        if (parameterParts[1] !== "" && parameterParts[1] !== undefined) {
                            parametersToReturn.push(parameterParts[0] + "=" + parameterParts[1]);
                        }
                    }
                    if (parametersToReturn.length <= MAX_PARAMETERS) {
                        for (let i = 1; i <= parametersToReturn.length; i++) {
                            let combinations = getCombinations(parametersToReturn, i);
                            if (combinations.length <= MAX_COMBINATIONS) {
                                for (let j = 0; j < combinations.length; j++) {
                                    let urlToPush = urlToReturnTemp + "?" + combinations[j].join("&");
                                    if (urlToPush !== getDomainUrl(url)) {
                                        urlsToReturn.push(urlToPush);
                                    }
                                }
                            } else {
                                console.error("Too many combinations to process. Limit is " + MAX_COMBINATIONS);
                                //onError("background.js::getAllOtherPossibleUrls", "Too many combinations to process. Limit is " + MAX_COMBINATIONS, tab_url);
                            }
                        }
                    } else {
                        console.error("Too many parameters to process. Limit is " + MAX_PARAMETERS);
                        //onError("background.js::getAllOtherPossibleUrls", "Too many parameters to process. Limit is " + MAX_PARAMETERS, tab_url);
                        //Use single parameters
                        for (let i = 0; i < parametersToReturn.length; i++) {
                            let urlToPush = urlToReturnTemp + "?" + parametersToReturn[i];
                            if (urlToPush !== getDomainUrl(url)) {
                                urlsToReturn.push(urlToPush);
                            }
                        }
                    }
                }
            }
        }
        this._allPossibleUrls = urlsToReturn;
    } else {
        urlsToReturn = this._allPossibleUrls;
    }

    return urlsToReturn;
}


/**
 * Generates all combinations of the elements in the array, taken n at a time.
 * @param {Array} array - The array of elements.
 * @param {number} n - The number of elements in each combination.
 * @returns {Array} - An array of combinations, each combination is an array.
 */
function getCombinations(array, n) {
    let result = [];
    let f = function (prefix, array) {
        for (let i = 0; i < array.length; i++) {
            let newPrefix = prefix.concat(array[i]);
            if (newPrefix.length === n) {
                result.push(newPrefix);
            } else {
                f(newPrefix, array.slice(i + 1));
            }
        }
    };
    f([], array);
    return result;
}

function setOpenedSticky(sticky, minimized, noteIndex = 0, initialParams) {
    sync_local.get("websites", function (value) {
        if (value["websites"] !== undefined) {
            websites_json = value["websites"];
            migrateWebsites(websites_json);

            let ref = resolveStickyRef(noteIndex);
            let url = ref.url;
            let idx = ref.idx;
            if (websites_json[url] !== undefined) {
                setStickyParamForNote(url, idx, "sticky", sticky);
                setStickyParamForNote(url, idx, "minimized", minimized);
                if (sticky && initialParams) {
                    if (initialParams.coords) setStickyParamForNote(url, idx, "coords", initialParams.coords);
                    if (initialParams.sizes) setStickyParamForNote(url, idx, "sizes", initialParams.sizes);
                    if (initialParams.opacity) setStickyParamForNote(url, idx, "opacity", initialParams.opacity);
                    if (initialParams.pinned !== undefined) setStickyParamForNote(url, idx, "pinned", initialParams.pinned);
                }
                if (!sticky) {
                    clearStickyParamsForNote(url, idx);
                }

                sync_local.set({"websites": websites_json}).then(result => {
                    if (!sticky) {
                        if (!anyStickyOpenAllTypes()) {
                            closeStickyNotes();
                            if (all_urls[url] !== undefined) {
                                delete all_urls[url];
                            }
                        } else {
                            closeSingleSticky(noteIndex);
                        }
                    }
                });
            } else {
                closeStickyNotes();
            }
        }
    });
}

function closeSingleSticky(noteIndex) {
    try {
        chrome.permissions.getAll().then((permissions) => {
            if (permissions.origins.includes("<all_urls>")) {
                chrome.tabs.query({active: true, currentWindow: true}, function (tabs) {
                    if (tabs !== undefined && tabs.length > 0) {
                        const activeTab = tabs[0];
                        if (activeTab && canInjectIntoUrl(activeTab.url)) {
                            chrome.scripting.executeScript({
                                target: {tabId: activeTab.id},
                                args: [noteIndex],
                                func: (ni) => {
                                    let id = "sticky-notes-notefox-addon-" + ni;
                                    let restoreId = "restore--sticky-notes-notefox-addon-" + ni;
                                    if (document.getElementById(id)) document.getElementById(id).remove();
                                    if (document.getElementById(restoreId)) document.getElementById(restoreId).remove();
                                    document.querySelectorAll('style[data-notefox-sticky="' + ni + '"]').forEach(function (el) { el.remove(); });
                                }
                            }).catch(function (error) {
                                if (!isExpectedInjectionError(error)) console.error("E-closeSingle: " + error);
                            });
                        }
                    }
                });
            }
        });
    } catch (error) {
        console.error("E-closeSingle2: " + error);
    }
}

function setNewTextFromSticky(text, noteIndex = 0) {
    sync_local.get("websites", function (value) {
        if (value["websites"] !== undefined) {
            websites_json = value["websites"];
            migrateWebsites(websites_json);

            let ref = resolveStickyRef(noteIndex);
            let url = ref.url;

            if (text === "" || text === "<br>") {
                // a note whose text becomes empty must not exist: remove it
                let entry = websites_json[url];
                let allNotes = entry && Array.isArray(entry["all-notes"]) ? entry["all-notes"] : null;
                if (allNotes && allNotes[ref.idx]) {
                    recordDeletedNotes([{url: url, notes: allNotes, indexes: [ref.idx]}]);
                    allNotes.splice(ref.idx, 1);
                }
                if (!allNotes || allNotes.length === 0) {
                    delete websites_json[url];
                }
                closeSingleSticky(noteIndex);
            } else {
                setNoteText(url, ref.idx, text);
            }

            sync_local.set({
                "websites": websites_json, "last-update": getDate()
            }).then(function () {
            }).catch(function (error) {
                console.error("E3: " + error);
                onError("background.js::setNewTextFromSticky", error.message, tab_url);
            });
        }
    });
}

function checkStickyNotes() {
    sync_local.get("websites", function (value) {
        if (value["websites"] !== undefined) {
            websites_json = value["websites"];

            if (anyStickyOpenAllTypes()) {
                openAsStickyNotes();
            }
        }
    });
}

function getDate() {
    let todayDate = new Date();
    let today = "";
    today = todayDate.getFullYear() + "-";
    let month = todayDate.getMonth() + 1;
    if (month < 10) today = today + "0" + month + "-"; else today = today + "" + month + "-";
    let day = todayDate.getDate();
    if (day < 10) today = today + "0" + day + " "; else today = today + "" + day + " ";
    let hour = todayDate.getHours();
    if (hour < 10) today = today + "0" + hour + ":"; else today = today + "" + hour + ":"
    let minute = todayDate.getMinutes();
    if (minute < 10) today = today + "0" + minute + ":"; else today = today + "" + minute + ":"
    let second = todayDate.getSeconds();
    if (second < 10) today = today + "0" + second; else today = today + "" + second

    return today;
}

/**
 * Generate a v4 UUID (used for the anonymous-userid of error logs and telemetry)
 * Defined also here (as getDate()) because js/definitions.js is not loaded in the background scripts
 * @returns {string} - the generated UUID
 */
function generateSecureUUID() {
    if (typeof crypto !== "undefined" && crypto.getRandomValues) {
        //cryptographically secure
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

    //fallback
    return "xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx".replace(/[xy]/g, function (c) {
        const r = (Math.random() * 16) | 0;
        const v = c === "x" ? r : (r & 0x3) | 0x8;
        return v.toString(16);
    });
}

/**
 * Get the SVG icon for the extension icon
 * @param enabled - true if the "extension is enabled", false otherwise
 * @param {string} colorBorder - border color
 * @param {string} colorBackground - background color
 * @param {string} colorPencil - pencil color
 * @param {string} colorText - text color
 * @returns {string} - SVG string
 */
function getIconSvg(enabled = false, colorBorder, colorBackground, colorPencil, colorText) {
    let svgToReturn = '';
    if (enabled) {
        svgToReturn = `
            <svg width="100%" height="100%" viewBox="0 0 36 36" version="1.1" xmlns="http://www.w3.org/2000/svg"
                 style="fill-rule:evenodd;clip-rule:evenodd;stroke-linecap:round;stroke-linejoin:round;stroke-miterlimit:1.5;">
                <g transform="matrix(0.833333,0,0,0.833333,-0.0534745,3.47124)">
                    <g transform="matrix(0.00367347,-9.96139e-35,9.96139e-35,-0.00367347,-0.377797,7.74807)">
                        <g>
                            <!--background-->
                            <g transform="matrix(1,1.09476e-47,-1.09476e-47,1,-736.712,51.3984)">
                                <path d="M9902,1717.33C9862.5,1951.56 9792.24,2109.66 9492.23,2169.47C9050.83,2257.48 3901.8,2277.56 2927.36,2162.12C2561.16,2118.74 2352.33,2037.45 2321.45,1769.86C2137.7,177.424 2120.97,-4700.85 2317.54,-6623.36C2384.5,-7278.28 2707.79,-7485.84 3102.39,-7529.4C4186.31,-7649.05 8108.14,-7655.12 9215.9,-7490.99C9572.98,-7438.08 9722.26,-7264.1 9788.66,-6841.08C10023.4,-5345.51 10159.3,191.648 9902,1717.33Z"
                                      fill="${colorBackground}" style="fill-rule:nonzero;"/>
                            </g>
                            <g transform="matrix(1,5.47382e-48,-1.64215e-47,1,-736.712,51.3984)">
                                <path d="M10224.1,1771.65C10484.6,227.261 10349,-5377.82 10111.4,-6891.73C10066,-7180.53 9980.19,-7379.51 9856.96,-7520.13C9720.23,-7676.14 9534.25,-7774.05 9263.78,-7814.12C8140.84,-7980.51 4165.31,-7975.38 3066.55,-7854.09C2792.99,-7823.9 2547.6,-7729.06 2355.54,-7536.06C2175.9,-7355.53 2035.99,-7081.29 1992.57,-6656.59C1794.34,-4717.89 1811.64,201.462 1996.94,1807.3C2044.9,2222.95 2320.12,2419.14 2888.93,2486.52C3878.56,2603.75 9107.83,2579.21 9556.1,2489.83C9749.06,2451.36 9879.49,2380.16 9974.71,2293.4C10115.2,2165.37 10186.6,1993.95 10224.1,1771.65ZM9902,1717.33C9862.5,1951.56 9792.24,2109.66 9492.23,2169.47C9050.83,2257.48 3901.8,2277.56 2927.36,2162.12C2561.16,2118.74 2352.33,2037.45 2321.45,1769.86C2137.7,177.424 2120.97,-4700.85 2317.54,-6623.36C2384.5,-7278.28 2707.79,-7485.84 3102.39,-7529.4C4186.31,-7649.05 8108.14,-7655.12 9215.9,-7490.99C9572.98,-7438.08 9722.26,-7264.1 9788.66,-6841.08C10023.4,-5345.51 10159.3,191.648 9902,1717.33Z"
                                      fill="${colorBorder}"/>
                            </g>
                        </g>
                        <g>
                            <!--pencil-->
                            <g transform="matrix(-0.975524,-2.34562e-34,2.34562e-34,-0.984174,10684,-4202.33)">
                                <path d="M5460.4,-848.9C5460.4,-848.9 2731.14,-2829.86 311.464,-3908.33C110.077,-3998.09 86.573,-4171.24 176.962,-4377.36C307.743,-4675.6 670.875,-5266.86 918.113,-5483.08C1037.62,-5587.59 1214.17,-5664.81 1374.57,-5528.48C2978.61,-4165.18 6430.3,-2337.1 6430.3,-2337.1C6430.3,-2337.1 7262.79,-1115.02 7118.75,-903.027C6991.2,-715.281 5460.4,-848.9 5460.4,-848.9Z"
                                      fill="${colorPencil}" style="fill-rule:nonzero;"/>
                            </g>
                            <g transform="matrix(-0.975524,-2.34562e-34,2.34562e-34,-0.984174,10684,-4202.33)">
                                <path d="M5431.03,-518.26C5431.03,-518.26 6461.69,-431.303 6942.64,-496.44C7072.24,-513.993 7174.1,-545.512 7238.82,-579.715L7331.35,-643.479L7396.5,-717.621L7450.27,-830.662L7470.36,-972.736C7470.24,-1043.1 7454.78,-1133.82 7420.66,-1236.98C7272.01,-1686.42 6707.82,-2522.84 6707.82,-2522.84C6677.3,-2567.64 6636.21,-2604.38 6588.11,-2629.85C6588.11,-2629.85 3177.08,-4433.72 1592.54,-5780.45C1278.81,-6047.1 930.324,-5936.4 696.571,-5731.98C422.504,-5492.3 14.828,-4840.27 -130.143,-4509.68C-229.555,-4282.98 -229.024,-4076.61 -152.786,-3913.39L-93.19,-3813.54L-15.259,-3727.52C35.253,-3681.46 97.53,-3639.75 174.133,-3605.61C2565.59,-2539.71 5262.56,-581.101 5262.56,-581.101C5311.88,-545.307 5370.14,-523.575 5431.03,-518.26ZM5460.4,-848.9C5460.4,-848.9 2731.14,-2829.86 311.464,-3908.33C110.077,-3998.09 86.573,-4171.24 176.962,-4377.36C307.743,-4675.6 670.875,-5266.86 918.113,-5483.08C1037.62,-5587.59 1214.17,-5664.81 1374.57,-5528.48C2978.61,-4165.18 6430.3,-2337.1 6430.3,-2337.1C6430.3,-2337.1 7262.79,-1115.02 7118.75,-903.027C6991.2,-715.281 5460.4,-848.9 5460.4,-848.9Z"
                                      fill="${colorBorder}"/>
                            </g>
                        </g>
                    </g>
                    
                    <!--text-->
                    <g transform="matrix(1.2,0,0,1.2,0.186572,-4.16549)">
                        <path d="M7.025,7.976C7.025,7.875 7.119,7.797 7.166,7.707C7.327,7.397 7.536,7.098 7.718,6.802C7.736,6.772 7.817,6.595 7.873,6.548C7.906,6.519 7.972,6.419 7.972,6.463C7.972,7.126 8.057,7.779 8.057,8.443L8.057,9.291C8.057,9.325 8.065,9.535 8.142,9.475C8.639,9.088 9.076,8.407 9.627,8.132C9.678,8.106 9.728,8.19 9.768,8.231C9.899,8.361 10.041,8.499 10.235,8.542C10.457,8.591 10.462,8.322 10.603,8.287C10.879,8.218 11.163,8.47 11.466,8.372C11.933,8.221 12.23,7.913 12.611,7.622C12.673,7.575 12.868,7.374 12.993,7.424C13.119,7.475 13.147,7.582 13.234,7.665C13.469,7.889 13.754,8.144 14.012,8.315C14.116,8.385 14.368,8.023 14.422,7.976C14.746,7.696 15.136,7.466 15.553,7.368C15.646,7.346 15.757,7.273 15.836,7.325C15.95,7.401 15.947,7.614 15.977,7.736C16.035,7.967 16.261,8.61 16.598,8.652C17.297,8.74 17.729,7.75 18.368,7.608C18.684,7.538 18.838,8.191 19.146,8.259C19.332,8.3 19.5,8.166 19.683,8.146C20,8.111 20.327,8.16 20.645,8.16"
                        stroke="${colorText}" style="fill:none;stroke-width:1px;"/>
                    </g>
                    <g transform="matrix(1.2,0,0,1.2,0.186572,-4.16549)">
                        <path d="M6.756,14.921C6.833,14.869 6.794,14.768 6.798,14.68C6.81,14.463 6.82,14.246 6.841,14.029C6.878,13.629 6.97,13.205 7.197,12.865C7.254,12.779 7.401,12.586 7.52,12.573C8.276,12.485 8.278,13.345 8.679,13.747C8.779,13.846 9.32,13.589 9.387,13.577C9.58,13.542 9.638,13.835 9.839,13.902C10.161,14.01 10.846,13.963 11.126,13.888C11.341,13.83 11.652,13.722 11.805,13.549C11.871,13.474 11.878,13.239 11.961,13.294C12.355,13.557 13.193,13.83 13.587,13.633"
                        stroke="${colorText}" style="fill:none;stroke-width:1px;"/>
                    </g>
                </g>
            </svg>
        `;
    } else {
        svgToReturn = `
        <svg width="100%" height="100%" viewBox="0 0 36 36" version="1.1" xmlns="http://www.w3.org/2000/svg"
             style="fill-rule:evenodd;clip-rule:evenodd;stroke-linejoin:round;stroke-miterlimit:2;">
            <g transform="matrix(0.00306123,-8.30116e-35,8.30116e-35,-0.00306123,-0.368305,9.92797)">
                <g>
                    <g>
                        <!--background-->
                        <g transform="matrix(1,1.09476e-47,-1.09476e-47,1,-736.712,51.3984)">
                            <path d="M9902,1717.33C9862.5,1951.56 9792.24,2109.66 9492.23,2169.47C9050.83,2257.48 3901.8,2277.56 2927.36,2162.12C2561.16,2118.74 2352.33,2037.45 2321.45,1769.86C2137.7,177.424 2120.97,-4700.85 2317.54,-6623.36C2384.5,-7278.28 2707.79,-7485.84 3102.39,-7529.4C4186.31,-7649.05 8108.14,-7655.12 9215.9,-7490.99C9572.98,-7438.08 9722.26,-7264.1 9788.66,-6841.08C10023.4,-5345.51 10159.3,191.648 9902,1717.33Z"
                                      fill="${colorBackground}" style="fill-rule:nonzero;" />
                        </g>
                        <g transform="matrix(1,5.47382e-48,-1.64215e-47,1,-736.712,51.3984)">
                            <path d="M10224.1,1771.65C10484.6,227.261 10349,-5377.82 10111.4,-6891.73C10066,-7180.53 9980.19,-7379.51 9856.96,-7520.13C9720.23,-7676.14 9534.25,-7774.05 9263.78,-7814.12C8140.84,-7980.51 4165.31,-7975.38 3066.55,-7854.09C2792.99,-7823.9 2547.6,-7729.06 2355.54,-7536.06C2175.9,-7355.53 2035.99,-7081.29 1992.57,-6656.59C1794.34,-4717.89 1811.64,201.462 1996.94,1807.3C2044.9,2222.95 2320.12,2419.14 2888.93,2486.52C3878.56,2603.75 9107.83,2579.21 9556.1,2489.83C9749.06,2451.36 9879.49,2380.16 9974.71,2293.4C10115.2,2165.37 10186.6,1993.95 10224.1,1771.65ZM9902,1717.33C9862.5,1951.56 9792.24,2109.66 9492.23,2169.47C9050.83,2257.48 3901.8,2277.56 2927.36,2162.12C2561.16,2118.74 2352.33,2037.45 2321.45,1769.86C2137.7,177.424 2120.97,-4700.85 2317.54,-6623.36C2384.5,-7278.28 2707.79,-7485.84 3102.39,-7529.4C4186.31,-7649.05 8108.14,-7655.12 9215.9,-7490.99C9572.98,-7438.08 9722.26,-7264.1 9788.66,-6841.08C10023.4,-5345.51 10159.3,191.648 9902,1717.33Z"
                                      fill="${colorBorder}"/>
                        </g>
                    </g>
                    <g transform="matrix(0.836377,0.548155,-0.548155,0.836377,1628.43,-5055.66)">
                        <!--pencil-->
                        <g transform="matrix(-0.975524,-2.34562e-34,2.34562e-34,-0.984174,10684,-4202.33)">
                            <path d="M5460.4,-848.9C5460.4,-848.9 2731.14,-2829.86 311.464,-3908.33C110.077,-3998.09 86.573,-4171.24 176.962,-4377.36C307.743,-4675.6 670.875,-5266.86 918.113,-5483.08C1037.62,-5587.59 1214.17,-5664.81 1374.57,-5528.48C2978.61,-4165.18 6430.3,-2337.1 6430.3,-2337.1C6430.3,-2337.1 7262.79,-1115.02 7118.75,-903.027C6991.2,-715.281 5460.4,-848.9 5460.4,-848.9Z"
                                      fill="${colorPencil}" style="fill-rule:nonzero;"/>
                        </g>
                        <g transform="matrix(-0.975524,-2.34562e-34,2.34562e-34,-0.984174,10684,-4202.33)">
                            <path d="M5431.03,-518.26C5431.03,-518.26 6461.69,-431.303 6942.64,-496.44C7072.24,-513.993 7174.1,-545.512 7238.82,-579.715L7331.35,-643.479L7396.5,-717.621L7450.27,-830.662L7470.36,-972.736C7470.24,-1043.1 7454.78,-1133.82 7420.66,-1236.98C7272.01,-1686.42 6707.82,-2522.84 6707.82,-2522.84C6677.3,-2567.64 6636.21,-2604.38 6588.11,-2629.85C6588.11,-2629.85 3177.08,-4433.72 1592.54,-5780.45C1278.81,-6047.1 930.324,-5936.4 696.571,-5731.98C422.504,-5492.3 14.828,-4840.27 -130.143,-4509.68C-229.555,-4282.98 -229.024,-4076.61 -152.786,-3913.39L-93.19,-3813.54L-15.259,-3727.52C35.253,-3681.46 97.53,-3639.75 174.133,-3605.61C2565.59,-2539.71 5262.56,-581.101 5262.56,-581.101C5311.88,-545.307 5370.14,-523.575 5431.03,-518.26ZM5460.4,-848.9C5460.4,-848.9 2731.14,-2829.86 311.464,-3908.33C110.077,-3998.09 86.573,-4171.24 176.962,-4377.36C307.743,-4675.6 670.875,-5266.86 918.113,-5483.08C1037.62,-5587.59 1214.17,-5664.81 1374.57,-5528.48C2978.61,-4165.18 6430.3,-2337.1 6430.3,-2337.1C6430.3,-2337.1 7262.79,-1115.02 7118.75,-903.027C6991.2,-715.281 5460.4,-848.9 5460.4,-848.9Z"
                                      fill="${colorBorder}"/>
                        </g>
                    </g>
                </g>
            </g>
        </svg>
        `;
    }
    return svgToReturn;
}

const CONTEXT_MENU_ID = "notefox-create-note";

function updateContextMenu(enabled) {
    chrome.contextMenus.removeAll().then(() => {
        if (enabled) {
            chrome.contextMenus.create({
                id: CONTEXT_MENU_ID,
                title: "Create note via Notefox",
                contexts: ["selection"]
            });
        }
    });
}

function initContextMenu() {
    chrome.storage.local.get("storage").then(result => {
        let storage = chrome.storage.local;
        if (result.storage === "sync") storage = chrome.storage.sync;
        storage.get("settings").then(value => {
            let s = value["settings"] || {};
            updateContextMenu(s["context-menu-create-note"] === true);
        });
    });
}

function getContextMenuPageKey(pageUrl, settings) {
    let urlKey = pageUrl;
    if (settings["consider-sections"] === "no" || settings["consider-sections"] === false) {
        if (urlKey.includes("#")) urlKey = urlKey.split("#")[0];
    }
    if (settings["consider-parameters"] === "no" || settings["consider-parameters"] === false) {
        if (urlKey.includes("?")) urlKey = urlKey.split("?")[0];
    }
    return urlKey;
}

chrome.contextMenus.onClicked.addListener((info, tab) => {
    if (info.menuItemId !== CONTEXT_MENU_ID) return;
    let selectedText = info.selectionText || "";
    if (!selectedText) return;

    let pageUrl = tab.url || "";
    if (!pageUrl) return;

    chrome.storage.local.get("storage").then(result => {
        let storage = chrome.storage.local;
        if (result.storage === "sync") storage = chrome.storage.sync;

        storage.get(["websites", "settings"]).then(value => {
            let ws = value["websites"] || {};
            let s = value["settings"] || {};

            let openDefault = (Array.isArray(s["open-notes-priority"]) && s["open-notes-priority"].length > 0)
                ? s["open-notes-priority"][0]
                : (s["open-default"] || "page");
            let urlKey;
            if (openDefault === "global") {
                urlKey = "**global";
            } else if (openDefault === "domain") {
                let protocol = "https";
                if (pageUrl.startsWith("http:")) protocol = "http";
                let parts = pageUrl.split(":");
                let domain = parts[1] || "";
                if (domain.includes("/")) {
                    let domainParts = domain.split("/");
                    if (domainParts[0] === "" && domainParts[1] === "") {
                        domain = domainParts[2];
                    }
                }
                urlKey = protocol + "://" + domain;
            } else if (openDefault === "subdomain") {
                //same rules of getDomainUrl() and getAllOtherPossibleUrls(), otherwise the popup wouldn't find the note
                let protocol = pageUrl.includes("://") ? pageUrl.split("://")[0] : "https";
                let segments = (pageUrl.split(":")[1] || "").split("#")[0].split("?")[0].split("/").slice(2);
                let domainKey = protocol + "://" + (segments[0] || "");
                let matchedSubKey = "";
                let firstSubKey = "";
                let acc = "/";
                for (let i = 1; i < segments.length; i++) {
                    if (segments[i] === "") continue;
                    acc += segments[i];
                    let candidate = domainKey + acc + "/*";
                    if (!firstSubKey) firstSubKey = candidate;
                    if (ws[candidate] !== undefined) matchedSubKey = candidate;
                    acc += "/";
                }
                urlKey = matchedSubKey || firstSubKey || getContextMenuPageKey(pageUrl, s);
            } else {
                urlKey = getContextMenuPageKey(pageUrl, s);
            }

            let now = getDate();
            let multipleNotesEnabled = s["multiple-notes-per-type"] === true || s["multiple-notes-per-type"] === "yes";
            migrateWebsites(ws);
            let hasNotes = ws[urlKey] !== undefined && Array.isArray(ws[urlKey]["all-notes"]) && ws[urlKey]["all-notes"].some(n => n["notes"] !== undefined && n["notes"] !== "");
            if (hasNotes) {
                if (multipleNotesEnabled) {
                    ws[urlKey]["all-notes"].push({"notes": selectedText, "title": "", "last-update": now, "content": "", "tag-colour": "none", "tags-text": [], "tag-folder": "", "sticky": false, "minimized": false, "pinned": false});
                } else {
                    let n0 = ws[urlKey]["all-notes"][0];
                    if (n0) {
                        n0["notes"] = (n0["notes"] || "") + "<br>" + selectedText;
                        n0["last-update"] = now;
                    }
                }
            } else {
                ws[urlKey] = {
                    "all-notes": [{
                        "notes": selectedText,
                        "title": tab.title || "",
                        "last-update": now,
                        "content": "",
                        "tag-colour": "none",
                        "tags-text": [],
                        "tag-folder": "",
                        "sticky": false,
                        "minimized": false,
                        "pinned": false,
                        "coords": {x: "20px", y: "20px"},
                        "sizes": {w: "300px", h: "300px"},
                        "opacity": {value: 0.8}
                    }]
                };
            }

            storage.set({"websites": ws, "last-update": now}).then(() => {
                checkStatus(true);
            });
        });
    });
});


