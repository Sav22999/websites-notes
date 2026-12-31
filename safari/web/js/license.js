/**
 * The extension is sold inside its app on the App Store, and works only
 * while the subscription (or its free trial) is active. The app is the only place
 * where something can be bought: here there is just a neutral notice, without prices.
 *
 * On the other browsers Notefox is free: there js/platform.js has its own isUnlocked() and
 * whenUnlocked(), which never wait. This file is loaded after Safari's js/platform.js, both in
 * the pages and in the background.
 */

const LICENSE_CACHE_KEY = "safari-license";
//in the background the app is asked again at most once a minute
const LICENSE_CHECK_INTERVAL = 60 * 1000;
//if the app does not answer, the last answer is trusted for a while (never after the expiry date)
const LICENSE_OFFLINE_GRACE = 3 * 24 * 60 * 60 * 1000;

//only here, because no other browser needs them
const LICENSE_TEXTS = {
    en: {open: "Open the {{app}} app to continue", saved: "Your notes are still saved here.", export: "Export my notes"},
    it: {open: "Apri l’app {{app}} per continuare", saved: "Le tue note sono ancora salvate qui.", export: "Esporta le mie note"}
};

let license_last = null; //{state, expires, app, checked}
let license_waiting = [];

/**
 * @param license {{state: string, expires: (number|null)}|null}
 * @returns {boolean}
 */
function isLicenseActive(license) {
    if (license === null || license === undefined) return false;
    //the state decides, not the date: during the billing grace period of the App Store the date is
    //already past, but the subscription is still valid (getLicense checks the date of a saved answer)
    return license.state === "active" || license.state === "trial";
}

/**
 * Ask the app (safari/Extension/SafariWebExtensionHandler.swift) for the state of the subscription
 * @param force {boolean} - do not use the answer of the last minute
 * "app" is the name of the app as the person sees it, so it is written in one place only (the app itself)
 * @returns {Promise<{state: string, expires: (number|null), app: (string|null), checked: number}>}
 */
async function getLicense(force = false) {
    if (!force && license_last !== null && Date.now() - license_last.checked < LICENSE_CHECK_INTERVAL) return license_last;

    let license = null;
    try {
        //Safari ignores the name of the application: the message always goes to the app of the extension
        const answer = await chrome.runtime.sendNativeMessage("eu.notefox.app", {type: "subscription-status"});
        if (answer && typeof answer.state === "string") {
            license = {
                state: answer.state,
                expires: typeof answer.expires === "number" ? answer.expires : null,
                app: typeof answer.app === "string" ? answer.app : null,
                checked: Date.now()
            };
            chrome.storage.local.set({[LICENSE_CACHE_KEY]: license});
        }
    } catch (e) {
        console.error("[license.js::getLicense] ", e);
    }

    if (license === null) {
        const saved = (await chrome.storage.local.get(LICENSE_CACHE_KEY))[LICENSE_CACHE_KEY];
        const isTooOld = !saved || Date.now() - saved.checked > LICENSE_OFFLINE_GRACE || (typeof saved.expires === "number" && saved.expires < Date.now());
        if (isTooOld) return {state: "unknown", expires: null, app: null, checked: 0};
        license = saved;
    }

    license_last = license;
    if (isLicenseActive(license)) {
        const waiting = license_waiting;
        license_waiting = [];
        waiting.forEach((callback) => callback());
    }
    return license;
}

/**
 * @returns {Promise<boolean>}
 */
async function isUnlocked(force = false) {
    return isLicenseActive(await getLicense(force));
}

/**
 * Run a function as soon as the extension is unlocked.
 * In a page, the notice takes the place of the content until then.
 * @param callback {function}
 */
function whenUnlocked(callback) {
    const isPage = typeof document !== "undefined";
    if (isPage) document.documentElement.classList.add("license-checking");
    license_waiting.push(callback);
    getLicense(isPage).then((license) => {
        if (!isPage) return;
        document.documentElement.classList.remove("license-checking");
        chrome.runtime.sendMessage({"license-checked": true}).catch(() => {
        });
        if (!isLicenseActive(license)) showLicenseNotice(license);
    });
}

/**
 * The notice shown instead of the popup, of "All notes" and of the settings
 */
async function showLicenseNotice(license) {
    if (document.getElementById("license-notice") !== null) return;
    document.documentElement.classList.add("license-locked");

    const text = LICENSE_TEXTS[navigator.language.startsWith("it") ? "it" : "en"];

    const notice = document.createElement("div");
    notice.id = "license-notice";
    const box = document.createElement("div");
    box.id = "license-notice-box";
    const icon = document.createElement("img");
    icon.src = chrome.runtime.getURL("img/icon.svg");
    icon.alt = "";
    const title = document.createElement("h1");
    title.textContent = text.open.replaceAll("{{app}}", license.app || "Notefox");
    box.append(icon, title);
    notice.append(box);
    document.body.append(notice);

    //the notes of the person are never held back: they can always be exported
    const backup = await buildLicenseBackup();
    if (backup !== null) {
        const detail = document.createElement("p");
        detail.textContent = text.saved;
        const button = document.createElement("button");
        button.type = "button";
        button.id = "license-export-button";
        button.textContent = text.export;
        button.onclick = function () {
            saveTextFile(backup.text, backup.filename).catch((e) => console.error("[license.js::export] ", e));
        };
        box.append(detail, button);
    }

    //back from the app: check again
    const recheck = async () => {
        if (document.visibilityState === "visible" && await isUnlocked(true)) location.reload();
    };
    document.addEventListener("visibilitychange", recheck);
    window.addEventListener("focus", recheck);
}

/**
 * The same file of "Export all notes" (js/settings.js): it can be imported on every browser
 * @returns {Promise<{text: string, filename: string}|null>} null when there are no notes
 */
async function buildLicenseBackup() {
    const data = await chrome.storage.local.get(["websites", "websites-archive", "labels-registry", "settings", "sticky-notes-coords", "sticky-notes-sizes", "sticky-notes-opacity", "last-update"]);
    const websites = data["websites"] || {};
    const archive = data["websites-archive"] || {};
    if (Object.keys(websites).length === 0 && Object.keys(archive).length === 0) return null;

    const manifest = chrome.runtime.getManifest();
    const now = new Date();
    const two = (number) => String(number).padStart(2, "0");
    const day = [now.getFullYear(), two(now.getMonth() + 1), two(now.getDate())];
    const backup = {
        "notefox": {"version": manifest.version, "author": manifest.author, "manifest_version": manifest.manifest_version, "os": "?", "browser": "safari"},
        "settings": data["settings"] || {},
        "websites": websites,
        "websites-archive": archive,
        "labels-registry": data["labels-registry"],
        "sticky-notes": {
            "coords": data["sticky-notes-coords"] || {x: "20px", y: "20px"},
            "sizes": data["sticky-notes-sizes"] || {w: "300px", h: "300px"},
            "opacity": data["sticky-notes-opacity"] || {value: 0.7}
        },
        "storage": "local",
        "last-update": data["last-update"] || day.join("-") + " " + [two(now.getHours()), two(now.getMinutes()), two(now.getSeconds())].join(":"),
        "attachments": typeof getAttachmentImages === "function" ? await getAttachmentImages(collectAttachmentIds(websites, archive)) : {}
    };
    return {text: JSON.stringify(backup), filename: "notefox_" + manifest.version + "_" + day.join("_") + "_" + Date.now() + ".json"};
}
