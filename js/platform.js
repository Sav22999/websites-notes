/**
 * The differences between the browsers, in one place: the rest of the code asks for a behaviour
 * ("save this file", "can I work on this page?") without knowing where it is running.
 * Safari has its own version of this file, with the same names.
 */

//Chrome and Edge only know "chrome"
if (typeof browser === "undefined") globalThis.browser = chrome;

const IS_SAFARI = false;
const IS_SAFARI_TOUCH = false;
//written in the exported files and, when somebody has chosen to send them, in the statistics
const webBrowserUsed = browser.runtime.getURL("").startsWith("moz-extension:") ? "firefox" : navigator.userAgent.includes("Edg/") ? "edge" : "chrome";

/**
 * The pages of the extensions, where no script can be injected
 */
function isExtensionPageUrl(url) {
    if (typeof url !== "string") return false;
    return ["moz-extension://", "chrome-extension://", "extension://", "safari-web-extension://"].some((prefix) => url.startsWith(prefix));
}

/**
 * The permission needed to work on a page
 * @returns {{origins: string[]}|null} null when no permission can be asked for that page
 */
function getPagePermission(url) {
    return {origins: ["<all_urls>"]};
}

function hasPagePermission(url) {
    const permission = getPagePermission(url);
    if (permission === null) return Promise.resolve(false);
    return browser.permissions.contains(permission).catch(() => false);
}

/**
 * NB: it must be called directly by a user action (e.g. onclick)
 */
function requestPagePermission(url) {
    const permission = getPagePermission(url);
    if (permission === null) return Promise.resolve(false);
    return browser.permissions.request(permission).catch(() => false);
}

/**
 * The server of Notefox: account, telemetry and error logs
 */
const SERVER_PERMISSION = {origins: ["https://*.notefox.eu/*"]};

function hasServerPermission() {
    return browser.permissions.contains(SERVER_PERMISSION).catch(() => false);
}

/**
 * NB: it must be called directly by a user action (e.g. onclick)
 */
function requestServerPermission() {
    return browser.permissions.request(SERVER_PERMISSION).catch(() => false);
}

/**
 * To read the address where SavAccount comes back to: here the permission "tabs" is enough
 */
function requestSavAccountPermission() {
    return Promise.resolve(true);
}

/**
 * Run a function in a page. It can't use anything which is outside of it: only its arguments.
 * @returns {Promise<any>} what the function returns
 */
async function runInPage(tabId, func, ...args) {
    const results = browser.scripting !== undefined && browser.scripting.executeScript !== undefined
        ? await browser.scripting.executeScript({target: {tabId: tabId}, func: func, args: args})
        : await browser.tabs.executeScript(tabId, {code: "(" + func + ")(..." + JSON.stringify(args) + ")"});
    const result = Array.isArray(results) ? results[0] : undefined;
    return browser.scripting !== undefined && result ? result.result : result;
}

/**
 * Add styles and scripts of the add-on to a page, in this order. The styles win over the ones of
 * the page and don't depend on what the page allows.
 */
async function addFilesToPage(tabId, styles, scripts) {
    if (browser.scripting !== undefined && browser.scripting.executeScript !== undefined) {
        if (styles.length > 0) await browser.scripting.insertCSS({target: {tabId: tabId}, files: styles, origin: "USER"});
        if (scripts.length > 0) await browser.scripting.executeScript({target: {tabId: tabId}, files: scripts});
        return;
    }
    for (const file of styles) await browser.tabs.insertCSS(tabId, {file: "/" + file, cssOrigin: "user"});
    for (const file of scripts) {
        try {
            await browser.tabs.executeScript(tabId, {file: "/" + file});
        } catch (e) {
            //only some of the files were there: the ones which are already in the page don't run again
            if (!/redeclaration/i.test(e.message)) throw e;
        }
    }
}

/**
 * The visible text of a page
 * @returns {Promise<string>}
 */
async function getPageText(tabId) {
    const text = await runInPage(tabId, () => document.body.innerText);
    return typeof text === "string" ? text : "";
}

/**
 * Save a text file on the device.
 * @returns {Promise<boolean>} false when it hasn't been saved
 */
async function saveTextFile(text, filename, mime = "application/json") {
    const link = document.createElement("a");
    link.href = URL.createObjectURL(new Blob([text], {type: mime}));
    link.download = filename;
    document.body.append(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(link.href), 60000);
    return true;
}

/**
 * The shortcuts can be changed from the settings of Notefox only in Firefox, the other
 * browsers have their own page
 */
function canChangeShortcuts() {
    return browser.commands !== undefined && typeof browser.commands.update === "function";
}

/**
 * True when the page is open in the sidebar of the browser
 */
function isOpenInSidebar() {
    if (browser.extension === undefined || typeof browser.extension.getViews !== "function") return false;
    if (browser.sidebarAction === undefined) return false;
    return browser.extension.getViews({type: "sidebar"}).includes(window);
}

/**
 * Only the Safari extension needs a subscription: here everything starts at once
 */
function isUnlocked() {
    return Promise.resolve(true);
}

function whenUnlocked(start) {
    start();
}
