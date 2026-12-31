const icons = ["../img/icon.svg", "../img/icon-bordered.svg"];
var settings_json = {};
var websites_json = {};
var notefox_json = {};

var tab_id = 0;
var tab_url = "";
var tab_title = "";
var current_urls = []; //0: global, 1: domain, 2: page

const POPUP_REFRESH_URL_CHANGED_DEBOUNCE_MS = 350;
let previous_checked_tab_url = null;
let popup_refresh_timeout = null;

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
let _allPossibleUrls = undefined
//the address, with its settings, which the ones above are for
let _addressesOf = undefined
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
        chrome.storage.sync.get("anonymous-userid").then(resultSync => {
            let anonymous_userid = resultSync["anonymous-userid"];
            if (anonymous_userid === undefined) {
                anonymous_userid = generateSecureUUID();
                chrome.storage.sync.set({"anonymous-userid": anonymous_userid});
            }
            const error = {
                "datetime": getDate(),
                "context": context,
                "error": sanitizeErrorText(text),
                url: sanitizeErrorUrl(url),
                "notefox-version": browser.runtime.getManifest().version,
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
    //in Safari the privacy page is opened only by the popup: here it would come out by itself at every start of the worker
    if (!IS_SAFARI) chrome.storage.sync.get("privacy").then(result => {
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
                    openPrivacyPage();
                }
            });
        }
    });

    checkVersion().catch((e) => {
        onError("background.js::checkVersion", e.message);
    });

    checkSyncData();
    checkErrorLogs();
    checkTelemetryLogs();
}

let openingPrivacyPage = null;

/**
 * The first page can be asked at the same moment by the background, by the popup and by the sidebar
 * (which Firefox opens after the installation): only one is opened
 */
function openPrivacyPage() {
    if (openingPrivacyPage === null) {
        openingPrivacyPage = browser.tabs.query({}).then((tabs) => {
            const url = browser.runtime.getURL(linkAcceptPrivacy.slice(1));
            const opened = tabs.find((tab) => (tab.url || tab.pendingUrl) === url);
            return opened === undefined ? browser.tabs.create({url: url}) : browser.tabs.update(opened.id, {active: true});
        }).catch((e) => {
            onError("background.js::openPrivacyPage", e.message);
        }).then(() => new Promise((resolve) => setTimeout(resolve, 1500))).then(() => {
            openingPrivacyPage = null;
        });
    }
    return openingPrivacyPage;
}

/**
 * The first time a version is used, the logs of the one before are not needed any more: some
 * versions wrote in them the full addresses of the pages
 */
async function checkVersion() {
    const currentVersion = browser.runtime.getManifest().version;
    let saved = (await browser.storage.sync.get("versions"))["versions"];
    const versions = {};
    //until the 5.1 every start saved the versions one inside the other
    while (saved !== undefined && saved !== null && typeof saved === "object") {
        for (const name in saved) if (name !== "versions" && versions[name] === undefined) versions[name] = saved[name];
        saved = saved["versions"];
    }
    if (versions[currentVersion] !== undefined) return;
    versions[currentVersion] = {"date": getDate()};
    await browser.storage.local.set({"error-logs": [], "telemetry": []});
    await browser.storage.sync.set({"versions": versions});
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

async function checkSyncData(just_once = false) {
    //console.log("Check sync data")
    if (!(await isUnlocked())) {
        //Safari without a subscription: try again later
        if (!just_once) setTimeout(() => checkSyncData(), 1 * 60 * 1000);
        return;
    }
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
        const again = function () {
            if (popup_ports.size > 0) {
                //Safari: not while the popup is open
                sync_after_popup = true;
                setTimeout(again, force_time);
                return;
            }
            checkSyncData();
        };
        setTimeout(again, force_time);
    }
}

/**
 * Safari puts the background to sleep a few seconds after the last event, so the timer of syncData()
 * is not enough there: sync also shortly after the notes (or the account) have changed.
 * It waits for the popup to be closed, because an update from the server reloads the popup
 * and whoever is writing would find another note under the keyboard.
 */
const SYNC_AFTER_CHANGES_KEYS = ["websites", "websites-archive", "labels-registry", DELETED_NOTES_KEY, "settings", "notefox-account"];
const popup_ports = new Set();
let sync_after_changes_timeout = undefined;
let sync_after_popup = false;

function syncAfterChanges(delay = 3000) {
    clearTimeout(sync_after_changes_timeout);
    sync_after_changes_timeout = setTimeout(() => {
        if (popup_ports.size > 0) {
            sync_after_popup = true;
            return;
        }
        if (sync_running) {
            syncAfterChanges();
            return;
        }
        chrome.storage.sync.get(["notefox-account"]).then(result => {
            if (result["notefox-account"] !== undefined) checkSyncData(true);
        });
    }, delay);
}

if (IS_SAFARI) {
    chrome.storage.onChanged.addListener((changes) => {
        if (SYNC_AFTER_CHANGES_KEYS.some(key => changes[key] !== undefined && !isSameContent(changes[key].oldValue, changes[key].newValue))) syncAfterChanges();
    });

    //the popup keeps a port open as long as it is on the screen (see js/script.js)
    chrome.runtime.onConnect.addListener((port) => {
        if (port.name !== "popup") return;
        popup_ports.add(port);
        port.onDisconnect.addListener(() => {
            popup_ports.delete(port);
            if (sync_after_popup && popup_ports.size === 0) {
                sync_after_popup = false;
                syncAfterChanges(300);
            }
        });
    });
}

/**
 * The access to the Notefox servers is an optional permission (requested when the Notefox account,
 * the telemetry or the automatic sending of the error logs are enabled)
 * @returns {Promise<boolean>}
 */
function hasNotefoxServerPermission() {
    return hasServerPermission();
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
        const enabled = settings_json["send-telemetry"] === true || settings_json["send-telemetry"] === "yes";

        if (!enabled || !(await hasNotefoxServerPermission())) {
            //turned off, or without the access to the Notefox servers: don't keep it
            if (result["telemetry"] !== undefined && result["telemetry"].length > 0) sync_local.set({"telemetry": []});
        } else {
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

/**
 * Safari wants the pixels of the icon and its worker can't open an SVG: the paths of getIconSvg()
 * are drawn one by one
 * @returns {ImageData}
 */
function drawIcon(svgString, size) {
    const context = new OffscreenCanvas(size, size).getContext("2d");
    const getAttribute = (tag, name) => (tag.match(new RegExp("\\s" + name + "=\"([^\"]*)\"")) || ["", ""])[1];
    context.scale(size / 36, size / 36);
    context.lineCap = "round";
    context.lineJoin = "round";
    for (const [tag] of svgString.matchAll(/<\/?g[^>]*>|<path[^>]*>/g)) {
        if (tag.startsWith("</")) {
            context.restore();
        } else if (tag.startsWith("<g")) {
            context.save();
            const matrix = getAttribute(tag, "transform");
            if (matrix !== "") context.transform(...matrix.slice("matrix(".length, -1).split(",").map(Number));
        } else {
            const path = new Path2D(getAttribute(tag, "d"));
            const [fill, stroke] = [getAttribute(tag, "fill"), getAttribute(tag, "stroke")];
            if (fill !== "") {
                context.fillStyle = fill;
                context.fill(path, getAttribute(tag, "style").includes("nonzero") ? "nonzero" : "evenodd");
            }
            if (stroke !== "") {
                context.strokeStyle = stroke;
                context.stroke(path);
            }
        }
    }
    return context.getImageData(0, 0, size, size);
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

    chrome.action.setIcon({
        imageData: Object.fromEntries([16, 32, 48].map((size) => [size, drawIcon(svgString, size)])), tabId: tabId
    }).catch(() => {}); // the tab may have been closed in the meantime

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
    });

    // only react to meaningful tab changes (status reaching "complete", or a url
    // change), and never pass the tabId as the "update" argument
    chrome.tabs.onUpdated.addListener(function (tabId, changeInfo) {
        if (changeInfo && (changeInfo.status === "complete" || changeInfo.url !== undefined)) {
            tabUpdated();
        }
    });
    //not available in Safari on the iPhone
    if (chrome.windows !== undefined && chrome.windows.onFocusChanged !== undefined) {
        chrome.windows.onFocusChanged.addListener(function () {
            tabUpdated();
        });
    }

    chrome.runtime.onMessage.addListener((message) => {
        if (message["updated"] !== undefined && message["updated"]) {
            checkStatus();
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

    chrome.runtime.onMessage.addListener((message) => {
        if (message["sync-now"] !== undefined && message["sync-now"]) {
            //console.log("Syncing now");
            checkSyncData(true);
        }
        if (message["check-user"] !== undefined && message["check-user"]) {
            //console.log("Check user validity");
            checkUserPeriodically(0, true);
        }
        if (message["open-privacy"] !== undefined) {
            openPrivacyPage();
        }
        if (message["update-context-menu"] !== undefined) {
            updateContextMenu(message["update-context-menu"]);
        }
        if (message["license-checked"] !== undefined) {
            //Safari: a page has just asked the app for the subscription, so the sticky notes may appear or disappear
            getLicense(true).then(() => tabUpdated());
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
    sync_local.get("settings")
        .then(value => {
            settings_json = {};
            if (value["settings"] !== undefined) settings_json = value["settings"];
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
        })
        .then(() => {
            sync_local.get("websites")
                .then(value => {
                    if (value["websites"] !== undefined) {
                        websites_json = value["websites"];
                        migrateWebsites(websites_json);

                        let tabNote0 = websites_json[tab_url] !== undefined && Array.isArray(websites_json[tab_url]["all-notes"]) ? websites_json[tab_url]["all-notes"][0] : undefined;
                        if (tabNote0 !== undefined && tabNote0["title"] === undefined) {
                            //if the title it's not specified yet, so it's set with the title of the tab
                            tabNote0["title"] = tab_title;
                            //console.log("QAZ-1")
                            sync_local.set({
                                "websites": websites_json, "last-update": getDate()
                            }).then(resultSet => {
                            });
                        }

                        checkIcon();
                        refreshStickyNotes(websites_json);
                    } else {
                        websites_json = {};
                        changeIcon(0);
                        refreshStickyNotes(websites_json);
                    }
                });
        });
}

function isSettingOn(settings, name, fallback) {
    const value = settings[name];
    return value === undefined ? fallback : value === true || value === "yes";
}

function checkAllSupportedProtocols(url, json) {
    //Supported: http, https, moz-extension
    let checkInAllSupportedProtocols = isSettingOn(settings_json, "check-with-all-supported-protocols", false);
    if (checkInAllSupportedProtocols) {
        if (json["http://" + getUrlWithoutProtocol(url)] !== undefined || json["https://" + getUrlWithoutProtocol(url)] !== undefined || json["moz-extension://" + getUrlWithoutProtocol(url)] !== undefined) return true; else return false;
    } else {
        return json[getTheProtocol(url) + "://" + getUrlWithoutProtocol(url)] !== undefined;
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
    let checkInAllSupportedProtocols = isSettingOn(settings_json, "check-with-all-supported-protocols", false);
    if (checkInAllSupportedProtocols) {
        return entryHasAnyLastUpdate(json["http://" + getUrlWithoutProtocol(url)]) || entryHasAnyLastUpdate(json["https://" + getUrlWithoutProtocol(url)]) || entryHasAnyLastUpdate(json["moz-extension://" + getUrlWithoutProtocol(url)]);
    } else {
        return entryHasAnyLastUpdate(json[getTheProtocol(url) + "://" + getUrlWithoutProtocol(url)]);
    }
}

function checkAllSupportedProtocolsNotes(url, json) {
    //Supported: http, https, moz-extension
    let checkInAllSupportedProtocols = isSettingOn(settings_json, "check-with-all-supported-protocols", false);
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
    let checkInAllSupportedProtocols = isSettingOn(settings_json, "check-with-all-supported-protocols", false);
    if (checkInAllSupportedProtocols) {
        if (json["http://" + getUrlWithoutProtocol(url)] !== undefined) return "http://" + getUrlWithoutProtocol(url); else if (json["https://" + getUrlWithoutProtocol(url)] !== undefined) return "https://" + getUrlWithoutProtocol(url); else if (json["moz-extension://" + getUrlWithoutProtocol(url)] !== undefined) return "moz-extension://" + getUrlWithoutProtocol(url); else return "";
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
/**
 * The addresses are remembered only for one tab: the ones of the tab before must not be used
 */
function forgetOtherAddresses(url) {
    const addressesOf = [url, settings_json["consider-parameters"], settings_json["consider-sections"]].join("\n");
    if (_addressesOf === addressesOf) return;
    _addressesOf = addressesOf;
    _domainUrl = _pageUrl = _allPossibleUrls = undefined;
}

function getDomainUrl(url, with_protocol = true) {
    forgetOtherAddresses(url);
    let urlToReturn = "";
    let protocol = getTheProtocol(url);
    if (url.includes(":")) {
        let urlParts = url.split(":");
        urlToReturn = urlParts[1];
    }
    if (_domainUrl === undefined) {
        if (urlToReturn.includes("/")) {
            let urlPartsTemp = urlToReturn.split("/");
            if (urlPartsTemp[0] === "" && urlPartsTemp[1] === "") {
                urlToReturn = urlPartsTemp[2];
            }
        }
        _domainUrl = urlToReturn;
    } else {
        urlToReturn = _domainUrl;
    }
    if (with_protocol) return protocol + "://" + urlToReturn; else return urlToReturn;
}

/**Returns the page url without the protocol (https, http, ftp, ...)!*/
function getPageUrl(url, with_protocol = true) {
    forgetOtherAddresses(url);
    let urlToReturn = "";
    let protocol = getTheProtocol(url);
    if (url.includes(":")) {
        let urlParts = url.split(":");
        urlToReturn = urlParts[1];
    }
    if (_pageUrl === undefined) {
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

        _pageUrl = urlToReturn;
    } else {
        urlToReturn = _pageUrl;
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
    if (isExtensionPageUrl(url)) return false;
    let blocked = ["chrome://", "about:", "edge://", "brave://", "opera://", "vivaldi://", "view-source:", "devtools://", "https://chrome.google.com/", "https://chromewebstore.google.com/", "https://microsoftedge.microsoft.com/"];
    for (let p of blocked) if (url.startsWith(p)) return false;
    return true;
}

// true when an executeScript error is the expected "no access to this page" case
function isExpectedInjectionError(error) {
    let msg = (error && error.message) ? error.message : String(error);
    return msg.indexOf("Cannot access") !== -1 || msg.indexOf("host permission") !== -1 || msg.indexOf("Missing host permission") !== -1 || msg.indexOf("cannot be scripted") !== -1 || msg.indexOf("showing error page") !== -1 || msg.indexOf("No tab with id") !== -1 || msg.indexOf("No window with id") !== -1 || msg.indexOf("is not a valid URL") !== -1;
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
    forgetOtherAddresses(url);
    let urlToReturn = "";
    if (url.includes(":")) {
        let urlParts = url.split(":");
        urlToReturn = urlParts[1];
    }

    let urlsToReturn = [];
    if (_allPossibleUrls === undefined) {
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
        _allPossibleUrls = urlsToReturn;
    } else {
        urlsToReturn = _allPossibleUrls;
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

/**
 * One text in the language of the interface: here the catalogues aren't loaded
 */
async function readString(key) {
    for (const language of [languageToUse, "en"]) {
        const answer = await fetch(browser.runtime.getURL("js/languages/" + LANGUAGE_FOLDERS[language] + "/strings.js"));
        const found = (await answer.text()).match(new RegExp("[\"']" + key + "[\"']: (\"(?:[^\"\\\\]|\\\\.)*\")"));
        if (found !== null) return JSON.parse(found[1]);
    }
    return "Notefox";
}

async function updateContextMenu(enabled) {
    //not available in Safari on the iPhone and on the iPad
    if (chrome.contextMenus === undefined) return;
    const title = enabled ? await readString("context-menu-title").catch(() => "Notefox") : "";
    await chrome.contextMenus.removeAll();
    if (enabled) chrome.contextMenus.create({id: CONTEXT_MENU_ID, title: title, contexts: ["selection"]});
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

if (chrome.contextMenus !== undefined) chrome.contextMenus.onClicked.addListener(async (info, tab) => {
    if (info.menuItemId !== CONTEXT_MENU_ID) return;
    if (!(await isUnlocked())) return;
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

            let multipleNotesEnabled = s["multiple-notes-per-type"] === true || s["multiple-notes-per-type"] === "yes";
            migrateWebsites(ws);
            let now = getChangeDate(ws[urlKey]);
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


