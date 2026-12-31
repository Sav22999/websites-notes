/**
 * Safari's version of js/platform.js, with the same names: the build puts it in its place
 * (safari/scripts/copy-web-extension.sh). It is loaded before every other script: in the pages of
 * the extension, in the background, and in the websites where there is a sticky note.
 */

const IS_SAFARI = true;
const webBrowserUsed = "safari";

//iPhone and iPad (the iPad presents itself as a Mac, but no Mac has a touch screen)
const IS_SAFARI_TOUCH = typeof navigator !== "undefined" && navigator.maxTouchPoints > 0;

//the background: js/license.js is not in the common list of its scripts
if (typeof importScripts === "function") importScripts("license.js");

//false in the background and in the websites
const IS_EXTENSION_PAGE = typeof document !== "undefined" && location.protocol === "safari-web-extension:";

//classes used by css/safari.css
if (IS_EXTENSION_PAGE) {
    document.documentElement.classList.add("safari");
    if (IS_SAFARI_TOUCH) {
        document.documentElement.classList.add("safari-touch");
        //on the iPhone the popup is a sheet with its own size, on the iPad a popover that takes the size of its content
        const isPopover = !/iPhone|iPod/.test(navigator.userAgent);
        if (isPopover) document.documentElement.classList.add("safari-popover");
        //"All notes" and the settings are drawn at 80%: too small to be touched, and Safari would
        //zoom the page every time a text field gets the focus.
        //The popover opens narrower than its content: without the last two values Safari makes the text smaller to fit
        const viewport = document.querySelector("meta[name=viewport]");
        if (viewport !== null) viewport.content = "width=device-width, initial-scale=1, viewport-fit=cover" + (isPopover ? ", minimum-scale=1, shrink-to-fit=no" : "");
    }
}

/**
 * Japanese, Chinese and Korean: the Enter which confirms a word reaches the page after the word is confirmed, with
 * "isComposing" already false. Only the old code 229 tells it apart. Nobody else has to see it, otherwise it would add
 * a half-written label or term, or close the window
 */
if (IS_EXTENSION_PAGE) window.addEventListener("keydown", (event) => {
    if (event.key === "Enter" && event.keyCode === 229) event.stopImmediatePropagation();
}, true);

//older versions of Safari: where a dragged text is dropped, with another name
if (typeof document !== "undefined" && !document.caretPositionFromPoint && document.caretRangeFromPoint) {
    document.caretPositionFromPoint = (x, y) => {
        const range = document.caretRangeFromPoint(x, y);
        return range === null ? null : {offsetNode: range.startContainer, offset: range.startOffset};
    };
}

/**
 * The pages of the extension itself, where no script can be injected
 * @param url {string|undefined}
 * @returns {boolean}
 */
function isExtensionPageUrl(url) {
    if (typeof url !== "string") return false;
    return ["chrome-extension://", "moz-extension://", "safari-web-extension://"].some((prefix) => url.startsWith(prefix));
}

/**
 * The permission needed to work on a page. Safari lets people allow the single
 * websites, so there only the website of the page is asked, never all of them.
 * @param url {string|undefined} - the address of the page
 * @returns {{origins: string[]}|null} null when no permission can be asked for that page
 */
function getPagePermission(url) {
    try {
        const address = new URL(url);
        if (address.protocol !== "http:" && address.protocol !== "https:") return null;
        return {origins: [address.protocol + "//" + address.hostname + "/*"]};
    } catch (e) {
        return null;
    }
}

/**
 * @param url {string|undefined} - the address of the page
 * @returns {Promise<boolean>}
 */
function hasPagePermission(url) {
    const permission = getPagePermission(url);
    if (permission === null) return Promise.resolve(false);
    return chrome.permissions.contains(permission).catch(() => false);
}

/**
 * NB: it must be called directly by a user action (e.g. onclick)
 * @param url {string|undefined} - the address of the page
 * @returns {Promise<boolean>}
 */
function requestPagePermission(url) {
    const permission = getPagePermission(url);
    if (permission === null) return Promise.resolve(false);
    return chrome.permissions.request(permission);
}

/**
 * The server of Notefox. In Safari it needs no permission: its API accepts the requests of the
 * extension, and a question about notefox.eu would only confuse. What is sent is chosen in the settings.
 */
function hasServerPermission() {
    return Promise.resolve(true);
}

function requestServerPermission() {
    return Promise.resolve(true);
}

/**
 * Safari hides the address of a tab until the website is allowed (see js/inject/savaccount-return.js)
 * NB: it must be called directly by a user action (e.g. onclick)
 */
function requestSavAccountPermission() {
    return chrome.permissions.request({origins: ["https://*.notefox.eu/*"]}).catch(() => false);
}

/**
 * Save a text file on the device.
 *
 * Safari has no downloads API: on the iPhone and on the iPad the file goes through
 * the share sheet ("Save to Files", AirDrop, Mail...), on the Mac through a link.
 * NB: it must be called directly by a user action, otherwise the share sheet is refused
 * @param text {string}
 * @param filename {string}
 * @param mime {string}
 * @returns {Promise<boolean>} false when the person closed the share sheet
 */
async function saveTextFile(text, filename, mime = "application/json") {
    if (IS_SAFARI_TOUCH && typeof navigator.canShare === "function") {
        const file = new File([text], filename, {type: mime});
        if (navigator.canShare({files: [file]})) {
            try {
                await navigator.share({files: [file]});
                return true;
            } catch (e) {
                if (e.name === "AbortError") return false;
                console.error("[platform.js::saveTextFile] ", e);
                //the share sheet is not available here: try with the link
            }
        }
    }

    const url = URL.createObjectURL(new Blob([text], {type: mime}));
    const link = document.createElement("a");
    link.href = url;
    link.download = filename;
    document.body.appendChild(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 10000);
    return true;
}

/**
 * Run a function in a page. It can't use anything which is outside of it: only its arguments.
 * @returns {Promise<any>} what the function returns
 */
async function runInPage(tabId, func, ...args) {
    const results = await chrome.scripting.executeScript({target: {tabId: tabId}, func: func, args: args});
    return results && results[0] ? results[0].result : undefined;
}

/**
 * Add styles and scripts of the extension to a page, in this order
 */
async function addFilesToPage(tabId, styles, scripts) {
    if (styles.length > 0) await chrome.scripting.insertCSS({target: {tabId: tabId}, files: styles, origin: "USER"});
    if (scripts.length > 0) await chrome.scripting.executeScript({target: {tabId: tabId}, files: scripts});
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
 * The extension declares no shortcuts in Safari
 */
function canChangeShortcuts() {
    return false;
}

function isOpenInSidebar() {
    return false;
}

/**
 * Safari: a storage read that starts right after a write, without waiting for its end, still
 * gives the old data (in Chrome and Firefox the new one). The code often does it, for example
 * saveNotes() after changeTagColour(), and the change got lost: here the reads wait for the
 * writes of the same page that are still running.
 */
const ordered_storage_areas = []; //keeps the changed objects alive

function keepStorageOrder() {
    [chrome.storage.local, chrome.storage.sync].forEach((area) => {
        const writes = new Set();
        ["set", "remove", "clear"].forEach((name) => {
            const original = area[name].bind(area);
            area[name] = function (...parameters) {
                let ended;
                const write = new Promise((resolve) => ended = resolve);
                writes.add(write);
                write.then(() => writes.delete(write));

                const callback = parameters[parameters.length - 1];
                if (typeof callback === "function") {
                    parameters[parameters.length - 1] = function (...results) {
                        ended();
                        callback(...results);
                    };
                    return original(...parameters);
                }
                const result = original(...parameters);
                result.then(ended, ended);
                return result;
            };
        });
        const get = area.get.bind(area);
        area.get = function (...parameters) {
            if (writes.size === 0) return get(...parameters);
            const result = Promise.all(writes).then(() => get(...parameters));
            return typeof parameters[parameters.length - 1] === "function" ? undefined : result;
        };
        ordered_storage_areas.push(area);
    });
}

keepStorageOrder();

/**
 * iPhone and iPad: the keyboard covers the page without making it smaller. The height that is
 * really visible goes in a CSS variable, so the popup keeps its buttons above the keyboard; here and
 * in "All notes" the classes say how much room is left for who is writing.
 */
function followVisibleHeight() {
    if (!IS_SAFARI_TOUCH || !window.visualViewport) return;
    const isPopup = location.pathname === "/popup.html";
    let height_without_keyboard = 0;
    const update = function () {
        const height = Math.round(window.visualViewport.height);
        const active = document.activeElement;
        const isEditing = active !== null && (active.isContentEditable || active.matches("textarea, input:not([type=button], [type=submit], [type=checkbox], [type=radio], [type=range], [type=color])"));
        if (!isEditing || height > height_without_keyboard) height_without_keyboard = height;
        document.documentElement.style.setProperty("--visible-height", height + "px");
        //what isn't seen above it and under it, from the start of the window: what is fixed is placed from there
        const above = Math.max(0, Math.round(window.visualViewport.offsetTop));
        document.documentElement.style.setProperty("--hidden-above", above + "px");
        document.documentElement.style.setProperty("--hidden-below", Math.max(0, window.innerHeight - above - height) + "px");
        //a class and not a media query: in the popup Safari checks "max-height" against the size it had when it opened
        document.documentElement.classList.toggle("low-popup", isPopup && height <= 460);
        //the sheet grows when the keyboard appears, so the height alone may not change: when there is little room
        //whoever is writing needs it for the note anyway
        document.documentElement.classList.toggle("keyboard-open", isEditing && (height < height_without_keyboard - 120 || height < 480));
        //the iPhone on its side: two or three lines are left above the keyboard
        document.documentElement.classList.toggle("little-room", isEditing && height < 200);
        //to show the cursor Safari also scrolls the page, that in the popup always fits
        if (isPopup && window.scrollY !== 0) window.scrollTo(0, 0);
        //a dialog gets lower with the keyboard, and its text scrolls: the field which is being written stays in sight
        const scroller = isEditing ? active.closest(".ui-dialog-body") : null;
        if (scroller !== null) {
            const field = active.getBoundingClientRect(), room = scroller.getBoundingClientRect();
            if (field.bottom > room.bottom - 6) scroller.scrollTop += field.bottom - room.bottom + 6;
            else if (field.top < room.top + 6) scroller.scrollTop -= room.top + 6 - field.top;
        }
    };
    window.visualViewport.addEventListener("resize", update);
    window.visualViewport.addEventListener("scroll", update);
    //the bar above the keyboard can appear later, without an event
    let check = 0;
    document.addEventListener("focusin", () => {
        setTimeout(update, 50);
        clearInterval(check);
        check = setInterval(() => {
            if (Math.round(window.visualViewport.height) + "px" !== document.documentElement.style.getPropertyValue("--visible-height")) window.visualViewport.dispatchEvent(new Event("resize"));
        }, 400);
    });
    document.addEventListener("focusout", () => {
        setTimeout(update, 50);
        clearInterval(check);
    });
    update();
}

/**
 * Safari: tell the background that the popup is open, so that it syncs when it is closed
 * (see syncAfterChanges() in js/background.js). Safari closes a port that is silent for 2 minutes.
 */
function keepPopupPort() {
    const port = chrome.runtime.connect({name: "popup"});
    const ping = setInterval(() => port.postMessage({"popup": true}), 60 * 1000);
    port.onDisconnect.addListener(() => {
        clearInterval(ping);
        setTimeout(keepPopupPort, 500);
    });
}

/**
 * browser.i18n.getUILanguage() in Safari only knows the languages of the app ("en-IT" on an Italian
 * device): pickLanguage() (js/languages.js) needs the one of the person.
 */
const i18n_area = chrome.i18n; //keeps the changed object alive
i18n_area.getUILanguage = () => navigator.language;

/**
 * The first time a page is opened, Safari can keep the places of the words as they were with the
 * provisional font: a highlighted text then covers the word before it. Measure the text again
 * when a font is there: a spacing which changes nothing is enough, and the focus stays where it is.
 * Safari doesn't send "loadingdone", so every font is awaited on its own (it doesn't start its loading)
 */
function measureTextWithFonts() {
    const measure = () => {
        const root = document.documentElement;
        root.style.letterSpacing = "0.01px";
        root.getBoundingClientRect();
        root.style.letterSpacing = "";
    };
    document.fonts.forEach((font) => font.loaded.then(measure, () => {
    }));
}

if (IS_EXTENSION_PAGE) document.addEventListener("DOMContentLoaded", measureTextWithFonts);
if (IS_EXTENSION_PAGE && ["/popup.html", "/all-notes/index.html"].includes(location.pathname)) followVisibleHeight();
if (IS_EXTENSION_PAGE && location.pathname === "/popup.html") keepPopupPort();
