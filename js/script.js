/**
 * The popup (which is also the sidebar): the note of the open page, of its site or of all the
 * sites. The formats of the text are in js/note-editor.js, the screenshots in js/popup-attachments.js
 */

var websites_json = {};
var settings_json = {};

var advanced_managing = true;

var currentUrl = []; //[global, domain, page, other]

var selected_tab = 2; //{0: global | 1:domain | 2:page | 3:other}
var opened_by = -1;
var current_note_index = 0;

//urls WITHOUT the protocol! e.g. addons.mozilla.org
var urls_unsupported_by_sticky_notes = ["addons.mozilla.org"];//TODO!MANUAL change this manually in case of new unsupported urls
var stickyNotesSupported = true;

const all_strings = strings[languageToUse];
const linkAcceptPrivacy = "/privacy/index.html";

const POPUP_MIN_WIDTH = 336;

let _domainUrl = undefined
let _pageUrl = undefined
let _globalUrl = undefined
let _allPossibleUrls = undefined
const MAX_COMBINATIONS = 20;
const MAX_PARAMETERS = 5;

let sync_local = browser.storage.local;
let active_tab_url = undefined; //the whole address of the page the popup is about
let editor = null;
//the note removed because its text has been emptied: writing again brings it back
let emptied_note = null;

checkTheme();
checkOperatingSystem();

function byId(id) {
    return document.getElementById(id);
}

function loaded() {
    browser.storage.sync.get("privacy").then(result => {
        if (result.privacy === undefined) {
            //not accepted privacy policy -> open 'privacy' page
            browser.tabs.create({url: linkAcceptPrivacy});
            window.close();
        }
    });
    createPopup();
    loadSettings();
    checkTimesOpened();
    browser.runtime.onMessage.addListener((message) => {
        if (message["sync_update"] !== undefined && message["sync_update"]) refreshFromStorage();
        if (message["popup-refresh-info"] !== undefined && message["popup-refresh-info"]) {
            //another tab, or another page: only the sidebar is still open
            checkTheme();
            loadSettings();
        }
        if (message["check-user--expired"] !== undefined && message["check-user--expired"]) loginExpired();
        if (message["check-user--exception"] !== undefined && message["check-user--exception"]) notefoxServerError();
    });
    listenerShortcuts();
    browser.runtime.sendMessage({"check-user": true}).catch(() => {
    });
}

/**
 * The parts of the popup which are always the same
 */
function createPopup() {
    document.documentElement.lang = languageToUse;
    if (languageToUse === "ar") document.documentElement.dir = "rtl";
    if (isOpenInSidebar()) document.documentElement.classList.add("opened-as-sidebar");
    if (/android|iphone|kindle|ipad/i.test(navigator.userAgent)) document.documentElement.classList.add("mobile");

    byId("tabs-section").setAttribute("aria-label", getString("note-scope-label"));
    ["global", "domain", "page"].forEach((name, index) => {
        const button = byId(name + "-button");
        button.textContent = getString(name + "-label");
        button.onclick = () => {
            setTab(index);
            focusNotes();
            sendTelemetry("select-" + name, "script.js", null, currentUrl[index]);
        };
    });
    const other = byId("tab-other-button");
    other.append(uiIcon("more", 18));
    other.title = getString("other-addresses-label");
    other.setAttribute("aria-label", other.title);
    other.onclick = () => {
        toggleOtherAddresses();
        sendTelemetry("tab-other-button");
    };

    byId("all-notes-section").append(
        uiButton(getString("all-notes-title"), {kind: "", icon: "all-notes", id: "all-notes-button-grid", onclick: () => openPage("./all-notes/index.html", "open-all-notes")}),
        uiIconButton("settings", getString("settings-button"), {filled: true, id: "settings-button", size: 19, onclick: () => openPage("./settings/index.html", "open-settings")}));

    byId("note-foot").append(
        uiIconButton("pin", getString("show-as-sticky-button"), {id: "open-sticky-button", onclick: openStickyFromButton}),
        uiIconButton("trash", getString("delete-note-button"), {id: "delete-note-button", onclick: deleteCurrentNote}));

    const notes = byId("notes");
    const title = byId("title-notes");
    notes.setAttribute("aria-label", getString("note-text-label"));
    notes.dataset.placeholder = getString("notes-placeholder");
    title.placeholder = getString("title-notes-placeholder");
    title.setAttribute("aria-label", getString("note-title-label"));
    title.oninput = () => saveNotes();
    title.onkeydown = (event) => {
        if (event.key === "Enter" && !event.isComposing) {
            event.preventDefault();
            editor.focusEnd();
        }
    };

    editor = createNoteEditor(notes, {
        bar: byId("format-buttons"),
        settings: () => settings_json,
        onchange: () => {
            updateEditorState();
            saveNotes();
        },
        onspellcheck: (on) => changeSettings({"spellcheck-detection": on}),
        telemetry: sendTelemetry
    });
    listenResize();
}

function openPage(url, telemetry) {
    browser.tabs.create({url: url});
    sendTelemetry(telemetry);
    if (!document.documentElement.classList.contains("opened-as-sidebar")) window.close();
}

function sendTelemetry(action, context = "script.js", other = null, url = undefined) {
    onTelemetry(action, context, url === undefined ? currentUrl[selected_tab] : url, currentOS, other);
}

/* ---------- Settings ---------- */

function loadSettings() {
    return sync_local.get("settings").then((value) => {
        settings_json = getSettingsWithDefaults(value["settings"]);
        advanced_managing = isSettingOn(settings_json, "advanced-managing", true);
        applySettings();
        return continueLoaded();
    }).catch((e) => {
        console.error("P3)) " + e);
        onError("script.js::loadSettings", e.message, _pageUrl);
    });
}

function getSettingsWithDefaults(saved) {
    const settings = Object.assign({
        "open-default": "page",
        "open-first-available-note": true,
        "consider-parameters": false,
        "consider-sections": false,
        "html-text-formatting": true,
        "disable-word-wrap": false,
        "spellcheck-detection": false,
        "open-links-only-with-ctrl": true,
        "check-with-all-supported-protocols": false,
        "show-title-textbox": false,
        "notes-background-follow-tag-colour": false,
        "allow-resize-popup": false,
        "multiple-notes-per-type": false,
        "font-family": "Merienda",
        "text-size": "standard"
    }, saved);
    settings["open-notes-priority"] = normalizeOpenNotesPriority(settings);
    if (!supportedFontFamily.includes(settings["font-family"])) settings["font-family"] = "Merienda";
    if (!supportedTextSize.includes(settings["text-size"])) settings["text-size"] = "standard";
    return settings;
}

/**
 * Only the changed values are written: the defaults stay out of the saved settings
 */
async function changeSettings(changes) {
    Object.assign(settings_json, changes);
    const result = await sync_local.get("settings");
    await sync_local.set({"settings": Object.assign({}, result["settings"], changes), "last-update": getDate()});
    sendMessageUpdateToBackground();
}

function applySettings() {
    const root = document.documentElement;
    root.style.setProperty("--note-font", `"${settings_json["font-family"]}"`);
    const notes = byId("notes");
    notes.style.fontSize = `calc(16px * ${parseFloat(textSizeValues[settings_json["text-size"]])})`;
    notes.classList.toggle("ui-word-wrap-off", isSettingOn(settings_json, "disable-word-wrap", false));
    editor.renderBar();

    const resizable = isSettingOn(settings_json, "allow-resize-popup", false);
    byId("resize-popup").hidden = !resizable || root.classList.contains("opened-as-sidebar");
    const width = parseInt(settings_json["allow-resize-popup--width"], 10);
    byId("popup-content").style.width = resizable && width > POPUP_MIN_WIDTH ? width + "px" : "";
}

function listenResize() {
    const handle = byId("resize-popup");
    const popup = byId("popup-content");
    handle.title = getString("resize-label");
    handle.onpointerdown = (event) => {
        event.preventDefault();
        handle.setPointerCapture(event.pointerId);
        const start = event.screenX;
        const initial = popup.offsetWidth;
        const direction = document.documentElement.dir === "rtl" ? -1 : 1;
        handle.onpointermove = (move) => {
            const width = initial + (move.screenX - start) * direction;
            popup.style.width = Math.max(POPUP_MIN_WIDTH, Math.min(width, window.screen.width / 2, 784)) + "px";
        };
        handle.onpointerup = () => {
            handle.onpointermove = null;
            handle.onpointerup = null;
            changeSettings({"allow-resize-popup--width": popup.style.width});
        };
    };
}

/* ---------- Open ---------- */

async function continueLoaded() {
    const [activeTab] = await browser.tabs.query({active: true, currentWindow: true});
    const result = await sync_local.get(["websites", "opened-by-shortcut"]);
    websites_json = result["websites"] || {};
    migrateWebsites(websites_json);
    const shortcut = {"global": 0, "domain": 1, "page": 2}[result["opened-by-shortcut"]];
    if (shortcut !== undefined) opened_by = shortcut;
    if (result["opened-by-shortcut"] !== "default") sync_local.set({"opened-by-shortcut": "default"});

    _domainUrl = _pageUrl = _globalUrl = _allPossibleUrls = undefined;
    active_tab_url = activeTab !== undefined ? activeTab.url : undefined;
    setUrl(active_tab_url || "about:blank");
    openFirstTab();
    byId("popup-content").classList.remove("loading");
    focusNotes();
}

/**
 * The tab to show first: the one of the shortcut, or the first one with a note
 */
function openFirstTab() {
    const url = active_tab_url || "about:blank";
    const otherUrls = advanced_managing ? getAllOtherPossibleUrls(url) : [];
    const hasNotes = (address) => address !== "" && entryHasAnyNotes(websites_json[getUrlWithSupportedProtocol(address, websites_json)]);
    const matched = otherUrls.map((path) => currentUrl[1] + path).filter(hasNotes);
    const tab = resolvePopupTabIndex({
        opened_by: opened_by,
        settings: settings_json,
        isUrlSupportedForTab: isUrlSupported(url),
        canUseSubdomain: otherUrls.length > 0,
        check_for_global: hasNotes(currentUrl[0]),
        check_for_domain: hasNotes(currentUrl[1]),
        check_for_page: hasNotes(currentUrl[2]),
        check_for_subdomains: matched.length > 0
    });
    if (tab === 3 && otherUrls.length > 0) {
        //the most precise address which has a note
        currentUrl[3] = matched.length > 0 ? matched[matched.length - 1] : currentUrl[1] + otherUrls[0];
        setTab(3);
        if (matched.length === 0) toggleOtherAddresses(true);
    } else {
        setTab(tab === 3 ? 2 : tab);
    }
}

function listenerShortcuts() {
    if (browser.commands === undefined || browser.commands.onCommand === undefined) return;
    browser.commands.onCommand.addListener((command) => {
        const tab = {"opened-by-global": 0, "opened-by-domain": 1, "opened-by-page": 2}[command];
        if (tab === undefined) return;
        setTab(tab);
        focusNotes();
        sync_local.set({"opened-by-shortcut": "default"});
    });
}

function focusNotes() {
    if (IS_SAFARI_TOUCH || uiOpenDialogs.length > 0) return;
    if (!byId("notes-section").hidden) editor.focusEnd();
}

/**
 * The notes have changed somewhere else (synchronisation, "All notes", a sticky note). Whoever
 * is writing must not lose the cursor.
 */
async function refreshFromStorage() {
    await saveQueue;
    const result = await sync_local.get("websites");
    const open = getCurrentNote();
    websites_json = result["websites"] || {};
    migrateWebsites(websites_json);
    if (!byId("notes-list-section").hidden) {
        setTab(selected_tab);
        return;
    }
    const notes = getAllNotesForUrl(currentUrl[selected_tab]);
    if (open !== undefined && open["note-id"] !== undefined) {
        const index = notes.findIndex((note) => note["note-id"] === open["note-id"]);
        if (index !== -1) current_note_index = index;
    }
    const note = getCurrentNote();
    const text = note !== undefined ? note["notes"] || "" : "";
    if (text !== byId("notes").innerHTML && !(isEditorEmpty() && text === "")) {
        const caret = document.activeElement === byId("notes") ? editor.getCaret() : null;
        editor.setContent(text);
        if (caret !== null) editor.setCaret(caret);
    }
    if (document.activeElement !== byId("title-notes")) byId("title-notes").value = note !== undefined ? note["title"] || "" : byId("title-notes").value;
    updateEditorState();
}

function checkTimesOpened() {
    sync_local.get("times-opened").then(result => {
        let times = 0;
        if (result !== undefined && result["times-opened"] !== undefined) {
            times = result["times-opened"];
            let interval_to_check = [1000, 5000, 20000, 50000, 100000, 1000000, 5000000];
            if (times > 0 && interval_to_check.includes(times + 1)) {
                browser.tabs.create({url: "https://www.notefox.eu/help/opened-times/"});
            }
        }
        times++;
        sync_local.set({"times-opened": times});
        checkDonationAlert(times);
    });
}

function checkDonationAlert(times) {
    //the App Store doesn't allow links to donations
    if (times < 1000 || IS_SAFARI) return;
    sync_local.get(["donation-popup-choice", "donation-popup-remind-date"]).then((result) => {
        const choice = result["donation-popup-choice"];
        if (choice !== undefined && !(choice === "remind" && Date.now() > result["donation-popup-remind-date"])) return;
        const number = new Intl.NumberFormat(languageToUse).format(times);
        const donate = uiButton(getString("donate-button"), {kind: "", icon: "donate", class: "nf-button--wide", onclick: () => {
            sync_local.set({"donation-popup-choice": "never"});
            browser.tabs.create({url: links["donate"]});
            dialog.close();
        }});
        const dialog = uiDialog({
            title: getString("donation-title"), width: 440, body: [getString("donation-text").replace("{{times}}", number), donate], focus: donate,
            first: {label: getString("dont-show-again-button"), kind: "plain", onclick: (opened) => {
                sync_local.set({"donation-popup-choice": "never"});
                opened.close();
            }},
            actions: [{label: getString("in-a-month-button"), onclick: (opened) => {
                sync_local.set({"donation-popup-choice": "remind", "donation-popup-remind-date": Date.now() + (30 * 24 * 60 * 60 * 1000)});
                opened.close();
            }}]
        });
    });
}

/* ---------- Addresses ---------- */

function setUrl(url) {
    currentUrl = [getGlobalUrl(), getDomainUrl(url), getPageUrl(url)];
    byId("tab-other-button").hidden = !(advanced_managing && getAllOtherPossibleUrls(url).length > 0);
}

function checkAllSupportedProtocols(url, json) {
    //Supported: http, https, moz-extension
    if (url === getGlobalUrl()) return true;

    let checkInAllSupportedProtocols = settings_json["check-with-all-supported-protocols"] === true;
    if (checkInAllSupportedProtocols) {
        if (json["http://" + getUrlWithoutProtocol(url)] !== undefined || json["https://" + getUrlWithoutProtocol(url)] !== undefined || json["moz-extension://" + getUrlWithoutProtocol(url)] !== undefined || json["extension://" + getUrlWithoutProtocol(url)] !== undefined || json["chrome-extension://" + getUrlWithoutProtocol(url)] !== undefined || json["about://" + getUrlWithoutProtocol(url)] !== undefined) return true; else return false;
    } else {
        return json[getTheProtocol(url) + "://" + getUrlWithoutProtocol(url)] !== undefined;
    }
}

function getUrlWithSupportedProtocol(url, json) {
    //Supported: http, https, moz-extension
    if (url === getGlobalUrl()) return url;

    let checkInAllSupportedProtocols = settings_json["check-with-all-supported-protocols"] === true;
    if (checkInAllSupportedProtocols) {
        if (json["http://" + getUrlWithoutProtocol(url)] !== undefined) return "http://" + getUrlWithoutProtocol(url); else if (json["https://" + getUrlWithoutProtocol(url)] !== undefined) return "https://" + getUrlWithoutProtocol(url); else if (json["moz-extension://" + getUrlWithoutProtocol(url)] !== undefined) return "moz-extension://" + getUrlWithoutProtocol(url); else if (json["extension://" + getUrlWithoutProtocol(url)] !== undefined) return "extension://" + getUrlWithoutProtocol(url); else if (json["chrome-extension://" + getUrlWithoutProtocol(url)] !== undefined) return "chrome-extension://" + getUrlWithoutProtocol(url); else if (json["about://" + getUrlWithoutProtocol(url)] !== undefined) return "about://" + getUrlWithoutProtocol(url); else return getTheProtocol(url) + "://" + getUrlWithoutProtocol(url);
    } else {
        return getTheProtocol(url) + "://" + getUrlWithoutProtocol(url);
    }
}

function getUrlWithoutProtocol(url) {
    if (url === getGlobalUrl()) return url;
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

/**
 *
 * @param url
 * @returns {*[]} Returns urls without the domain ("/a/*", "/a/b/*", ...). To get the domain, use "getDomainUrl + this"
 */
function getAllOtherPossibleUrls(url) {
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
                //console.log(urlToReturn);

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
                                //onError("script.js::getAllOtherPossibleUrls", "Too many combinations to process. Limit is " + MAX_COMBINATIONS, _pageUrl);
                            }
                        }
                    } else {
                        console.error("Too many parameters to process. Limit is " + MAX_PARAMETERS);
                        //onError("script.js::getAllOtherPossibleUrls", "Too many parameters to process. Limit is " + MAX_PARAMETERS, _pageUrl);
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

function getTheProtocol(url) {
    return url.split(":")[0];
}

/**
 * If the passed URL is a "supported url"
 * @param url Url you want to check
 * @returns {boolean} return true: the link is supported, false: the link is not supported
 */
function isUrlSupported(url) {
    let valueToReturn = false;
    switch (getTheProtocol(url)) {
        case "http":
        case "https":
        case "moz-extension":
            //the URL is supported
            valueToReturn = true;
            break;

        default:
            //this disables all unsupported website
            valueToReturn = false;//TODO!TESTING | true->for testing, false->stable release
    }
    stickyNotesSupported = valueToReturn;
    //additional checks for sticky
    //console.log(url)
    if (urls_unsupported_by_sticky_notes.includes(getDomainUrl(url).replace(getTheProtocol(url), "").replace("://", ""))) {
        stickyNotesSupported = false;
    }
    return valueToReturn;
}


/**
 * The addresses of this site which start like the open page
 */
function toggleOtherAddresses(open = undefined) {
    const panel = byId("panel-other-tabs");
    const show = open !== undefined ? open : panel.hidden;
    byId("tab-other-button").setAttribute("aria-expanded", show ? "true" : "false");
    panel.hidden = !show;
    if (!show) {
        setTab(selected_tab);
        return;
    }
    byId("notes-section").hidden = true;
    byId("notes-list-section").hidden = true;
    setPressedTab(3);
    showNoteColour("none");
    const paths = getAllOtherPossibleUrls(active_tab_url);
    const folders = paths.filter((path) => !path.includes("?"));
    const items = paths.map((path) => {
        const url = currentUrl[1] + path;
        const count = getAllNotesForUrl(url).length;
        let text = getString("address-parameters-text");
        if (!path.includes("?")) {
            const name = path.replace(/\/\*$/, "").split("/").pop();
            text = path === folders[folders.length - 1] ? getString("address-page-text") : getString("address-below-text").replace("{{name}}", name);
        }
        return {value: url, title: path, text: text, extra: count > 0 ? uiEl("span", {class: "nf-tag nf-tag--read", text: String(count), title: getString("notes-count-label")}, uiIcon("page", 12)) : null};
    });
    const choose = (url) => {
        currentUrl[3] = url;
        panel.hidden = true;
        byId("tab-other-button").setAttribute("aria-expanded", "false");
        setTab(3);
        focusNotes();
        sendTelemetry("select-subdomain", "script.js", null, url);
    };
    const choices = uiChoices({name: "other-address", items: items, value: selected_tab === 3 ? currentUrl[3] : null});
    choices.prepend(uiEl("div", {class: "other-tabs-intro"}, uiEl("strong", {text: getString("other-addresses-title")}), uiEl("span", {text: getString("other-addresses-text")})));
    //also a click on the one already chosen opens its note, while the arrows of the keyboard only move
    choices.addEventListener("click", (event) => {
        if (event.target.tagName === "INPUT" && event.detail > 0) choose(event.target.value);
    });
    choices.addEventListener("keydown", (event) => {
        if ((event.key === "Enter" || event.key === " ") && event.target.tagName === "INPUT") {
            event.preventDefault();
            choose(event.target.value);
        }
    });
    panel.replaceChildren(choices);
    (choices.querySelector("input:checked") || choices.querySelector("input")).focus();
}

/* ---------- Notes ---------- */

function getAllNotesForUrl(url) {
    let entry = websites_json[getUrlWithSupportedProtocol(url, websites_json)];
    if (!entry || !Array.isArray(entry["all-notes"])) return [];
    return entry["all-notes"];
}

function getCurrentNote() {
    if (currentUrl[selected_tab] === undefined) return undefined;
    return getAllNotesForUrl(currentUrl[selected_tab])[current_note_index];
}

function areMultipleNotesEnabled() {
    return isSettingOn(settings_json, "multiple-notes-per-type", false);
}

function isEditorEmpty() {
    const html = byId("notes").innerHTML;
    return html === "" || html === "<br>";
}

function setPressedTab(index) {
    ["global-button", "domain-button", "page-button", "tab-other-button"].forEach((id, position) => byId(id).setAttribute("aria-pressed", position === index ? "true" : "false"));
}

function setTab(index) {
    selected_tab = index;
    setPressedTab(index);
    byId("panel-other-tabs").hidden = true;
    if (areMultipleNotesEnabled() && getAllNotesForUrl(currentUrl[index]).length > 1) showNotesList();
    else openNoteAtIndex(0);
}

function showNotesList() {
    const url = currentUrl[selected_tab];
    current_note_index = 0;
    byId("notes-section").hidden = true;
    byId("notes-list-section").hidden = false;
    const cards = getAllNotesForUrl(url).map((note, index) => {
        const colour = getNoteColour(note);
        const {title, text} = getNoteTitleAndText(note);
        return uiEl("button", {
            type: "button", class: "nf-note-card" + (colour === "none" ? " nf-note-card--no-color" : ""), "--note": colour === "none" ? null : colour,
            onclick: () => {
                openNoteAtIndex(index);
                focusNotes();
            }
        }, uiEl("span", {class: "nf-note-card__title", text: title}),
        text !== "" ? uiEl("span", {class: "nf-note-card__text", text: text}) : null,
        uiEl("span", {class: "nf-note-card__foot"}, getNoteLabels(note).slice(0, 2).map((label) => uiEl("span", {class: "nf-tag nf-tag--read", text: label})),
            uiEl("time", {text: note["last-update"] ? datetimeToDisplay(note["last-update"]) : ""})));
    });
    byId("notes-list-container").replaceChildren(...cards);
    byId("notes-list-section").replaceChildren(byId("notes-list-container"), uiButton(getString(selected_tab === 2 ? "new-note-for-this-page-button" : "new-note-button"), {icon: "plus", id: "new-note-button-list", onclick: createNewNote}));
    showNoteColour("none");
    refreshPopupAttachments(false);
}

/**
 * Show a note in the editor. An index after the last one is a new note, which is saved only
 * when something is written.
 */
function openNoteAtIndex(index) {
    current_note_index = index;
    emptied_note = null;
    const note = getCurrentNote();
    byId("notes-list-section").hidden = true;
    byId("notes-section").hidden = false;
    editor.setContent(note !== undefined ? note["notes"] : "");
    const title = byId("title-notes");
    if (note !== undefined && note["title"] !== undefined && note["title"] !== null) {
        title.value = note["title"];
    } else {
        title.value = "";
        //the title of the page is the one proposed for a new note
        browser.tabs.query({active: true, currentWindow: true}).then(([tab]) => {
            if (tab !== undefined && title.value === "" && document.activeElement !== title && selected_tab === 2) title.value = tab.title || "";
        });
    }
    updateEditorState();
}

function createNewNote() {
    openNoteAtIndex(getAllNotesForUrl(currentUrl[selected_tab]).length);
    editor.focusEnd();
    sendTelemetry("new-note");
}

/**
 * What is shown around the text depends on the note: nothing is saved here
 */
function updateEditorState() {
    if (byId("notes-section").hidden) return;
    const empty = isEditorEmpty();
    const note = getCurrentNote();
    const notes = getAllNotesForUrl(currentUrl[selected_tab]);
    byId("notes").classList.toggle("empty", empty);
    byId("title-notes").hidden = empty || !isSettingOn(settings_json, "show-title-textbox", false);
    byId("format-buttons").hidden = empty || !isSettingOn(settings_json, "html-text-formatting", true);

    showNotePlace(empty);
    renderNoteToolbar(notes);
    renderNoteLabels(empty ? undefined : note);
    byId("note-foot").hidden = empty || note === undefined;
    byId("open-sticky-button").hidden = !stickyNotesSupported;
    if (note !== undefined) showLastUpdate(note);
    showNoteColour(empty ? "none" : getNoteColour(note));
    updateActionButtonsLive();
}

/**
 * Also called by js/popup-attachments.js
 */
function updateActionButtonsLive() {
    const isListView = !byId("notes-list-section").hidden;
    if (typeof refreshPopupAttachments === "function") refreshPopupAttachments(!isListView && !isEditorEmpty());
}

function showNotePlace(empty) {
    const hint = byId("notes-scope-hint");
    //the address of a part of the site isn't written anywhere else
    hint.hidden = !empty && selected_tab !== 3;
    if (hint.hidden) return;
    const key = ["valid-everywhere-text", "valid-for-domain-text", "valid-only-for-text", "valid-for-address-text"][selected_tab];
    const address = getReadableAddress(currentUrl[selected_tab] || "").replace(/\/\*$/, "");
    const [before, after] = getString(key).split("<b>{{address}}</b>");
    hint.replaceChildren(before, after !== undefined ? uiEl("b", {text: address}) : "", after || "");
}

function renderNoteToolbar(notes) {
    const toolbar = byId("notes-editor-toolbar");
    const count = Math.max(notes.length, current_note_index + 1);
    toolbar.hidden = !areMultipleNotesEnabled() || (count < 2 && isEditorEmpty());
    if (toolbar.hidden) return;
    toolbar.replaceChildren(
        ...(notes.length > 1 || (current_note_index > 0 && notes.length > 0) ? [uiIconButton("back", getString("back-to-list-button"), {filled: true, id: "back-to-list-button", onclick: () => saveQueue.then(() => setTab(selected_tab))})] : []),
        uiEl("span", {text: count > 1 ? getString("note-count-text").replace("{{index}}", current_note_index + 1).replace("{{count}}", count) : ""}),
        ...(isEditorEmpty() ? [] : [uiIconButton("plus", getString("new-note-button"), {filled: true, id: "new-note-button", onclick: () => saveQueue.then(createNewNote)})]));
}

function showLastUpdate(note) {
    byId("last-updated-section").textContent = getString("last-update-text").replaceAll("{{date_time}}", datetimeToDisplay(note["last-update"] || getString("never-update")));
}

function showNoteColour(colour) {
    const bar = byId("tag-colour-section");
    bar.hidden = colour === "none";
    const content = byId("popup-content");
    if (colour === "none") content.style.removeProperty("--note");
    else content.style.setProperty("--note", colour);
    content.classList.toggle("background-as-tag-colour", colour !== "none" && isSettingOn(settings_json, "notes-background-follow-tag-colour", false));
}

/* ---------- Colour, folder and labels ---------- */

function renderNoteLabels(note) {
    const root = byId("note-labels");
    root.hidden = note === undefined;
    if (note === undefined) return;
    const colour = getNoteColour(note);
    const folder = getNoteFolder(note);
    const chip = (content, label, onclick, className = "") => uiEl("button", {type: "button", class: "nf-tag" + className, "aria-haspopup": "true", "aria-expanded": "false", title: label, onclick: (event) => onclick(event.currentTarget)}, content);
    const labels = getNoteLabels(note);
    const openLabels = (anchor) => openNoteLabels(anchor, () => getNoteLabels(getCurrentNote()), changeLabel);
    const signature = JSON.stringify([colour, folder, labels]);
    //the buttons must stay the same while their panel is open
    if (root.dataset.signature === signature) return;
    root.dataset.signature = signature;
    if (uiOpenPopover !== null && root.contains(uiOpenPopover.anchor) && root.querySelector(".nf-tag--add") === uiOpenPopover.anchor) {
        const add = uiOpenPopover.anchor;
        root.querySelectorAll(".note-label").forEach((item) => item.remove());
        labels.forEach((label) => add.before(chip([uiIcon("tag", 13), uiEl("span", {text: label})], getString("labels-title"), openLabels, " note-label")));
        uiPlacePopover();
        return;
    }
    root.replaceChildren(
        chip([uiSwatch(colour), uiEl("span", {text: colour === "none" ? getString("colour-label") : getColourName(colour)}), uiIcon("chevron", 13)], getString("note-colour-label"), (anchor) => openNoteColours(anchor, colour, (name) => {
            changeNote((changed) => changed["tag-colour"] = name);
            sendTelemetry("change-tag-colour", "script.js", name);
        })),
        chip([uiIcon("folder", 14), uiEl("span", {text: folder === "" ? getString("folder-label") : folder}), uiIcon("chevron", 13)], getString("folder-label"), (anchor) => openNoteFolder(anchor, folder, (name) => changeNote((changed) => changed["tag-folder"] = name))),
        ...labels.map((label) => chip([uiIcon("tag", 13), uiEl("span", {text: label})], getString("labels-title"), openLabels, " note-label")),
        chip([uiIcon("plus", 13), uiEl("span", {text: getString("add-label-button")})], getString("labels-title"), openLabels, " nf-tag--add"));
}

function changeLabel(name, add) {
    return changeNote((note) => {
        const others = getNoteLabels(note).filter((label) => label.toLowerCase() !== name);
        note["tags-text"] = add ? others.concat([name]) : others;
    });
}

/* ---------- Save ---------- */

let saveQueue = Promise.resolve();
let waitingSave = null;

/**
 * One operation at a time on the saved notes, so that two close changes can't overwrite each other
 */
function queueSave(operation) {
    saveQueue = saveQueue.then(operation).catch((e) => {
        console.error("P4)) " + e);
        onError("script.js::queueSave", e.message, _pageUrl);
    });
    return saveQueue;
}

/**
 * Save what is written in the editor
 */
function saveNotes() {
    const job = {
        tab: selected_tab, url: currentUrl[selected_tab], domain: currentUrl[1], index: current_note_index,
        html: isEditorEmpty() ? "" : byId("notes").innerHTML,
        title: byId("title-notes").value
    };
    if (job.url === undefined || currentUrl[1] === "" || currentUrl[2] === "") return Promise.resolve();
    //only the newest text of the same note has to be written
    if (waitingSave !== null && waitingSave.url === job.url && waitingSave.index === job.index) {
        Object.assign(waitingSave, job);
        return saveQueue;
    }
    waitingSave = job;
    return queueSave(async () => {
        if (waitingSave === job) waitingSave = null;
        await writeNote(job);
    });
}

async function readWebsites() {
    const result = await sync_local.get("websites");
    const websites = result["websites"] || {};
    migrateWebsites(websites);
    return websites;
}

async function writeWebsites(websites) {
    await sync_local.set({"websites": websites, "last-update": getDate()});
    websites_json = websites;
    sendMessageUpdateToBackground();
}

async function writeNote(job) {
    const websites = await readWebsites();
    const url = getUrlWithSupportedProtocol(job.url, websites);
    const entry = websites[url] || {};
    if (!Array.isArray(entry["all-notes"])) entry["all-notes"] = [];
    const notes = entry["all-notes"];
    ensureNoteIds({[url]: entry});
    const isOpen = () => selected_tab === job.tab && currentUrl[selected_tab] === job.url && current_note_index === job.index;

    if (job.html === "") {
        //a note whose text becomes empty must not exist: remove it entirely
        const note = notes[job.index];
        if (note === undefined) return;
        await recordDeletedNotes([{url: url, notes: notes.map((item) => Object.assign({}, item)), indexes: [job.index]}]);
        notes.splice(job.index, 1);
        if (notes.length === 0) delete websites[url];
        await writeWebsites(websites);
        if (isOpen()) {
            emptied_note = {url: url, note: note};
            //who goes on writing here must not find the text of another note
            current_note_index = notes.length;
            updateEditorState();
        }
        return;
    }

    let note = notes[job.index];
    if (note === undefined) {
        if (emptied_note !== null && emptied_note.url === url) {
            //it comes back with its colour, its labels and its screenshots
            note = markNoteAsMoved(emptied_note.note);
            await forgetDeletedNote(url, note["note-id"]);
        } else {
            note = {"tags-text": [], "tag-folder": ""};
        }
        emptied_note = null;
        notes.push(note);
        if (isOpen()) current_note_index = notes.length - 1;
        job.index = notes.length - 1;
    }
    note["notes"] = job.html;
    if (isSettingOn(settings_json, "show-title-textbox", false)) note["title"] = job.title;
    note["last-update"] = getDate();
    if (note["tag-colour"] === undefined) note["tag-colour"] = settings_json["default-tag-colour-" + getCurrentTabNameTag(job.tab)] || "none";
    if (note["sticky"] === undefined) note["sticky"] = false;
    if (note["minimized"] === undefined) note["minimized"] = false;
    entry["type"] = Math.min(job.tab, 2);
    entry["domain"] = job.tab >= 2 ? job.domain : "";
    ensureNoteIds({[url]: entry});
    websites[url] = entry;
    await writeWebsites(websites);
    if (isOpen()) updateEditorState();
    if (isSettingOn(settings_json, "save-page-content", false)) savePageContent(url, note["note-id"]);
}

/**
 * The text of the page takes some time: the note is searched again when it's ready
 */
async function savePageContent(url, noteId) {
    try {
        const [tab] = await browser.tabs.query({active: true, currentWindow: true});
        if (tab === undefined || !/^https?:/.test(tab.url || "") || tab.url !== active_tab_url) return;
        const text = await getPageText(tab.id);
        if (text === "") return;
        await queueSave(async () => {
            const websites = await readWebsites();
            const note = websites[url] && websites[url]["all-notes"].find((item) => item["note-id"] === noteId);
            if (!note || note["content"] === text) return;
            note["content"] = text;
            await writeWebsites(websites);
        });
    } catch (error) {
        console.error("Error extracting visible text: " + error);
        onError("script.js::savePageContent", error.message, _pageUrl);
    }
}

/**
 * Change something of the open note which isn't its text (colour, folder, labels)
 */
function changeNote(change) {
    const url = currentUrl[selected_tab];
    const index = current_note_index;
    return queueSave(async () => {
        const websites = await readWebsites();
        const note = getNoteIn(websites, url, index);
        if (note === undefined) return;
        change(note);
        note["last-update"] = getDate();
        await writeWebsites(websites);
        updateEditorState();
    });
}

function getNoteIn(websites, url, index) {
    const entry = websites[getUrlWithSupportedProtocol(url, websites)];
    return entry !== undefined && Array.isArray(entry["all-notes"]) ? entry["all-notes"][index] : undefined;
}

function getCurrentTabNameTag(tab) {
    return ["global", "domain", "page", "subdomain"][tab];
}

function sendMessageUpdateToBackground() {
    browser.runtime.sendMessage({"updated": true}).catch(() => {
    });
}

/* ---------- Delete and archive ---------- */

async function deleteCurrentNote() {
    const note = getCurrentNote();
    if (note === undefined) return;
    let answer = "confirm";
    if (!isSettingOn(settings_json, "disable-confirmation-popup", false)) {
        const {title} = getNoteTitleAndText(note);
        answer = await uiConfirm({
            title: getString("delete-note-title"), confirm: getString("delete-note-button"), danger: true, other: getString("archive-selected-button"),
            body: [uiEl("p", {}, uiEl("strong", {text: title}), uiEl("br"), getString("delete-note-text"))]
        });
    }
    if (answer === "confirm") await removeCurrentNote(false);
    else if (answer === "other") await removeCurrentNote(true);
}

/**
 * Take the open note away, to the archive or for ever, and let who did it change their mind
 */
async function removeCurrentNote(archive) {
    const tab = selected_tab;
    const index = current_note_index;
    let removed = null;
    await queueSave(async () => {
        const websites = await readWebsites();
        const url = getUrlWithSupportedProtocol(currentUrl[tab], websites);
        const entry = websites[url];
        if (!entry || !entry["all-notes"][index]) return;
        ensureNoteIds({[url]: entry});
        removed = {url: url, entry: Object.assign({}, entry, {"all-notes": []}), note: Object.assign({}, entry["all-notes"][index]), index: index};
        if (archive) {
            const result = await sync_local.get("websites-archive");
            const {source, target} = moveSelectedNotesBetweenStores(websites, result["websites-archive"] || {}, new Set([url + "\u0000" + index]));
            await sync_local.set({"websites-archive": target});
            await writeWebsites(source);
        } else {
            await recordDeletedNotes([{url: url, notes: entry["all-notes"], indexes: [index]}]);
            entry["all-notes"].splice(index, 1);
            if (entry["all-notes"].length === 0) delete websites[url];
            await writeWebsites(websites);
        }
    });
    if (removed === null) return;
    browser.runtime.sendMessage({"close-single-sticky": {noteIndex: index, type: tab}}).catch(() => {
    });
    sendTelemetry(archive ? "archive-note" : "delete-note");
    setTab(tab);
    showPopupMessage("removed", {
        kind: "success", title: getString(archive ? "note-archived-text" : "note-deleted-text"),
        action: {label: getString("undo-button"), onclick: () => restoreNote(removed, archive, tab)}
    }, 10000);
}

function restoreNote(removed, archived, tab) {
    hidePopupMessage("removed");
    return queueSave(async () => {
        const websites = await readWebsites();
        if (websites[removed.url] === undefined) websites[removed.url] = removed.entry;
        //"moved" after its deletion: this version wins on all the devices, without a new date
        const note = markNoteAsMoved(Object.assign({}, removed.note));
        if (archived) {
            const archive = (await sync_local.get("websites-archive"))["websites-archive"] || {};
            const entry = archive[removed.url];
            if (entry && Array.isArray(entry["all-notes"])) {
                const same = entry["all-notes"].find((item) => item["note-id"] === note["note-id"]);
                if (same !== undefined) note["move-count"] = (Number(same["move-count"]) || 0) + 1;
                entry["all-notes"] = entry["all-notes"].filter((item) => item !== same);
                if (entry["all-notes"].length === 0) delete archive[removed.url];
            }
            await sync_local.set({"websites-archive": archive});
        } else {
            await forgetDeletedNote(removed.url, note["note-id"]);
        }
        websites[removed.url]["all-notes"].splice(removed.index, 0, note);
        await writeWebsites(websites);
        setTab(tab);
    });
}

async function forgetDeletedNote(url, noteId) {
    const result = await sync_local.get(DELETED_NOTES_KEY);
    const deleted = Object.assign({}, result[DELETED_NOTES_KEY]);
    delete deleted[getDeletedNoteKey(url, noteId)];
    await sync_local.set({[DELETED_NOTES_KEY]: deleted});
}

/* ---------- Sticky note ---------- */

function openStickyFromButton() {
    //directly in the click: the browser refuses to ask for the permission later
    const permission = requestPagePermission(active_tab_url);
    sendTelemetry("open-sticky-notes");
    permission.then((granted) => {
        if (granted && stickyNotesSupported) return openStickyNotes();
    }).catch((e) => {
        console.error("P2)) " + e);
        onError("script.js::openStickyFromButton", e.message, _pageUrl);
    });
}

function openStickyNotes() {
    const type = selected_tab;
    const index = current_note_index;
    return queueSave(async () => {
        const websites = await readWebsites();
        const note = getNoteIn(websites, currentUrl[type], index);
        if (note === undefined) return;
        note["sticky"] = true;
        note["minimized"] = false;
        await sync_local.set({"websites": websites, "last-update": getDate()});
        websites_json = websites;
        await browser.runtime.sendMessage({"open-sticky": {open: true, type: type, noteIndex: index}});
        if (!document.documentElement.classList.contains("opened-as-sidebar")) window.close();
    });
}

/* ---------- Messages ---------- */

const popupMessageTimers = {};

function showPopupMessage(name, options, duration = 0) {
    hidePopupMessage(name);
    const message = uiNotice(options);
    message.dataset.message = name;
    byId("popup-messages").append(message);
    if (duration > 0) popupMessageTimers[name] = setTimeout(() => hidePopupMessage(name), duration);
}

function hidePopupMessage(name) {
    clearTimeout(popupMessageTimers[name]);
    byId("popup-messages").querySelectorAll(`[data-message="${name}"]`).forEach((message) => message.remove());
}

let loginExpiredShown = false;

function loginExpired() {
    if (loginExpiredShown) return;
    loginExpiredShown = true;
    uiConfirm({
        title: getString("sign-in-again-title"), body: getString("sign-in-again-text"),
        confirm: getString("sign-in-button"), cancel: getString("later-button")
    }).then((answer) => {
        if (answer === "confirm") openPage("./settings/index.html#login", "login-expired-settings");
        else sendTelemetry("login-expired-close");
    });
}

function notefoxServerError() {
    showPopupMessage("server", {
        kind: "warning", title: getString("server-unreachable-title"), text: getString("server-unreachable-text"),
        action: {label: getString("retry-button"), onclick: () => {
            hidePopupMessage("server");
            browser.runtime.sendMessage({"check-user": true}).catch(() => {
            });
        }}
    });
}

loaded();
