/**
 * The differences between the browsers, in one place: the rest of the code asks for a behaviour
 * ("save this file", "can I work on this page?") without knowing where it is running.
 * Safari has its own version of this file, with the same names.
 */

const IS_SAFARI = false;
const IS_SAFARI_TOUCH = false;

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
 * The visible text of a page
 * @returns {Promise<string>}
 */
async function getPageText(tabId) {
    if (browser.scripting !== undefined && browser.scripting.executeScript !== undefined) {
        const results = await browser.scripting.executeScript({target: {tabId: tabId}, func: () => document.body.innerText});
        return results && results[0] && typeof results[0].result === "string" ? results[0].result : "";
    }
    const results = await browser.tabs.executeScript(tabId, {code: "document.body.innerText"});
    return results && typeof results[0] === "string" ? results[0] : "";
}

/**
 * Save a text file on the device.
 * NB: it must be called directly by a user action, because it can ask for the permission
 * @returns {Promise<boolean>} false when the person hasn't given the permission
 */
async function saveTextFile(text, filename, mime = "application/json") {
    if (!(await browser.permissions.request({permissions: ["downloads"]}).catch(() => false))) return false;
    const url = URL.createObjectURL(new Blob([text], {type: mime}));
    await browser.downloads.download({url: url, filename: filename, saveAs: false});
    setTimeout(() => URL.revokeObjectURL(url), 60000);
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
