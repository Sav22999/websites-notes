let settings_json = {};

const all_strings = strings[languageToUse];

let sync_local;
checkSyncLocal();

var disableAside = false;
let show_conversion_message_attention = false;

//data of the account kept on this device: removed on logout and when the account is deleted
const ACCOUNT_LOCAL_DATA_KEYS = ["last-sync", "last-update", "opened-by-shortcut", "settings", "sticky-notes", "websites", "websites-archive", "labels-registry", "deleted-notes", "sync-revision", "sync-status", "sync-last-error"];
var notefox_json = {};

/**
 * Remove the data of the account from this device, the screenshots included
 */
function removeAccountLocalData() {
    return getAttachmentStorageKeys().then((keys) => browser.storage.local.remove(ACCOUNT_LOCAL_DATA_KEYS.concat(keys)));
}
var json_to_export = {};

//Do not add "None" because it's treated in a different way!
let colourListDefault = sortObjectByKeys({
    red: all_strings["red-colour"],
    yellow: all_strings["yellow-colour"],
    black: all_strings["black-colour"],
    orange: all_strings["orange-colour"],
    pink: all_strings["pink-colour"],
    purple: all_strings["purple-colour"],
    gray: all_strings["grey-colour"],
    green: all_strings["green-colour"],
    blue: all_strings["blue-colour"],
    white: all_strings["white-colour"],
    aquamarine: all_strings["aquamarine-colour"],
    turquoise: all_strings["turquoise-colour"],
    brown: all_strings["brown-colour"],
    coral: all_strings["coral-colour"],
    cyan: all_strings["cyan-colour"],
    darkgreen: all_strings["darkgreen-colour"],
    violet: all_strings["violet-colour"],
    lime: all_strings["lime-colour"],
    fuchsia: all_strings["fuchsia-colour"],
    indigo: all_strings["indigo-colour"],
    lavender: all_strings["lavender-colour"],
    teal: all_strings["teal-colour"],
    navy: all_strings["navy-colour"],
    olive: all_strings["olive-colour"],
    plum: all_strings["plum-colour"],
    salmon: all_strings["salmon-colour"],
    snow: all_strings["snow-colour"],
});

function checkDonationAlert(times) {
    if (times >= 1000) {
        chrome.storage.local.get(["donation-popup-choice", "donation-popup-remind-date"], function (result) {
            let choice = result["donation-popup-choice"];
            let remindDate = result["donation-popup-remind-date"];
            let show = false;

            if (choice === undefined) {
                show = true;
            } else if (choice === "remind") {
                if (new Date().getTime() > remindDate) {
                    show = true;
                }
            }

            if (show) {
                let section = document.getElementById("donation-alert-section");
                let background = document.getElementById("background-opacity");

                section.style.display = "block";
                background.style.display = "block";

                let title = document.getElementById("donation-title");
                title.textContent = all_strings["donation-alert-title"];
                let description = document.getElementById("donation-text");
                description.innerHTML = all_strings["donation-alert-text-long"].replace("{{times}}", times);

                let buttonBuy = document.getElementById("donation-buy-button");
                buttonBuy.value = all_strings["donation-alert-button-1"];
                buttonBuy.onclick = function () {
                    section.style.display = "none";
                    background.style.display = "none";
                    chrome.tabs.create({url: "https://liberapay.com/Sav22999/donate"});
                    chrome.storage.local.set({"donation-popup-choice": "never"});
                }

                let buttonRemind = document.getElementById("donation-remind-button");
                buttonRemind.value = all_strings["donation-alert-button-2"];
                buttonRemind.onclick = function () {
                    section.style.display = "none";
                    background.style.display = "none";
                    let thirtyDays = new Date().getTime() + (30 * 24 * 60 * 60 * 1000);
                    chrome.storage.local.set({
                        "donation-popup-choice": "remind",
                        "donation-popup-remind-date": thirtyDays
                    });
                }

                let buttonNever = document.getElementById("donation-never-button");
                buttonNever.value = all_strings["donation-alert-button-3"];
                buttonNever.onclick = function () {
                    section.style.display = "none";
                    background.style.display = "none";
                    chrome.storage.local.set({"donation-popup-choice": "never"});
                }

                window.addEventListener("keydown", function (e) {
                    if (e.key === "Escape") {
                        section.style.display = "none";
                        background.style.display = "none";
                    }
                });
            }
        });
    }
}

function checkSyncLocal() {
    sync_local = chrome.storage.local;
    checkTheme();
}

function sanitizeDefaultStickyTransparency(value) {
    let transparency = Number.parseInt(value, 10);
    if (Number.isNaN(transparency)) transparency = 20;
    return Math.max(0, Math.min(90, transparency));
}

function sanitizeDefaultStickyOpacity(value) {
    let opacity = Number.parseInt(value, 10);
    if (Number.isNaN(opacity)) opacity = 80;
    return Math.max(10, Math.min(100, opacity));
}

function transparencyToOpacity(transparency) {
    return sanitizeDefaultStickyOpacity(100 - sanitizeDefaultStickyTransparency(transparency));
}

function opacityToTransparency(opacity) {
    return sanitizeDefaultStickyTransparency(100 - sanitizeDefaultStickyOpacity(opacity));
}

function getStickyThemeSecondaryColor(theme) {
    switch (theme) {
        case "cyan":
            return "#00b5e2";
        case "lime":
            return "#a6e22e";
        case "pink":
            return "#ff00ff";
        case "white":
            return "#cccccc";
        case "black":
            return "#000000";
        case "auto":
        case "yellow":
        default:
            return "#ff6200";
    }
}

function updateDefaultStickyTransparencyUi(value) {
    const opacity = sanitizeDefaultStickyOpacity(value);
    const transparency = opacityToTransparency(opacity);
    const range = document.getElementById("default-sticky-transparency-range");
    const stickyTheme = settings_json["sticky-theme"] || "yellow";
    const sliderAccent = getStickyThemeSecondaryColor(stickyTheme);
    range.value = opacity;
    range.style.setProperty("--sticky-slider-secondary", sliderAccent);
    range.style.background = `linear-gradient(to right, ${sliderAccent} 0%, ${sliderAccent} ${opacity}%, #eeeeee ${opacity}%, #eeeeee 100%)`;
    document.getElementById("default-sticky-transparency-value").textContent = `${opacity}%`;
    return transparency;
}

function hideAllDropdowns(event) {
    if (event && event.type === "scroll") {
        const activeDropdown = document.querySelector(".autocomplete-dropdown:not(.hidden)");
        if (activeDropdown && event.target && typeof event.target.contains === "function" && activeDropdown.contains(event.target)) {
            return;
        }
    }
    document.querySelectorAll(".autocomplete-dropdown").forEach(d => {
        d.classList.add("hidden");
        if (d.classList.contains("custom-select-dropdown")) {
            document.querySelectorAll(".custom-select-trigger.active").forEach(t => t.classList.remove("active"));
            d.remove();
        }
    });
}

window.addEventListener("scroll", hideAllDropdowns, true);

var letters_and_numbers = {
    A: "A",
    B: "B",
    C: "C",
    D: "D",
    E: "E",
    F: "F",
    G: "G",
    H: "H",
    I: "I",
    J: "J",
    K: "K",
    L: "L",
    M: "M",
    N: "N",
    O: "O",
    P: "P",
    Q: "Q",
    R: "R",
    S: "S",
    T: "T",
    U: "U",
    V: "V",
    W: "W",
    X: "X",
    Y: "Y",
    Z: "Z",
    0: "0",
    1: "1",
    2: "2",
    3: "3",
    4: "4",
    5: "5",
    6: "6",
    7: "7",
    8: "8",
    9: "9",
    Comma: ",",
    Period: ".",
    Up: "↑",
    Down: "↓",
    Left: "←",
    Right: "→",
};
var ctrl_alt_shift = ["default", "domain", "page", "sidebar"];

const linkAcceptPrivacy = "/privacy/index.html";

// Hide settings for features that are unavailable on Chrome (this build runs on
// Chrome when the Firefox-only global `browser` is absent). Keyboard shortcuts are
// managed natively at chrome://extensions/shortcuts, and the "auto" theme needs the
// Firefox-only chrome.theme API.
function isChromeBuild() {
    // The `browser` global can exist on Chromium browsers too, so detect by manifest
    // version instead: the Firefox build is MV2, the Chrome build is MV3.
    try {
        return chrome.runtime.getManifest().manifest_version === 3;
    } catch (e) {
        return false;
    }
}

function hideUnavailableFeaturesOnChrome() {
    if (!isChromeBuild()) return;
    ["keyboard-shortcuts-settings-section", "item-radio-theme-auto", "item-radio-sticky-theme-auto"].forEach(id => {
        let el = document.getElementById(id);
        if (el) {
            el.classList.add("hidden");
            el.style.display = "none";
        }
    });
}

// run as soon as the DOM is ready, regardless of when loaded() fires
if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", hideUnavailableFeaturesOnChrome);
} else {
    hideUnavailableFeaturesOnChrome();
}

function loaded() {
    hideUnavailableFeaturesOnChrome();
    chrome.storage.local.get("times-opened").then(result => {
        if (result !== undefined && result["times-opened"] !== undefined) {
            checkDonationAlert(result["times-opened"]);
        }
    });
    chrome.storage.sync.get("privacy").then((result) => {
        if (result.privacy === undefined) {
            //not accepted privacy policy -> open 'privacy' page
            chrome.tabs.create({url: linkAcceptPrivacy});
            window.close();
        }
    });

    chrome.runtime.onMessage.addListener((message) => {
        if (message["sync_update"] !== undefined && message["sync_update"]) {
            location.reload();
        }
        if (message["check-user--expired"] !== undefined && message["check-user--expired"]) {
            //console.log("User expired! Log in again | script");
            notefoxAccountLoginSignupManage("login-expired");
        }
        if (message["check-user--exception"] !== undefined && message["check-user--exception"]) {
            //console.log("User not logged! Log in | script");
            //console.log(message);
            chrome.storage.local.get("notefox-server-error-shown").then(result => {
                if (result["notefox-server-error-shown"] === undefined || result["notefox-server-error-shown"] === false) {
                    notefoxServerError();
                }
            });
        }
    });
    chrome.runtime.sendMessage({"check-user": true});

    notefox_json = {
        version: chrome.runtime.getManifest().version,
        author: chrome.runtime.getManifest().author,
        manifest_version: chrome.runtime.getManifest().manifest_version,
        os: "?",
        browser: webBrowserUsed,
    };
    chrome.runtime.getPlatformInfo((platformInfo) => {
        notefox_json["os"] = platformInfo.os;
    });

    document.onkeyup = function (e) {
        if (e.key === "Escape") {
            hideAllPopups();
        }
    };

    checkSyncLocal();
    checkOperatingSystem();
    checkShortcuts();
    setLanguageUI();
    //checkTheme();

    //chrome.tabs.onActivated.addListener(tabUpdated);
    //chrome.tabs.onUpdated.addListener(tabUpdated);

    //catch

    document.getElementById("save-settings-button").onclick = function () {
        saveSettings();
        sendTelemetry("save-settings-button", "settings.js::deprecated");
    };
    document.getElementById("translate-addon").onclick = function () {
        chrome.tabs.create({url: links.translate});
        sendTelemetry("translate-addon-button", "settings.js::deprecated");
    };
    document.getElementById("support-telegram-button").onclick = function () {
        chrome.tabs.create({url: links.support_telegram});
        sendTelemetry("support-telegram-button", "settings.js::deprecated");
    };
    document.getElementById("support-email-button").onclick = function () {
        chrome.tabs.create({url: links.support_email});
        sendTelemetry("support-email-button", "settings.js::deprecated");
    };
    document.getElementById("support-github-button").onclick = function () {
        chrome.tabs.create({url: links.support_github});
        sendTelemetry("support-github-button", "settings.js::deprecated");
    };
    document.getElementById("review-on-firefox-addons-button").onclick = function () {
        chrome.tabs.create({url: links.review});
        sendTelemetry("review-on-firefox-addons-button", "settings.js::deprecated");
    };

    document.getElementById("open-first-available-note-check").onchange = function () {
        settings_json["open-first-available-note"] = document.getElementById("open-first-available-note-check").checked;
        updatePriorityListVisualState();
        sendTelemetry(`open-first-available-note-check`, `settings.js`, settings_json["open-first-available-note"]);

        saveSettings();
    };

    document.getElementById("consider-parameters-check").onchange = function () {
        settings_json["consider-parameters"] = document.getElementById("consider-parameters-check").checked;
        sendTelemetry(`consider-parameters-check-select","settings.js`, settings_json["consider-parameters"]);

        saveSettings();
    };
    document.getElementById("consider-sections-check").onchange = function () {
        settings_json["consider-sections"] = document.getElementById("consider-sections-check").checked;
        sendTelemetry(`consider-sections-check-select","settings.js`, settings_json["consider-sections"]);

        saveSettings();
    };

    document.getElementById("advanced-managing-check").onchange = function () {
        settings_json["advanced-managing"] = document.getElementById("advanced-managing-check").checked;
        sendTelemetry(`advanced-managing-check-select`, `settings.js`, settings_json["advanced-managing"]);

        saveSettings();
    };

    document.getElementById("html-text-formatting-check").onchange = function () {
        settings_json["html-text-formatting"] = document.getElementById("html-text-formatting-check").checked;
        sendTelemetry(`html-text-formatting-check-select`, `settings.js`, settings_json["html-text-formatting"]);

        saveSettings();
    };

    document.getElementById("save-page-content-check").onchange = function () {
        settings_json["save-page-content"] = document.getElementById("save-page-content-check").checked;
        sendTelemetry(`save-page-content-check-select`, `settings.js`, settings_json["save-page-content"]);

        saveSettings();
    };

    document.getElementById("search-page-content-check").onchange = function () {
        settings_json["search-page-content"] = document.getElementById("search-page-content-check").checked;
        sendTelemetry(`search-page-content-check-select`, `settings.js`, settings_json["search-page-content"]);

        saveSettings();
    };

    document.getElementById("sending-error-logs-automatically-check").onchange = function () {
        let check = document.getElementById("sending-error-logs-automatically-check");
        //the access to the Notefox servers is requested only when it's enabled
        (check.checked ? requestNotefoxServerPermission() : Promise.resolve(true)).then(granted => {
            if (!granted) check.checked = false;
            settings_json["sending-error-logs-automatically"] = check.checked;
            sendTelemetry(`sending-error-logs-automatically-check-select`, `settings.js`, settings_json["sending-error-logs-automatically"]);

            saveSettings();
        });
    };

    document.getElementById("send-telemetry-check").onchange = function () {
        let check = document.getElementById("send-telemetry-check");
        //the access to the Notefox servers is requested only when it's enabled
        (check.checked ? requestNotefoxServerPermission() : Promise.resolve(true)).then(granted => {
            if (!granted) check.checked = false;
            settings_json["send-telemetry"] = check.checked;
            sendTelemetry(`send-telemetry-check-select`, `settings.js`, settings_json["send-telemetry"]);
            sendMessageUpdateToBackground();

            saveSettings();
        });
    };

    document.getElementById("context-menu-create-note-check").onchange = function () {
        settings_json["context-menu-create-note"] = document.getElementById("context-menu-create-note-check").checked;
        sendTelemetry(`context-menu-create-note-check-select`, `settings.js`, settings_json["context-menu-create-note"]);
        chrome.runtime.sendMessage({"update-context-menu": settings_json["context-menu-create-note"]});

        saveSettings();
    };

    document.getElementById("disable-word-wrap-check").onchange = function () {
        settings_json["disable-word-wrap"] = document.getElementById("disable-word-wrap-check").checked;
        sendTelemetry(`disable-word-wrap-check-select`, `settings.js`, settings_json["disable-word-wrap"]);

        saveSettings();
    };

    document.getElementById("spellcheck-detection-check").onchange = function () {
        settings_json["spellcheck-detection"] = document.getElementById("spellcheck-detection-check").checked;
        sendTelemetry(`spellcheck-detection-check-select`, `settings.js`, settings_json["spellcheck-detection"]);

        saveSettings();
    };

    document.getElementById("disable-confirmation-popup-check").onchange = function () {
        settings_json["disable-confirmation-popup"] = document.getElementById("disable-confirmation-popup-check").checked;
        sendTelemetry(`disable-confirmation-popup-check-select`, `settings.js`, settings_json["disable-confirmation-popup"]);

        saveSettings();
    };

    document.getElementById("allow-resize-popup-check").onchange = function () {
        settings_json["allow-resize-popup"] = document.getElementById("allow-resize-popup-check").checked;
        sendTelemetry(`allow-resize-popup-check-select`, `settings.js`, settings_json["allow-resize-popup"]);

        saveSettings();
    }

    document.getElementById("expand-all-websites-check").onchange = function () {
        settings_json["expand-all-websites"] = document.getElementById("expand-all-websites-check").checked;
        sendTelemetry(`expand-all-websites-check-select`, `settings.js`, settings_json["expand-all-websites"]);

        saveSettings();
    }

    document.getElementById("multiple-notes-per-type-check").onchange = function () {
        settings_json["multiple-notes-per-type"] = document.getElementById("multiple-notes-per-type-check").checked;
        sendTelemetry(`multiple-notes-per-type-check-select`, `settings.js`, settings_json["multiple-notes-per-type"]);

        saveSettings();
    }

    document.getElementById("default-sticky-size-select").onchange = function () {
        settings_json["default-sticky-size"] = document.getElementById("default-sticky-size-select").value;
        sendTelemetry(`default-sticky-size-select`, `settings.js`, settings_json["default-sticky-size"]);
        saveSettings();
    };

    document.getElementById("default-sticky-transparency-range").oninput = function () {
        let transparency = updateDefaultStickyTransparencyUi(document.getElementById("default-sticky-transparency-range").value);
        settings_json["default-sticky-transparency"] = transparency;
    };

    document.getElementById("default-sticky-transparency-range").onchange = function () {
        let transparency = updateDefaultStickyTransparencyUi(document.getElementById("default-sticky-transparency-range").value);
        settings_json["default-sticky-transparency"] = transparency;
        sendTelemetry(`default-sticky-transparency-range`, `settings.js`, document.getElementById("default-sticky-transparency-range").value);
        saveSettings();
    };

    setThemeChooser();
    setStickyThemeChooser();
    setFontFamilyChooser();
    setDatetimeFormatChooser();
    setTextSizeChooser();

    document.getElementById("check-green-icon-global-check").onchange = function () {
        settings_json["check-green-icon-global"] = document.getElementById("check-green-icon-global-check").checked;
        sendTelemetry(`check-green-icon-global-check-select`, `settings.js`, settings_json["check-green-icon-global"]);

        saveSettings();
    };

    document.getElementById("check-green-icon-domain-check").onchange = function () {
        settings_json["check-green-icon-domain"] = document.getElementById("check-green-icon-domain-check").checked;
        sendTelemetry(`check-green-icon-domain-check-select`, `settings.js`, settings_json["check-green-icon-domain"]);

        saveSettings();
    };

    document.getElementById("check-green-icon-page-check").onchange = function () {
        settings_json["check-green-icon-page"] = document.getElementById("check-green-icon-page-check").checked;
        sendTelemetry(`check-green-icon-page-check-select`, `settings.js`, settings_json["check-green-icon-page"]);

        saveSettings();
    };

    document.getElementById("check-green-icon-subdomain-check").onchange = function () {
        settings_json["check-green-icon-subdomain"] = document.getElementById("check-green-icon-subdomain-check").checked;
        sendTelemetry(`check-green-icon-subdomain-check-select`, `settings.js`, settings_json["check-green-icon-subdomain"]);

        saveSettings();
    };

    document.getElementById("change-icon-color-based-on-tag-colour-check").onchange = function () {
        settings_json["change-icon-color-based-on-tag-colour"] = document.getElementById("change-icon-color-based-on-tag-colour-check").checked;
        sendTelemetry(`change-icon-color-based-on-tag-colour-check-select`, `settings.js`, settings_json["change-icon-color-based-on-tag-colour"]);

        saveSettings();
    };

    document.getElementById("show-badge-with-number-of-notes-check").onchange = function () {
        settings_json["show-icon-badge"] = document.getElementById("show-badge-with-number-of-notes-check").checked;
        sendTelemetry(`show-badge-with-number-of-notes-check-select`, `settings.js`, settings_json["show-icon-badge"]);

        saveSettings();
    };

    document.getElementById("open-links-only-with-ctrl-check").onchange = function () {
        settings_json["open-links-only-with-ctrl"] = document.getElementById("open-links-only-with-ctrl-check").checked;
        sendTelemetry(`open-links-only-with-ctrl-check-select`, `settings.js`, settings_json["open-links-only-with-ctrl"]);

        saveSettings();
    };

    document.getElementById("show-fullscreen-button-in-all-notes-check").onchange = function () {
        settings_json["show-fullscreen-button-in-all-notes"] = document.getElementById("show-fullscreen-button-in-all-notes-check").checked;
        sendTelemetry(`show-fullscreen-button-in-all-notes-check-select`, `settings.js`, settings_json["show-fullscreen-button-in-all-notes"]);

        saveSettings();
    };

    document.getElementById("check-with-all-supported-protocols-check").onchange = function () {
        settings_json["check-with-all-supported-protocols"] = document.getElementById("check-with-all-supported-protocols-check").checked;
        sendTelemetry(`check-with-all-supported-protocols-check-select`, `settings.js`, settings_json["check-with-all-supported-protocols"]);

        saveSettings();
    };

    document.getElementById("show-title-textbox-check").onchange = function () {
        settings_json["show-title-textbox"] = document.getElementById("show-title-textbox-check").checked;
        sendTelemetry(`show-title-textbox-check-select`, `settings.js`, settings_json["show-title-textbox"]);

        saveSettings();
    };

    document.getElementById("immersive-sticky-notes-check").onchange = function () {
        settings_json["immersive-sticky-notes"] = document.getElementById("immersive-sticky-notes-check").checked;
        sendTelemetry(`immersive-sticky-notes-check-select`, `settings.js`, settings_json["immersive-sticky-notes"]);

        saveSettings();
    };

    document.getElementById("show-sticky-watermark-check").onchange = function () {
        settings_json["show-sticky-watermark"] = document.getElementById("show-sticky-watermark-check").checked;
        sendTelemetry(`show-sticky-watermark-check-select`, `settings.js`, settings_json["show-sticky-watermark"]);

        saveSettings();
    };

    document.getElementById("default-sticky-pinned-check").onchange = function () {
        settings_json["default-sticky-pinned"] = document.getElementById("default-sticky-pinned-check").checked;
        saveSettings();
    };

    document.getElementById("notes-background-follow-tag-colour-check").onchange = function () {
        settings_json["notes-background-follow-tag-colour"] = document.getElementById("notes-background-follow-tag-colour-check").checked;
        sendTelemetry(`notes-background-follow-tag-colour-check-select`, `settings.js`, settings_json["notes-background-follow-tag-colour"]);

        saveSettings();
    };

    document.getElementById("show-undo-redo-check").onchange = function () {
        settings_json["undo-redo"] = document.getElementById("show-undo-redo-check").checked;
        sendTelemetry(`show-undo-redo-check-select`, `settings.js`, settings_json["undo-redo"]);

        saveSettings();
    };

    document.getElementById("show-bold-italic-underline-strikethrough-check").onchange = function () {
        settings_json["bold-italic-underline-strikethrough"] = document.getElementById("show-bold-italic-underline-strikethrough-check").checked;
        sendTelemetry(`show-bold-italic-underline-strikethrough-check-select`, `settings.js`, settings_json["bold-italic-underline-strikethrough"]);

        saveSettings();
    };

    document.getElementById("show-link-check").onchange = function () {
        settings_json["link"] = document.getElementById("show-link-check").checked;
        sendTelemetry(`show-link-check-select`, `settings.js`, settings_json["link"]);

        saveSettings();
    };

    document.getElementById("show-spellcheck-check").onchange = function () {
        settings_json["spellcheck"] = document.getElementById("show-spellcheck-check").checked;
        sendTelemetry(`show-spellcheck-check-select`, `settings.js`, settings_json["spellcheck"]);

        saveSettings();
    };

    document.getElementById("show-superscript-subscript-check").onchange = function () {
        settings_json["superscript-subscript"] = document.getElementById("show-superscript-subscript-check").checked;
        sendTelemetry(`show-superscript-subscript-check-select`, `settings.js`, settings_json["superscript-subscript"]);

        saveSettings();
    };

    document.getElementById("show-headers-check").onchange = function () {
        settings_json["headers"] = document.getElementById("show-headers-check").checked;
        sendTelemetry(`show-headers-check-select`, `settings.js`, settings_json["headers"]);

        saveSettings();
    };

    document.getElementById("show-small-big-check").onchange = function () {
        settings_json["small-big"] = document.getElementById("show-small-big-check").checked;
        sendTelemetry(`show-small-big-check-select`, `settings.js`, settings_json["small-big"]);

        saveSettings();
    };

    document.getElementById("show-highlighter-check").onchange = function () {
        settings_json["highlighter"] = document.getElementById("show-highlighter-check").checked;
        sendTelemetry(`show-highlighter-check-select`, `settings.js`, settings_json["highlighter"]);

        saveSettings();
    };

    document.getElementById("show-code-block-check").onchange = function () {
        settings_json["code-block"] = document.getElementById("show-code-block-check").checked;
        sendTelemetry(`show-code-block-check-select`, `settings.js`, settings_json["code-block"]);

        saveSettings();
    };

    document.getElementById("show-clear-formatting-check").onchange = function () {
        settings_json["clear-formatting"] = document.getElementById("show-clear-formatting-check").checked;
        sendTelemetry(`show-clear-formatting-check-select`, `settings.js`, settings_json["clear-formatting"]);

        saveSettings();
    };

    document.getElementById("show-lists-check").onchange = function () {
        settings_json["lists"] = document.getElementById("show-lists-check").checked;
        sendTelemetry(`show-lists-check-select`, `settings.js`, settings_json["lists"]);

        saveSettings();
    };

    document.getElementById("clear-all-notes-button").onclick = function () {
        clearAllNotes();
        sendTelemetry("clear-all-notes-button");
    };
    document.getElementById("import-all-notes-button").onclick = function () {
        importAllNotes();
        sendTelemetry("import-all-notes-button");
    };
    document.getElementById("export-all-notes-button").onclick = function () {
        exportAllNotes();
        sendTelemetry("export-all-notes-button");
    };
    document.getElementById("export-to-file-button").onclick = function () {
        const permissionsToRequest = {
            permissions: ["downloads"],
        };
        try {
            chrome.permissions.request(permissionsToRequest).then((response) => {
                if (response) {
                    //granted / obtained
                    exportAllNotes((to_file = true));
                    sendTelemetry("export-all-notes-button");
                    //console.log("Granted");
                } else {
                    //rejected
                    //console.log("Rejected!");
                }
            });
        } catch (e) {
            console.error("P3)) " + e);
            onError("settings.js::loaded::P3", e.message);
        }
    };
    document.getElementById("import-from-file-button").onclick = function () {
        importAllNotes((from_file = true));
        sendTelemetry("import-from-file-button");
    };
    document.getElementById("show-error-logs-settings-button").onclick = function () {
        exportErrorLogs();
        sendTelemetry("show-error-logs-settings-button");
    };
    document.getElementById("change-api-endpoint-settings-button").onclick = function () {
        changeApiEndpoint();
        sendTelemetry("change-api-endpoint-settings-button");
    };
    document.getElementById("reset-api-endpoint-settings-button").onclick = function () {
        resetApiEndpoint();
        sendTelemetry("reset-api-endpoint-settings-button");
    };
    document.getElementById("show-error-logs-to-file-button").onclick = function () {
        const permissionsToRequest = {
            permissions: ["downloads"],
        };
        try {
            chrome.permissions.request(permissionsToRequest).then((response) => {
                if (response) {
                    //granted / obtained
                    exportErrorLogs((to_file = true));
                    sendTelemetry("show-error-logs-to-file-button");
                    //console.log("Granted");
                } else {
                    //rejected
                    //console.log("Rejected!");
                }
            });
        } catch (e) {
            console.error("P10)) " + e);
            onError("settings.js::loaded::P10", e.message);
        }
    };

    document.getElementById("delete-error-logs-settings-button").onclick = function () {
        deleteErrorLogs();
        sendTelemetry("delete-error-logs-settings-button");
    };

    document.getElementById("default-tag-colour-domain-select").onchange = function () {
        const val = this.value;
        settings_json["default-tag-colour-domain"] = val;
        sendTelemetry(`default-tag-colour-domain-select`, `settings.js`, val);
        saveSettings();
    };

    document.getElementById("default-tag-colour-page-select").onchange = function () {
        const val = this.value;
        settings_json["default-tag-colour-page"] = val;
        sendTelemetry(`default-tag-colour-page-select`, `settings.js`, val);
        saveSettings();
    };

    loadSettings();

    let titleAllNotes = document.getElementById("title-settings-dedication-section");
    titleAllNotes.textContent = all_strings["settings-title"];

    loadAsideBar();
    loadDeveloperOptions();

    let splashScreen = document.getElementById("splash-screen-settings");
    if (splashScreen !== undefined && splashScreen !== null) {
        splashScreen.classList.add("splash-screen-hidden");
    }

    initCustomSelects();
    initSettingsSearch();
}

function initSettingsSearch() {
    let searchInput = document.getElementById("settings-search-input");
    if (!searchInput) return;
    searchInput.placeholder = all_strings["search-settings-placeholder"] || "Search settings...";

    searchInput.addEventListener("input", function () {
        filterSettings(this.value);
    });
}

function filterSettings(query) {
    let allOptions = document.querySelectorAll("#settings-dedication-section .option-settings");
    let options = Array.from(allOptions).filter(opt => !opt.closest(".message-popup") && !opt.closest("#account-section"));
    let sectionTitles = document.querySelectorAll("#settings-sections > .section-title-settings");
    let hrElements = document.querySelectorAll("#settings-sections > hr");
    let descElements = document.querySelectorAll("#settings-sections > .section-description-settings");
    let q = query.trim().toLowerCase();

    options.forEach(opt => {
        clearHighlights(opt);
    });

    if (!q) {
        options.forEach(opt => opt.classList.remove("option-settings-hidden"));
        sectionTitles.forEach(st => st.classList.remove("section-title-settings-hidden"));
        hrElements.forEach(hr => hr.classList.remove("option-settings-hidden"));
        descElements.forEach(d => d.classList.remove("option-settings-hidden"));
        let wrappers = document.querySelectorAll("#save-content-subsection, #show-error-logs-subsection");
        wrappers.forEach(w => w.classList.remove("option-settings-hidden"));
        return;
    }

    options.forEach(opt => {
        let text = opt.textContent.toLowerCase();
        if (text.includes(q)) {
            opt.classList.remove("option-settings-hidden");
            highlightText(opt, q);
        } else {
            opt.classList.add("option-settings-hidden");
        }
    });

    let wrappers = document.querySelectorAll("#save-content-subsection, #show-error-logs-subsection, #html-text-formatting-buttons");
    wrappers.forEach(w => {
        let children = w.querySelectorAll(".option-settings");
        let anyVisible = false;
        children.forEach(c => {
            if (!c.classList.contains("option-settings-hidden")) anyVisible = true;
        });
        if (!anyVisible) {
            w.classList.add("option-settings-hidden");
        } else {
            w.classList.remove("option-settings-hidden");
            let el = w.previousElementSibling;
            while (el) {
                if (el.classList.contains("option-settings")) {
                    el.classList.remove("option-settings-hidden");
                    break;
                }
                el = el.previousElementSibling;
            }
        }
    });

    sectionTitles.forEach(st => {
        let next = st.nextElementSibling;
        let anyVisible = false;
        while (next && !next.classList.contains("section-title-settings")) {
            if (next.classList.contains("message-popup") || next.classList.contains("section")) {
                next = next.nextElementSibling;
                continue;
            }
            if (next.classList.contains("option-settings") && !next.classList.contains("option-settings-hidden")) {
                anyVisible = true;
                break;
            }
            let innerOpts = next.querySelectorAll(":scope > .option-settings:not(.option-settings-hidden)");
            if (innerOpts.length > 0) {
                anyVisible = true;
                break;
            }
            next = next.nextElementSibling;
        }
        if (anyVisible) {
            st.classList.remove("section-title-settings-hidden");
        } else {
            st.classList.add("section-title-settings-hidden");
        }
    });

    hrElements.forEach(hr => {
        let prev = hr.previousElementSibling;
        let next = hr.nextElementSibling;
        let prevHidden = prev && (prev.classList.contains("section-title-settings-hidden") || prev.classList.contains("option-settings-hidden"));
        let nextHidden = next && (next.classList.contains("section-title-settings-hidden") || next.classList.contains("option-settings-hidden"));
        if (prevHidden && nextHidden) hr.classList.add("option-settings-hidden");
        else hr.classList.remove("option-settings-hidden");
    });

    descElements.forEach(d => {
        let prev = d.previousElementSibling;
        if (prev && prev.classList.contains("section-title-settings-hidden")) d.classList.add("option-settings-hidden");
        else d.classList.remove("option-settings-hidden");
    });
}

function highlightText(element, query) {
    let walker = document.createTreeWalker(element, NodeFilter.SHOW_TEXT, null, false);
    let nodes = [];
    while (walker.nextNode()) {
        if (walker.currentNode.parentNode.tagName !== "INPUT" &&
            walker.currentNode.parentNode.tagName !== "SELECT" &&
            walker.currentNode.parentNode.tagName !== "OPTION") {
            nodes.push(walker.currentNode);
        }
    }
    nodes.forEach(node => {
        let text = node.textContent;
        let lower = text.toLowerCase();
        let idx = lower.indexOf(query);
        if (idx === -1) return;

        let frag = document.createDocumentFragment();
        let lastIdx = 0;
        while (idx !== -1) {
            frag.appendChild(document.createTextNode(text.substring(lastIdx, idx)));
            let mark = document.createElement("mark");
            mark.className = "search-highlight";
            mark.textContent = text.substring(idx, idx + query.length);
            frag.appendChild(mark);
            lastIdx = idx + query.length;
            idx = lower.indexOf(query, lastIdx);
        }
        frag.appendChild(document.createTextNode(text.substring(lastIdx)));
        node.parentNode.replaceChild(frag, node);
    });
}

function clearHighlights(element) {
    let marks = element.querySelectorAll("mark.search-highlight");
    marks.forEach(mark => {
        let parent = mark.parentNode;
        parent.replaceChild(document.createTextNode(mark.textContent), mark);
        parent.normalize();
    });
}

function sendTelemetry(action, context = "settings.js", other = null) {
    onTelemetry(action, context, null, currentOS, other);
}

function hideAllPopups() {
    let backgroundOpacity = document.getElementById("background-opacity");

    let importConflictDiffSection = document.getElementById("import-conflict-diff-section");
    if (importConflictDiffSection && importConflictDiffSection.style.display === "block") {
        importConflictDiffSection.style.display = "none";
        let conflictsSectionToRestore = document.getElementById("import-conflicts-section");
        if (conflictsSectionToRestore && conflictsSectionToRestore.dataset && conflictsSectionToRestore.dataset.hiddenForDiff === "true") {
            delete conflictsSectionToRestore.dataset.hiddenForDiff;
            conflictsSectionToRestore.style.display = "block";
        }
        return;
    }

    if (document.getElementById("export-section").style.display === "block") {
        document.getElementById("export-section").style.display = "none";
    }
    if (document.getElementById("import-section").style.display === "block") {
        document.getElementById("import-section").style.display = "none";
    }
    let importConflictsSection = document.getElementById("import-conflicts-section");
    if (importConflictsSection && importConflictsSection.style.display === "block") {
        importConflictsSection.style.display = "none";
    }
    let importSummarySection = document.getElementById("import-summary-section");
    if (importSummarySection && importSummarySection.style.display === "block") {
        importSummarySection.style.display = "none";
    }
    if (document.getElementById("account-section").style.display === "block") {
        hideBackgroundOpacity();
        document.getElementById("account-section").style.display = "none";
    }
    if (document.getElementById("show-error-logs-section").style.display === "block") {
        document.getElementById("show-error-logs-section").style.display = "none";
    }

    if (document.getElementById("notefox-server-error-section").style.display === "block") {
        //nothing: notefox server error is NOT "skippable"
    } else {
        //hide background opacity only if no other popup is shown (account-section is excluded)
        hideBackgroundOpacity();
    }
}

function checkShortcuts() {
    ctrl_alt_shift.forEach((value) => {
        document.getElementById("select-disable-shortcut-" + value).textContent = all_strings["label-disable-shortcut"];
        document.getElementById("select-ctrl-shortcut-" + value).textContent = all_strings["label-ctrl-" + currentOS];
        document.getElementById("select-alt-shortcut-" + value).textContent = all_strings["label-alt-" + currentOS];
        document.getElementById("select-ctrl-alt-shortcut-" + value).textContent = all_strings["label-ctrl-alt-" + currentOS];
        document.getElementById("select-ctrl-shift-shortcut-" + value).textContent = all_strings["label-ctrl-shift-" + currentOS];
        document.getElementById("select-alt-shift-shortcut-" + value).textContent = all_strings["label-alt-shift-" + currentOS];
    });
}

function setThemeChooser() {
    document
        .querySelectorAll('.item-radio-theme input[name="theme-radio"]')
        .forEach(function (input) {
            input.addEventListener("change", function () {
                setThemeChooserByElement(input);
            });
        });
}

function resetThemeChooser() {
    document
        .querySelectorAll('.item-radio-theme input[name="theme-radio"]')
        .forEach(function (input) {
            //input.closest(".item-radio-theme").style.boxShadow = "none";
            if (input.closest(".item-radio-theme").classList.contains("sel")) {
                input.closest(".item-radio-theme").classList.remove("sel");
            }
        });
}

function setThemeChooserByElement(element, set_variable = true) {
    resetThemeChooser();
    /*element.closest(".item-radio-theme").style.boxShadow =
        "0px 0px 0px 5px var(--tertiary-transparent-2)";*/
    element.closest(".item-radio-theme").classList.add("sel");
    if (set_variable) {
        settings_json["theme"] = element.value;
        saveSettings();
    }
    checkTheme();
    if (set_variable) sendTelemetry(`theme-radio-select`, "settings.js", settings_json["theme"]);
}

function setStickyThemeChooser() {
    document
        .querySelectorAll('.item-radio-sticky-theme input[name="theme-radio-sticky"]')
        .forEach(function (input) {
            input.addEventListener("change", function () {
                setStickyThemeChooserByElement(input);
            });
        });
}

function resetStickyThemeChooser() {
    document
        .querySelectorAll('.item-radio-sticky-theme input[name="theme-radio-sticky"]')
        .forEach(function (input) {
            //input.closest(".item-radio-sticky-theme").style.boxShadow = "none";
            if (input.closest(".item-radio-sticky-theme").classList.contains("sel")) {
                input.closest(".item-radio-sticky-theme").classList.remove("sel");
            }
        });
}

function setStickyThemeChooserByElement(element, set_variable = true) {
    resetStickyThemeChooser();
    /*element.closest(".item-radio-sticky-theme").style.boxShadow =
        "0px 0px 0px 5px var(--tertiary-transparent-2)";*/
    element.closest(".item-radio-sticky-theme").classList.add("sel");
    if (set_variable) {
        settings_json["sticky-theme"] = element.value;

        saveSettings();
    }
    updateDefaultStickyTransparencyUi(document.getElementById("default-sticky-transparency-range").value);
    sendMessageUpdateToBackground();
    if (set_variable) sendTelemetry(`sticky-theme-radio-select`, "settings.js", settings_json["sticky-theme"]);
}

function setFontFamilyChooser() {
    document
        .querySelectorAll('.item-radio-font-family input[name="font-family-radio"]')
        .forEach(function (input) {
            input.addEventListener("change", function () {
                setFontFamilyChooserByElement(input);
            });
        });
}

function resetFontFamilyChooser() {
    document
        .querySelectorAll('.item-radio-font-family input[name="font-family-radio"]')
        .forEach(function (input) {
            //input.closest(".item-radio-font-family").style.boxShadow = "none";
            if (input.closest(".item-radio-font-family").classList.contains("sel")) {
                input.closest(".item-radio-font-family").classList.remove("sel");
            }
        });
}

function setFontFamilyChooserByElement(element, set_variable = true) {
    resetFontFamilyChooser();
    /*element.closest(".item-radio-font-family").style.boxShadow =
        "0px 0px 0px 5px var(--tertiary-transparent-2)";*/
    element.closest(".item-radio-font-family").classList.add("sel");
    if (set_variable) {
        settings_json["font-family"] = element.value;

        saveSettings();
    }
    sendMessageUpdateToBackground();
    if (set_variable) sendTelemetry(`font-family-radio-select`, "settings.js", settings_json["font-family"]);
}

function setDatetimeFormatChooser() {
    document
        .querySelectorAll('.item-radio-datetime-format input[name="datetime-format-radio"]')
        .forEach(function (input) {
            input.addEventListener("change", function () {
                setDatetimeFormatChooserByElement(input);
            });
        });
}

function resetDatetimeFormatChooser() {
    document
        .querySelectorAll('.item-radio-datetime-format input[name="datetime-format-radio"]')
        .forEach(function (input) {
            //input.closest(".item-radio-datetime-format").style.boxShadow = "none";
            if (input.closest(".item-radio-datetime-format").classList.contains("sel")) {
                input.closest(".item-radio-datetime-format").classList.remove("sel");
            }
        });
}

function setDatetimeFormatChooserByElement(element, set_variable = true) {
    resetDatetimeFormatChooser();
    /*element.closest(".item-radio-datetime-format").style.boxShadow =
        "0px 0px 0px 5px var(--tertiary-transparent-2)";*/
    element.closest(".item-radio-datetime-format").classList.add("sel");
    if (set_variable) {
        settings_json["datetime-format"] = element.value;

        saveSettings();
    }
    sendMessageUpdateToBackground();
    if (set_variable) sendTelemetry(`datetime-format-radio-select`, "settings.js", settings_json["datetime-format"]);
}

function setTextSizeChooser() {
    document
        .querySelectorAll('.item-radio-text-size input[name="text-size-radio"]')
        .forEach(function (input) {
            input.addEventListener("change", function () {
                setTextSizeChooserByElement(input);
            });
        });
}

function resetTextSizeChooser() {
    document
        .querySelectorAll('.item-radio-text-size input[name="text-size-radio"]')
        .forEach(function (input) {
            //input.closest(".item-radio-text-size").style.boxShadow = "none";
            if (input.closest(".item-radio-text-size").classList.contains("sel")) {
                input.closest(".item-radio-text-size").classList.remove("sel");
            }
        });
}

function setTextSizeChooserByElement(element, set_variable = true) {
    resetTextSizeChooser();
    /*element.closest(".item-radio-text-size").style.boxShadow =
        "0px 0px 0px 5px var(--tertiary-transparent-2)";*/
    element.closest(".item-radio-text-size").classList.add("sel");
    if (set_variable) {
        settings_json["text-size"] = element.value;

        saveSettings();
    }
    sendMessageUpdateToBackground();
    if (set_variable) sendTelemetry(`text-size-radio-select`, "settings.js", settings_json["text-size"]);
}

function tabUpdated() {
    //checkTheme();
    chrome.storage.local.get(["settings"]).then((result) => {
        if (result.settings !== undefined && result.settings !== settings_json) {
            loadSettings();
        }
    });
}

function setLanguageUI() {
    document.title = all_strings["settings-title-page"];

    document.getElementById("general-title-settings").innerText = all_strings["general-title-settings"];
    document.getElementById("advanced-title-settings").innerText = all_strings["advanced-title-settings"];
    document.getElementById("developer-options-title-settings").innerText = all_strings["developer-options-title-settings"];
    document.getElementById("developer-options-description-settings").innerText = all_strings["developer-options-description-settings"];
    document.getElementById("appearance-title-settings").innerText = all_strings["appearance-title-settings"];
    document.getElementById("sticky-notes-title-settings").innerText = all_strings["sticky-notes-title-settings"] || "Sticky notes";
    document.getElementById("shortcuts-title-settings").innerText = all_strings["shortcuts-title-settings"];
    document.getElementById("icon-behaviour-title-settings").innerText = all_strings["icon-behaviour-title-settings"];
    document.getElementById("data-title-settings").innerText = all_strings["data-and-sync-title-settings"];
    document.getElementById("open-notes-priority-text").innerText = all_strings["open-notes-priority-text"] || "Notes opening priority order";
    document.getElementById("open-notes-priority-detailed-text").innerHTML = all_strings["open-notes-priority-detailed-text"] || "Drag and drop items or use the arrows to set the preferred opening order for notes.";
    document.getElementById("open-first-available-note-text").innerText = all_strings["open-first-available-note-text"] || "Open the first available note following the order";
    document.getElementById("open-first-available-note-detailed-text").innerHTML = all_strings["open-first-available-note-detailed-text"] || "When enabled, opens the first available note following the priority order above. When disabled, always opens the first note type in the list without checking the others.";
    document.getElementById("consider-parameters-text").innerText = all_strings["consider-parameters"];
    document.getElementById("consider-parameters-detailed-text").innerHTML = all_strings["consider-parameters-detailed"];
    document.getElementById("consider-sections-text").innerText = all_strings["consider-sections"];
    document.getElementById("consider-sections-detailed-text").innerHTML = all_strings["consider-sections-detailed"];
    document.getElementById("open-popup-default-shortcut-text").innerText = all_strings["open-popup-default-shortcut-text"];
    document.getElementById("open-popup-domain-shortcut-text").innerText = all_strings["open-popup-domain-shortcut-text"];
    document.getElementById("open-popup-page-shortcut-text").innerText = all_strings["open-popup-page-shortcut-text"];
    document.getElementById("open-popup-sidebar-shortcut-text").innerText = all_strings["open-popup-sidebar-shortcut-text"];
    document.getElementById("advanced-managing-text").innerText = all_strings["advanced-managing"];
    document.getElementById("advanced-managing-detailed-text").innerHTML = all_strings["advanced-managing-detailed"];
    document.getElementById("html-text-formatting-text").innerText = all_strings["html-text-formatting"];
    document.getElementById("html-text-formatting-detailed-text").innerHTML = all_strings["html-text-formatting-detailed"];
    document.getElementById("save-page-content").innerText = all_strings["save-page-content"];
    document.getElementById("save-page-content-detailed-text").innerHTML = all_strings["save-page-content-detailed"];
    document.getElementById("search-page-content").innerText = all_strings["search-page-content"];
    document.getElementById("search-page-content-detailed-text").innerHTML = all_strings["search-page-content-detailed"];
    document.getElementById("context-menu-create-note-text").innerText = all_strings["context-menu-create-note"];
    document.getElementById("context-menu-create-note-detailed-text").innerHTML = all_strings["context-menu-create-note-detailed"];
    document.getElementById("sending-error-logs-automatically-text").innerText = all_strings["sending-error-logs-automatically-text"];
    document.getElementById("sending-error-logs-automatically-detailed-text").innerHTML = all_strings["sending-error-logs-automatically-detailed-text"];
    document.getElementById("api-endpoint-text").innerText = all_strings["change-api-endpoint-text"];
    document.getElementById("api-endpoint-detailed-text").innerHTML = all_strings["change-api-endpoint-detailed-text"];
    document.getElementById("change-api-endpoint-settings-button").value = all_strings["change-api-endpoint-button"];
    document.getElementById("reset-api-endpoint-settings-button").value = all_strings["reset-api-endpoint-button"];
    document.getElementById("send-telemetry-text").innerText = all_strings["send-telemetry-text"];
    document.getElementById("send-telemetry-detailed-text").innerHTML = all_strings["send-telemetry-detailed-text"];
    document.getElementById("disable-word-wrap-text").innerText = all_strings["disable-word-wrap"];
    document.getElementById("spellcheck-detection-text").innerText = all_strings["spellcheck-detection"];
    document.getElementById("disable-confirmation-popup-text").innerText = all_strings["disable-confirmation-popup"];
    document.getElementById("disable-confirmation-popup-detailed-text").innerHTML = all_strings["disable-confirmation-popup-detailed"];
    document.getElementById("allow-resize-popup-text").innerText = all_strings["allow-resize-popup"];
    document.getElementById("allow-resize-popup-detailed-text").innerHTML = all_strings["allow-resize-popup-detailed"];
    document.getElementById("expand-all-websites-text").innerText = all_strings["expand-all-websites"];
    document.getElementById("expand-all-websites-detailed-text").innerHTML = all_strings["expand-all-websites-detailed"];
    document.getElementById("multiple-notes-per-type-text").innerText = all_strings["multiple-notes-per-type"];
    document.getElementById("multiple-notes-per-type-detailed-text").innerHTML = all_strings["multiple-notes-per-type-detailed"];
    document.getElementById("check-green-icon-global-text").innerText = all_strings["check-green-icon-global"];
    document.getElementById("check-green-icon-global-detailed-text").innerHTML = all_strings["check-green-icon-global-detailed"];
    document.getElementById("check-green-icon-domain-text").innerText = all_strings["check-green-icon-domain"];
    document.getElementById("check-green-icon-domain-detailed-text").innerHTML = all_strings["check-green-icon-domain-detailed"];
    document.getElementById("check-green-icon-page-text").innerText = all_strings["check-green-icon-page"];
    document.getElementById("check-green-icon-page-detailed-text").innerHTML = all_strings["check-green-icon-page-detailed"];
    document.getElementById("check-green-icon-subdomain-text").innerText = all_strings["check-green-icon-subdomain"];
    document.getElementById("check-green-icon-subdomain-detailed-text").innerHTML = all_strings["check-green-icon-subdomain-detailed"];
    document.getElementById("change-icon-color-based-on-tag-colour-text").innerText = all_strings["change-icon-color-based-on-tag-colour"];
    document.getElementById("change-icon-color-based-on-tag-colour-detailed-text").innerHTML = all_strings["change-icon-color-based-on-tag-colour-detailed"];
    document.getElementById("show-badge-with-number-of-notes-text").innerText = all_strings["show-badge-with-number-of-notes"];
    document.getElementById("show-badge-with-number-of-notes-detailed-text").innerHTML = all_strings["show-badge-with-number-of-notes-detailed"];
    document.getElementById("open-links-only-with-ctrl-text").innerHTML = all_strings["open-links-only-with-ctrl"];
    document.getElementById("open-links-only-with-ctrl-detailed-text").innerHTML = all_strings["open-links-only-with-ctrl-detailed"];
    document.getElementById("show-fullscreen-button-in-all-notes-text").innerHTML = all_strings["show-fullscreen-button-in-all-notes"];
    document.getElementById("show-fullscreen-button-in-all-notes-detailed-text").innerHTML = all_strings["show-fullscreen-button-in-all-notes-detailed"];
    document.getElementById("check-with-all-supported-protocols-text").innerHTML = all_strings["check-with-all-supported-protocols"];
    document.getElementById("check-with-all-supported-protocols-detailed-text").innerHTML = all_strings["check-with-all-supported-protocols-detailed"];
    document.getElementById("font-family-text").innerHTML = all_strings["font-family"];
    document.getElementById("font-family-detailed-text").innerHTML = all_strings["font-family-detailed"];
    document.getElementById("datetime-format-text").innerHTML = all_strings["datetime-format"];
    document.getElementById("datetime-format-detailed-text").innerHTML = all_strings["datetime-format-detailed"];
    document.getElementById("preview-datetime-format-yyyymmdd1").innerText = datetimeToDisplay(new Date(), "yyyymmdd1", true);
    document.getElementById("preview-datetime-format-yyyyddmm1").innerText = datetimeToDisplay(new Date(), "yyyyddmm1", true);
    document.getElementById("preview-datetime-format-ddmmyyyy1").innerText = datetimeToDisplay(new Date(), "ddmmyyyy1", true);
    document.getElementById("preview-datetime-format-ddmmyyyy2").innerText = datetimeToDisplay(new Date(), "ddmmyyyy2", true);
    document.getElementById("preview-datetime-format-ddmmyyyy1-12h").innerText = datetimeToDisplay(new Date(), "ddmmyyyy1-12h", true);
    document.getElementById("preview-datetime-format-mmddyyyy1").innerText = datetimeToDisplay(new Date(), "mmddyyyy1", true);
    document.getElementById("text-size-text").innerHTML = all_strings["text-size"];
    document.getElementById("text-size-detailed-text").innerHTML = all_strings["text-size-detailed"];
    document.getElementById("text-size-select-extra-small").innerText = all_strings["extra-small-text-size"];
    document.getElementById("text-size-select-small").innerText = all_strings["small-text-size"];
    document.getElementById("text-size-select-standard").innerText = all_strings["standard-text-size"];
    document.getElementById("text-size-select-large").innerText = all_strings["large-text-size"];
    document.getElementById("text-size-select-extra-large").innerText = all_strings["extra-large-text-size"];
    document.getElementById("theme-text").innerText = all_strings["theme-text"];
    document.getElementById("theme-select-lighter").innerText = all_strings["theme-choose-lighter-select"];
    document.getElementById("theme-select-light").innerText = all_strings["theme-choose-light-select"];
    document.getElementById("theme-select-dark").innerText = all_strings["theme-choose-dark-select"];
    document.getElementById("theme-select-darker").innerText = all_strings["theme-choose-darker-select"];
    document.getElementById("theme-select-firefox").innerText = all_strings["theme-choose-firefox-select"];
    document.getElementById("theme-detailed-text").innerHTML = all_strings["theme-detailed-text"].replace("{{property1}}", `<span class="button-code very-small-button">` + all_strings["theme-choose-firefox-select"] + `</span>`);

    // Blue Theme
    document.getElementById("theme-select-blue-light").innerText = all_strings["theme-choose-blue-light-select"] || "Blue Light";
    document.getElementById("theme-select-blue-dark").innerText = all_strings["theme-choose-blue-dark-select"] || "Blue Dark";

    // Lavender Theme
    document.getElementById("theme-select-lavender-light").innerText = all_strings["theme-choose-lavender-light-select"] || "Lavender Light";
    document.getElementById("theme-select-lavender-dark").innerText = all_strings["theme-choose-lavender-dark-select"] || "Lavender Dark";

    // Retro Pink Theme
    document.getElementById("theme-select-retro-pink-light").innerText = all_strings["theme-choose-retro-pink-light-select"] || "Retro Pink Light";
    document.getElementById("theme-select-retro-pink-dark").innerText = all_strings["theme-choose-retro-pink-dark-select"] || "Retro Pink Dark";

    // Matcha Theme
    document.getElementById("theme-select-matcha-light").innerText = all_strings["theme-choose-matcha-light-select"] || "Matcha Light";
    document.getElementById("theme-select-matcha-dark").innerText = all_strings["theme-choose-matcha-dark-select"] || "Matcha Dark";

    // Forest Theme
    document.getElementById("theme-select-forest-light").innerText = all_strings["theme-choose-forest-light-select"] || "Forest Light";
    document.getElementById("theme-select-forest-dark").innerText = all_strings["theme-choose-forest-dark-select"] || "Forest Dark";

    // Retro Teal Theme
    document.getElementById("theme-select-retro-teal-light").innerText = all_strings["theme-choose-retro-teal-light-select"] || "Retro Teal Light";
    document.getElementById("theme-select-retro-teal-dark").innerText = all_strings["theme-choose-retro-teal-dark-select"] || "Retro Teal Dark";

    document.getElementById("sticky-theme-text").innerText = all_strings["sticky-theme-text"];
    document.getElementById("sticky-theme-select-yellow").innerText = all_strings["sticky-theme-choose-yellow-select"];
    document.getElementById("sticky-theme-select-lime").innerText = all_strings["sticky-theme-choose-lime-select"];
    document.getElementById("sticky-theme-select-cyan").innerText = all_strings["sticky-theme-choose-cyan-select"];
    document.getElementById("sticky-theme-select-pink").innerText = all_strings["sticky-theme-choose-pink-select"];
    document.getElementById("sticky-theme-select-white").innerText = all_strings["sticky-theme-choose-white-select"];
    document.getElementById("sticky-theme-select-black").innerText = all_strings["sticky-theme-choose-black-select"];
    document.getElementById("sticky-theme-select-auto").innerText = all_strings["sticky-theme-choose-auto-select"];
    document.getElementById("sticky-theme-detailed-text").innerHTML = all_strings["sticky-theme-detailed-text"].replace("{{property1}}", `<span class="button-code very-small-button">` + all_strings["sticky-theme-choose-auto-select"] + `</span>`);
    document.getElementById("default-sticky-size-text").innerText = all_strings["default-sticky-size-text"] || "Default sticky size";
    document.getElementById("default-sticky-size-detailed-text").innerHTML = all_strings["default-sticky-size-detailed-text"] || "Applied when a sticky has no saved custom size.";
    document.getElementById("default-sticky-size-select-small").innerText = all_strings["default-sticky-size-small"] || "Small";
    document.getElementById("default-sticky-size-select-medium").innerText = all_strings["default-sticky-size-medium"] || "Medium";
    document.getElementById("default-sticky-size-select-large").innerText = all_strings["default-sticky-size-large"] || "Large";
    document.getElementById("default-sticky-size-select-very-large").innerText = all_strings["default-sticky-size-very-large"] || "Very large";
    document.getElementById("default-sticky-transparency-text").innerText = all_strings["default-sticky-transparency-text"] || "Default sticky opacity";
    document.getElementById("default-sticky-transparency-detailed-text").innerHTML = all_strings["default-sticky-transparency-detailed-text"] || "10% = very transparent, 100% = opaque.";
    document.getElementById("show-title-textbox-text").innerText = all_strings["show-title-textbox-text"];
    document.getElementById("show-title-textbox-detailed-text").innerHTML = all_strings["show-title-textbox-detailed-text"];
    document.getElementById("immersive-sticky-notes-text").innerText = all_strings["immersive-sticky-notes-text"];
    document.getElementById("immersive-sticky-notes-detailed-text").innerHTML = all_strings["immersive-sticky-notes-detailed-text"];
    document.getElementById("show-sticky-watermark-text").innerText = all_strings["show-sticky-watermark-text"] || "Show watermark on sticky notes";
    document.getElementById("show-sticky-watermark-detailed-text").innerHTML = all_strings["show-sticky-watermark-detailed-text"] || "When enabled, the Notefox watermark is shown in the background of sticky notes.";
    document.getElementById("default-sticky-pinned-text").innerText = all_strings["default-sticky-pinned-text"];
    document.getElementById("default-sticky-pinned-detailed-text").innerHTML = all_strings["default-sticky-pinned-detailed-text"];
    document.getElementById("notes-background-follow-tag-colour-text").innerText = all_strings["notes-background-follow-tag-colour-text"];
    document.getElementById("notes-background-follow-tag-colour-detailed-text").innerHTML = all_strings["notes-background-follow-tag-colour-detailed-text"];
    document.getElementById("show-undo-redo-text").innerText = all_strings["show-undo-redo-text"];
    document.getElementById("show-bold-italic-underline-strikethrough-text").innerText = all_strings["show-bold-italic-underline-strikethrough-text"];
    document.getElementById("show-link-text").innerText = all_strings["show-link-text"];
    document.getElementById("show-spellcheck-text").innerText = all_strings["show-spellcheck-text"];
    document.getElementById("show-superscript-subscript-text").innerText = all_strings["show-superscript-subscript-text"];
    document.getElementById("show-headers-text").innerText = all_strings["show-headers-text"];
    document.getElementById("show-small-big-text").innerText = all_strings["show-small-big-text"];
    document.getElementById("show-highlighter-text").innerText = all_strings["show-highlighter-text"];
    document.getElementById("show-code-block-text").innerText = all_strings["show-code-block-text"];
    document.getElementById("show-clear-formatting-text").innerText = all_strings["show-clear-formatting-text"];
    document.getElementById("show-lists-text").innerText = all_strings["show-lists-text"];

    document.getElementById("default-tag-colour-domain-text").innerText = all_strings["default-tag-colour-domain-text"];
    document.getElementById("default-tag-colour-domain-detailed-text").innerHTML = all_strings["default-tag-colour-domain-detailed-text"];
    document.getElementById("default-tag-colour-page-text").innerText = all_strings["default-tag-colour-page-text"];
    document.getElementById("default-tag-colour-page-detailed-text").innerHTML = all_strings["default-tag-colour-page-detailed-text"];

    document.getElementById("support-telegram-button").value = all_strings["support-telegram-button"];
    document.getElementById("support-email-button").value = all_strings["support-email-button"];
    document.getElementById("support-github-button").value = all_strings["support-github-button"];
    document.getElementById("review-on-firefox-addons-button").value = all_strings["review-on-firefox-addons-button"];
    document.getElementById("save-settings-button").value = all_strings["save-settings-button"];
    document.getElementById("translate-addon").value = all_strings["translate-addon-button"];
    document.getElementById("clear-all-notes-text").innerText = all_strings["clear-all-notes-text"];
    document.getElementById("clear-all-notes-detailed-text").innerHTML = all_strings["clear-all-notes-detailed-text"];
    document.getElementById("clear-all-notes-button").value = all_strings["clear-all-notes-button"];
    document.getElementById("import-text").innerText = all_strings["import-text"];
    document.getElementById("import-detailed-text").innerHTML = all_strings["import-detailed-text"];
    document.getElementById("import-all-notes-button").value = all_strings["import-notes-button"];
    document.getElementById("export-text").innerText = all_strings["export-text"];
    document.getElementById("export-detailed-text").innerHTML = all_strings["export-detailed-text"];
    document.getElementById("export-all-notes-button").value = all_strings["export-all-notes-button"];
    setNotefoxAccountLoginSignupManageButton();

    document.getElementById("text-import").innerHTML = all_strings["import-json-message-dialog-text"].replaceAll("{{parameters}}", "class='button-code'");
    document.getElementById("import-now-all-notes-button").value = all_strings["import-now-button"];
    document.getElementById("cancel-import-all-notes-button").value = all_strings["cancel-button"];
    document.getElementById("text-export").innerHTML = all_strings["export-json-message-dialog-text"].replaceAll("{{parameters}}", "class='button-code'");
    document.getElementById("cancel-export-all-notes-button").value = all_strings["cancel-button"];
    document.getElementById("copy-now-all-notes-button").value = all_strings["copy-now-button"];
    document.getElementById("cancel-show-error-logs-button").value = all_strings["cancel-button"];
    document.getElementById("copy-now-show-error-logs-button").value = all_strings["copy-now-button"];

    for (let letterNumber in letters_and_numbers) {
        document.getElementById("key-shortcut-default-selected").innerHTML += "<option value='" + letterNumber + "' id='select-" + letterNumber.toLowerCase() + "-shortcut-default'>" + letters_and_numbers[letterNumber] + "</option>";
        document.getElementById("key-shortcut-domain-selected").innerHTML += "<option value='" + letterNumber + "' id='select-" + letterNumber.toLowerCase() + "-shortcut-domain'>" + letters_and_numbers[letterNumber] + "</option>";
        document.getElementById("key-shortcut-page-selected").innerHTML += "<option value='" + letterNumber + "' id='select-" + letterNumber.toLowerCase() + "-shortcut-page'>" + letters_and_numbers[letterNumber] + "</option>";
        document.getElementById("key-shortcut-sidebar-selected").innerHTML += "<option value='" + letterNumber + "' id='select-" + letterNumber.toLowerCase() + "-shortcut-sidebar'>" + letters_and_numbers[letterNumber] + "</option>";
    }

    //notefox account
    document.getElementById("notefox-account-settings-text").innerText = all_strings["notefox-account-settings"];
    document.getElementById("notefox-account-settings-detailed-text").innerHTML = all_strings["notefox-account-settings-detailed"].replaceAll("{{parameters}}", "class='button-code'");
    document.getElementById("signup-username").placeholder = all_strings["username-textbox"];
    document.getElementById("signup-email").placeholder = all_strings["email-textbox"];
    document.getElementById("signup-password").placeholder = all_strings["password-textbox"];
    document.getElementById("signup-confirm-password").placeholder = all_strings["password-confirm-textbox"];
    document.getElementById("signup-submit").value = all_strings["notefox-account-button-settings-signup"];
    document.getElementById("verify-signup").value = all_strings["notefox-account-button-verify-email"];

    document.getElementById("verify-signup-code").placeholder = all_strings["verification-code-textbox"];
    document.getElementById("verify-signup-submit").value = all_strings["notefox-account-button-verify-email"];
    document.getElementById("verify-signup-email").placeholder = all_strings["email-textbox"];
    document.getElementById("verify-signup-password").placeholder = all_strings["password-textbox"];
    document.getElementById("verify-signup-new-code").value = all_strings["notefox-account-button-resend-email"];

    document.getElementById("login-email").placeholder = all_strings["email-textbox"];
    document.getElementById("login-password").placeholder = all_strings["password-textbox"];
    document.getElementById("login-submit").value = all_strings["notefox-account-button-settings-login"];

    document.getElementById("verify-login").value = all_strings["notefox-account-button-verify-email"];
    document.getElementById("verify-login-code").placeholder = all_strings["verification-code-textbox"];
    document.getElementById("verify-login-submit").value = all_strings["notefox-account-button-verify-email"];
    document.getElementById("verify-login-new-code").value = all_strings["notefox-account-button-resend-email"];
    document.getElementById("verify-email-not-actived").value = all_strings["notefox-account-button-verify-email"];

    document.getElementById("change-password-old-password").placeholder = all_strings["old-password-textbox"];
    document.getElementById("change-password-new-password").placeholder = all_strings["new-password-textbox"];
    document.getElementById("change-password-new-password-confirm").placeholder = all_strings["new-password-confirm-textbox"];

    document.getElementById("delete-password").placeholder = all_strings["password-textbox"];
    document.getElementById("delete-email").placeholder = all_strings["email-textbox"];
    document.getElementById("delete-submit").value = all_strings["notefox-account-button-delete-account"];
    document.getElementById("verify-delete").value = all_strings["notefox-account-button-verify-email"];
    document.getElementById("verify-delete-code").placeholder = all_strings["verification-code-textbox"];
    document.getElementById("verify-delete-submit").value = all_strings["notefox-account-button-delete-account"];
    document.getElementById("verify-delete-new-code").value = all_strings["notefox-account-button-resend-email"];

    document.getElementById("sync-now-button").value = all_strings["notefox-account-button-settings-sync"];
    document.getElementById("sync-now-text").innerHTML = all_strings["notefox-account-settings-sync-text"].replaceAll("{{parameters}}", "class='button-code'");
    document.getElementById("manage-logout-text").innerHTML = all_strings["notefox-account-settings-logout-text"];
    document.getElementById("manage-logout").value = all_strings["notefox-account-button-settings-logout"];
    document.getElementById("manage-logout-all-devices").value = all_strings["notefox-account-button-settings-logout-all-devices"];
    document.getElementById("manage-logout-all-devices-text").innerHTML = all_strings["notefox-account-settings-logout-all-devices-text"];
    document.getElementById("manage-change-password-button").value = all_strings["notefox-account-button-settings-change-password"];
    document.getElementById("manage-change-password-text").innerHTML = all_strings["notefox-account-settings-change-password-text"];
    document.getElementById("manage-delete-account-button").value = all_strings["notefox-account-button-delete-account"];
    document.getElementById("manage-delete-account-text").innerHTML = all_strings["notefox-account-settings-delete-data-text"];

    document.getElementById("change-password-cancel").value = all_strings["cancel-button"];
    document.getElementById("change-password-submit").value = all_strings["notefox-account-button-settings-change-password"];
    document.getElementById("change-password-code").placeholder = all_strings["verification-code-textbox"];
    document.getElementById("change-password-verify-submit").value = all_strings["notefox-account-button-settings-change-password"];
    document.getElementById("change-password-new-code").value = all_strings["notefox-account-button-resend-email"];

    document.getElementById("manage-otp-text").innerHTML = getString("notefox-account-settings-otp-text");
    //an account without the sync history permission is invited to the help page instead
    document.getElementById("manage-history-text").innerHTML = getString(sync_history_enabled === false ? "notefox-account-settings-history-not-enabled-text" : "notefox-account-settings-history-text");
    document.getElementById("manage-history-button").value = getString(sync_history_enabled === false ? "notefox-account-button-settings-history-how-to-get" : "notefox-account-button-settings-history");
    document.getElementById("history-cancel").value = all_strings["cancel-button"];
    document.getElementById("history-restore").value = getString("notefox-account-button-history-restore");
    document.getElementById("history-how-to-get").value = getString("notefox-account-button-settings-history-how-to-get");
    document.getElementById("manage-sessions-text").innerHTML = getString("notefox-account-settings-sessions-text");
    document.getElementById("manage-sessions-button").value = getString("notefox-account-button-settings-sessions");
    document.getElementById("sessions-cancel").value = all_strings["cancel-button"];

    document.getElementById("otp-cancel").value = all_strings["cancel-button"];
    document.getElementById("otp-password").placeholder = all_strings["password-textbox"];
    document.getElementById("otp-code").placeholder = all_strings["verification-code-textbox"];

    document.getElementById("show-error-logs-settings-text").innerText = all_strings["show-error-logs-text"];
    document.getElementById("show-error-logs-settings-detailed-text").innerHTML = all_strings["show-error-logs-detailed-text"];
    document.getElementById("show-error-logs-settings-button").value = all_strings["show-error-logs-button"];
    document.getElementById("delete-error-logs-settings-button").value = all_strings["delete-error-logs-button"];
}

function updatePriorityListVisualState() {
    const listEl = document.getElementById("open-notes-priority-list");
    if (!listEl) return;
    const followOrder = !(settings_json["open-first-available-note"] === false || settings_json["open-first-available-note"] === "no");
    if (followOrder) {
        listEl.classList.remove("priority-secondary-inactive");
    } else {
        listEl.classList.add("priority-secondary-inactive");
    }
}

function renderOpenNotesPriorityList() {
    const listEl = document.getElementById("open-notes-priority-list");
    if (!listEl) return;

    const order = normalizeOpenNotesPriority(settings_json);
    settings_json["open-notes-priority"] = order;
    settings_json["open-default"] = order[0];

    const labelsMap = {
        page: all_strings["page-label"] || "Page",
        subdomain: all_strings["subdomain-label"] || "Subdomain",
        domain: all_strings["domain-label"] || "Domain",
        global: all_strings["global-label"] || "Global",
    };
    const moveUpLabel = all_strings["priority-move-up-label"] || "Move up";
    const moveDownLabel = all_strings["priority-move-down-label"] || "Move down";

    let draggedIndex = null;

    const movePriorityItem = (fromIdx, toIdx) => {
        if (fromIdx === null || fromIdx === undefined || fromIdx === toIdx) return;
        if (fromIdx < 0 || fromIdx >= order.length || toIdx < 0 || toIdx >= order.length) return;
        const nextOrder = order.slice();
        const [moved] = nextOrder.splice(fromIdx, 1);
        nextOrder.splice(toIdx, 0, moved);
        settings_json["open-notes-priority"] = nextOrder;
        settings_json["open-default"] = nextOrder[0];
        renderOpenNotesPriorityList();
        sendTelemetry("open-notes-priority-reorder", "settings.js", nextOrder.join(","));
        saveSettings();
    };

    listEl.innerHTML = "";
    order.forEach((type, index) => {
        const item = document.createElement("div");
        item.className = "sortable-priority-item";
        if (index === 0) item.classList.add("sortable-priority-primary");
        item.setAttribute("draggable", "true");
        item.setAttribute("role", "listitem");
        item.dataset.priorityType = type;
        item.dataset.priorityIndex = String(index);

        const handle = document.createElement("span");
        handle.className = "sortable-drag-handle";
        handle.setAttribute("aria-hidden", "true");
        handle.innerHTML = `<svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor"><circle cx="9" cy="6" r="1.8"/><circle cx="15" cy="6" r="1.8"/><circle cx="9" cy="12" r="1.8"/><circle cx="15" cy="12" r="1.8"/><circle cx="9" cy="18" r="1.8"/><circle cx="15" cy="18" r="1.8"/></svg>`;

        const rank = document.createElement("span");
        rank.className = "sortable-priority-rank";
        rank.textContent = String(index + 1);

        const label = document.createElement("span");
        label.className = "sortable-priority-label";
        label.textContent = labelsMap[type] || type;
        if (type === "subdomain") {
            const hint = document.createElement("span");
            hint.className = "sortable-priority-hint";
            hint.textContent = " (•••)";
            label.appendChild(hint);
        }

        const controls = document.createElement("div");
        controls.className = "sortable-priority-controls";

        const upBtn = document.createElement("button");
        upBtn.type = "button";
        upBtn.className = "button very-small-button sortable-arrow-button";
        upBtn.title = moveUpLabel;
        upBtn.setAttribute("aria-label", moveUpLabel);
        upBtn.disabled = index === 0;
        upBtn.innerHTML = `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><polyline points="18 15 12 9 6 15"/></svg>`;
        upBtn.onclick = function (e) {
            e.stopPropagation();
            movePriorityItem(index, index - 1);
        };

        const downBtn = document.createElement("button");
        downBtn.type = "button";
        downBtn.className = "button very-small-button sortable-arrow-button";
        downBtn.title = moveDownLabel;
        downBtn.setAttribute("aria-label", moveDownLabel);
        downBtn.disabled = index === order.length - 1;
        downBtn.innerHTML = `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><polyline points="6 9 12 15 18 9"/></svg>`;
        downBtn.onclick = function (e) {
            e.stopPropagation();
            movePriorityItem(index, index + 1);
        };

        controls.appendChild(upBtn);
        controls.appendChild(downBtn);

        item.appendChild(handle);
        item.appendChild(rank);
        item.appendChild(label);
        item.appendChild(controls);

        item.addEventListener("dragstart", (e) => {
            draggedIndex = index;
            item.classList.add("dragging");
            if (e.dataTransfer) {
                e.dataTransfer.effectAllowed = "move";
                e.dataTransfer.setData("text/plain", String(index));
            }
        });

        item.addEventListener("dragend", () => {
            draggedIndex = null;
            listEl.querySelectorAll(".sortable-priority-item").forEach((el) => {
                el.classList.remove("dragging", "drag-over");
            });
        });

        item.addEventListener("dragover", (e) => {
            e.preventDefault();
            if (e.dataTransfer) e.dataTransfer.dropEffect = "move";
            if (draggedIndex !== null && draggedIndex !== index) {
                item.classList.add("drag-over");
            }
        });

        item.addEventListener("dragleave", () => {
            item.classList.remove("drag-over");
        });

        item.addEventListener("drop", (e) => {
            e.preventDefault();
            item.classList.remove("drag-over");
            let fromIdx = draggedIndex;
            if (fromIdx === null && e.dataTransfer) {
                const parsed = Number.parseInt(e.dataTransfer.getData("text/plain"), 10);
                if (!Number.isNaN(parsed)) fromIdx = parsed;
            }
            movePriorityItem(fromIdx, index);
        });

        listEl.appendChild(item);
    });

    updatePriorityListVisualState();
}

function loadSettings() {
    try {
        if (chrome.commands !== undefined) {
            let shortcuts = chrome.commands.getAll();
            shortcuts.then(getCurrentShortcuts);
        }
    } catch (e) {
        console.error("C-01)) " + e);
        onError("settings.js::loadSettings", e.message);
    }

    chrome.storage.local.get(["storage"]).then((result) => {
        sync_local.get("settings", function (value) {
            settings_json = {};
            if (value["settings"] !== undefined) settings_json = value["settings"];
            if (settings_json["open-default"] === undefined || !["global", "domain", "page", "subdomain"].includes(settings_json["open-default"])) settings_json["open-default"] = "page";
            settings_json["open-notes-priority"] = normalizeOpenNotesPriority(settings_json);
            settings_json["open-default"] = settings_json["open-notes-priority"][0];
            if (settings_json["open-first-available-note"] === undefined) settings_json["open-first-available-note"] = true;
            if (settings_json["consider-parameters"] === undefined) settings_json["consider-parameters"] = false;
            if (settings_json["consider-sections"] === undefined) settings_json["consider-sections"] = false;
            if (settings_json["open-popup-default"] === undefined) settings_json["open-popup-default"] = "Ctrl+Alt+O";
            if (settings_json["open-popup-domain"] === undefined) settings_json["open-popup-domain"] = "Ctrl+Alt+D";
            if (settings_json["open-popup-page"] === undefined) settings_json["open-popup-page"] = "Ctrl+Alt+P";
            if (settings_json["open-popup-sidebar"] === undefined) settings_json["open-popup-sidebar"] = "Ctrl+Alt+S";
            if (settings_json["advanced-managing"] === undefined) settings_json["advanced-managing"] = true;
            if (settings_json["html-text-formatting"] === undefined) settings_json["html-text-formatting"] = true;
            if (settings_json["save-page-content"] === undefined) settings_json["save-page-content"] = false;
            if (settings_json["search-page-content"] === undefined) settings_json["search-page-content"] = false;
            if (settings_json["disable-word-wrap"] === undefined) settings_json["disable-word-wrap"] = false;
            if (settings_json["spellcheck-detection"] === undefined) settings_json["spellcheck-detection"] = false;
            if (settings_json["disable-confirmation-popup"] === undefined) settings_json["disable-confirmation-popup"] = false;
            if (settings_json["allow-resize-popup"] === undefined) settings_json["allow-resize-popup"] = false;
            if (settings_json["expand-all-websites"] === undefined) settings_json["expand-all-websites"] = true;
            if (settings_json["multiple-notes-per-type"] === undefined) settings_json["multiple-notes-per-type"] = false;
            if (settings_json["default-sticky-size"] === undefined || !["small", "medium", "large", "very-large"].includes(settings_json["default-sticky-size"])) settings_json["default-sticky-size"] = "medium";
            if (settings_json["default-sticky-transparency"] === undefined) settings_json["default-sticky-transparency"] = 20;
            if (settings_json["theme"] === undefined) settings_json["theme"] = "light";
            if (settings_json["sticky-theme"] === undefined) settings_json["sticky-theme"] = "yellow";
            if (settings_json["check-green-icon-global"] === undefined) settings_json["check-green-icon-global"] = true;
            if (settings_json["check-green-icon-domain"] === undefined) settings_json["check-green-icon-domain"] = true;
            if (settings_json["check-green-icon-page"] === undefined) settings_json["check-green-icon-page"] = true;
            if (settings_json["check-green-icon-subdomain"] === undefined) settings_json["check-green-icon-subdomain"] = true;
            if (settings_json["change-icon-color-based-on-tag-colour"] === undefined) settings_json["change-icon-color-based-on-tag-colour"] = false;
            if (settings_json["show-icon-badge"] === undefined) settings_json["show-icon-badge"] = false;
            if (settings_json["open-links-only-with-ctrl"] === undefined) settings_json["open-links-only-with-ctrl"] = true;
            if (settings_json["show-fullscreen-button-in-all-notes"] === undefined) settings_json["show-fullscreen-button-in-all-notes"] = false;
            if (settings_json["check-with-all-supported-protocols"] === undefined) settings_json["check-with-all-supported-protocols"] = false;
            if (settings_json["font-family"] === undefined || !supportedFontFamily.includes(settings_json["font-family"])) settings_json["font-family"] = "Merienda";
            if (settings_json["show-title-textbox"] === undefined) settings_json["show-title-textbox"] = false;
            if (settings_json["immersive-sticky-notes"] === undefined) settings_json["immersive-sticky-notes"] = true;
            if (settings_json["show-sticky-watermark"] === undefined) settings_json["show-sticky-watermark"] = true;
            if (settings_json["notes-background-follow-tag-colour"] === undefined) settings_json["notes-background-follow-tag-colour"] = false;
            if (settings_json["datetime-format"] === undefined || !supportedDatetimeFormat.includes(settings_json["datetime-format"])) settings_json["datetime-format"] = "yyyymmdd1";
            if (settings_json["text-size"] === undefined || !supportedTextSize.includes(settings_json["text-size"])) settings_json["text-size"] = "standard";

            if (settings_json["sending-error-logs-automatically"] === undefined) settings_json["sending-error-logs-automatically"] = false;
            if (settings_json["send-telemetry"] === undefined) settings_json["send-telemetry"] = false;

            if (settings_json["undo-redo"] === undefined) settings_json["undo-redo"] = true;
            if (settings_json["bold-italic-underline-strikethrough"] === undefined) settings_json["bold-italic-underline-strikethrough"] = true;
            if (settings_json["link"] === undefined) settings_json["link"] = true;
            if (settings_json["spellcheck"] === undefined) settings_json["spellcheck"] = true;
            if (settings_json["superscript-subscript"] === undefined) settings_json["superscript-subscript"] = false;
            if (settings_json["headers"] === undefined) settings_json["headers"] = false;
            if (settings_json["small-big"] === undefined) settings_json["small-big"] = false;
            if (settings_json["highlighter"] === undefined) settings_json["highlighter"] = false;
            if (settings_json["code-block"] === undefined) settings_json["code-block"] = false;
            if (settings_json["clear-formatting"] === undefined) settings_json["clear-formatting"] = false;
            if (settings_json["lists"] === undefined) settings_json["lists"] = false;

            if (settings_json["default-tag-colour-domain"] === undefined) settings_json["default-tag-colour-domain"] = "none";
            if (settings_json["default-tag-colour-page"] === undefined) settings_json["default-tag-colour-page"] = "none";

            if (settings_json["api-endpoint"] === undefined) settings_json["api-endpoint"] = "https://www.notefox.eu/api/v2"; //TODO!manually change if the default API endpoint changes

            let sync_or_local_settings = result["storage"];
            if (sync_or_local_settings === undefined) sync_or_local_settings = "local";

            document.getElementById("open-first-available-note-check").checked = settings_json["open-first-available-note"] === true || settings_json["open-first-available-note"] === "yes";
            renderOpenNotesPriorityList();
            document.getElementById("consider-parameters-check").checked = settings_json["consider-parameters"] === true || settings_json["consider-parameters"] === "yes";
            document.getElementById("consider-sections-check").checked = settings_json["consider-sections"] === true || settings_json["consider-sections"] === "yes";
            document.getElementById("advanced-managing-check").checked = settings_json["advanced-managing"] === true || settings_json["advanced-managing"] === "yes";
            document.getElementById("html-text-formatting-check").checked = settings_json["html-text-formatting"] === true || settings_json["html-text-formatting"] === "yes";
            document.getElementById("save-page-content-check").checked = settings_json["save-page-content"] === true || settings_json["save-page-content"] === "yes";
            document.getElementById("search-page-content-check").checked = settings_json["search-page-content"] === true || settings_json["search-page-content"] === "yes";
            document.getElementById("disable-word-wrap-check").checked = settings_json["disable-word-wrap"] === true || settings_json["disable-word-wrap"] === "yes";
            document.getElementById("spellcheck-detection-check").checked = settings_json["spellcheck-detection"] === true || settings_json["spellcheck-detection"] === "yes";
            document.getElementById("disable-confirmation-popup-check").checked = settings_json["disable-confirmation-popup"] === true || settings_json["disable-confirmation-popup"] === "yes";
            document.getElementById("allow-resize-popup-check").checked = settings_json["allow-resize-popup"] === true || settings_json["allow-resize-popup"] === "yes";
            document.getElementById("expand-all-websites-check").checked = settings_json["expand-all-websites"] === true || settings_json["expand-all-websites"] === "yes";
            document.getElementById("default-sticky-size-select").value = settings_json["default-sticky-size"];
            let defaultTransparency = updateDefaultStickyTransparencyUi(transparencyToOpacity(settings_json["default-sticky-transparency"]));
            settings_json["default-sticky-transparency"] = defaultTransparency;
            document.getElementById("check-green-icon-global-check").checked = settings_json["check-green-icon-global"] === true || settings_json["check-green-icon-global"] === "yes";
            document.getElementById("check-green-icon-domain-check").checked = settings_json["check-green-icon-domain"] === true || settings_json["check-green-icon-domain"] === "yes";
            document.getElementById("check-green-icon-page-check").checked = settings_json["check-green-icon-page"] === true || settings_json["check-green-icon-page"] === "yes";
            document.getElementById("check-green-icon-subdomain-check").checked = settings_json["check-green-icon-subdomain"] === true || settings_json["check-green-icon-subdomain"] === "yes";
            document.getElementById("change-icon-color-based-on-tag-colour-check").checked = settings_json["change-icon-color-based-on-tag-colour"] === true || settings_json["change-icon-color-based-on-tag-colour"] === "yes";
            document.getElementById("show-badge-with-number-of-notes-check").checked = settings_json["show-icon-badge"] === true || settings_json["show-icon-badge"] === "yes";
            document.getElementById("sending-error-logs-automatically-check").checked = settings_json["sending-error-logs-automatically"] === true || settings_json["sending-error-logs-automatically"] === "yes";
            document.getElementById("send-telemetry-check").checked = settings_json["send-telemetry"] === true || settings_json["send-telemetry"] === "yes";
            hasNotefoxServerPermission().then(granted => {
                //without the access to the Notefox servers nothing is sent, so they are shown as disabled
                if (!granted) {
                    document.getElementById("sending-error-logs-automatically-check").checked = false;
                    document.getElementById("send-telemetry-check").checked = false;
                }
            });
            document.getElementById("context-menu-create-note-check").checked = settings_json["context-menu-create-note"] === true || settings_json["context-menu-create-note"] === "yes";
            document.getElementById("multiple-notes-per-type-check").checked = settings_json["multiple-notes-per-type"] === true || settings_json["multiple-notes-per-type"] === "yes";

            if (document.getElementById("save-page-content-check").checked) {
                if (document
                    .getElementById("save-content-subsection")
                    .classList.contains("hidden")) document
                    .getElementById("save-content-subsection")
                    .classList.remove("hidden");
            } else {
                document
                    .getElementById("save-content-subsection")
                    .classList.add("hidden");
            }

            //light, dark, lighter, darker, auto, ... (theme)
            if (settings_json["theme"] === "light") setThemeChooserByElement(document.getElementById("item-radio-theme-light"), false); else if (settings_json["theme"] === "dark") setThemeChooserByElement(document.getElementById("item-radio-theme-dark"), false); else if (settings_json["theme"] === "lighter") setThemeChooserByElement(document.getElementById("item-radio-theme-lighter"), false); else if (settings_json["theme"] === "darker") setThemeChooserByElement(document.getElementById("item-radio-theme-darker"), false); else if (settings_json["theme"] === "auto") setThemeChooserByElement(document.getElementById("item-radio-theme-auto"), false);
            // Blue Theme
            else if (settings_json["theme"] === "blue-light") setThemeChooserByElement(document.getElementById("item-radio-theme-blue-light"), false); else if (settings_json["theme"] === "blue-dark") setThemeChooserByElement(document.getElementById("item-radio-theme-blue-dark"), false);
            // Lavender Theme
            else if (settings_json["theme"] === "lavender-light") setThemeChooserByElement(document.getElementById("item-radio-theme-lavender-light"), false); else if (settings_json["theme"] === "lavender-dark") setThemeChooserByElement(document.getElementById("item-radio-theme-lavender-dark"), false);
            // Retro Pink Theme
            else if (settings_json["theme"] === "retro-pink-light") setThemeChooserByElement(document.getElementById("item-radio-theme-retro-pink-light"), false); else if (settings_json["theme"] === "retro-pink-dark") setThemeChooserByElement(document.getElementById("item-radio-theme-retro-pink-dark"), false);
            // Matcha Theme
            else if (settings_json["theme"] === "matcha-light") setThemeChooserByElement(document.getElementById("item-radio-theme-matcha-light"), false); else if (settings_json["theme"] === "matcha-dark") setThemeChooserByElement(document.getElementById("item-radio-theme-matcha-dark"), false);
            // Forest Theme
            else if (settings_json["theme"] === "forest-light") setThemeChooserByElement(document.getElementById("item-radio-theme-forest-light"), false); else if (settings_json["theme"] === "forest-dark") setThemeChooserByElement(document.getElementById("item-radio-theme-forest-dark"), false);
            // Retro Teal Theme
            else if (settings_json["theme"] === "retro-teal-light") setThemeChooserByElement(document.getElementById("item-radio-theme-retro-teal-light"), false); else if (settings_json["theme"] === "retro-teal-dark") setThemeChooserByElement(document.getElementById("item-radio-theme-retro-teal-dark"), false);

            //yellow, lime, cyan, pink, white, black, auto
            if (settings_json["sticky-theme"] === "yellow" || settings_json["sticky-theme"] === "lime" || settings_json["sticky-theme"] === "cyan" || settings_json["sticky-theme"] === "pink" || settings_json["sticky-theme"] === "white" || settings_json["sticky-theme"] === "black" || settings_json["sticky-theme"] === "auto") setStickyThemeChooserByElement(document.getElementById("item-radio-sticky-theme-" + settings_json["sticky-theme"]), false); else setStickyThemeChooserByElement(document.getElementById("item-radio-sticky-theme-yellow"), false); //default

            //font family (already checked the supported font family)
            if (settings_json["font-family"] !== undefined) {
                let fontFamily = settings_json["font-family"]
                    .replaceAll(" ", "")
                    .toLowerCase();
                setFontFamilyChooserByElement(document.getElementById("item-radio-font-family-" + fontFamily), false);
            }

            if (settings_json["datetime-format"] !== undefined) {
                setDatetimeFormatChooserByElement(document.getElementById("item-radio-datetime-format-" + settings_json["datetime-format"]), false);
            }

            if (settings_json["text-size"] !== undefined) {
                setTextSizeChooserByElement(document.getElementById("item-radio-text-size-" + settings_json["text-size"]), false);
            }

            document.getElementById("open-links-only-with-ctrl-check").checked = settings_json["open-links-only-with-ctrl"] === true || settings_json["open-links-only-with-ctrl"] === "yes";
            document.getElementById("show-fullscreen-button-in-all-notes-check").checked = settings_json["show-fullscreen-button-in-all-notes"] === true || settings_json["show-fullscreen-button-in-all-notes"] === "yes";
            document.getElementById("check-with-all-supported-protocols-check").checked = settings_json["check-with-all-supported-protocols"] === true || settings_json["check-with-all-supported-protocols"] === "yes";

            document.getElementById("show-title-textbox-check").checked = settings_json["show-title-textbox"] === true || settings_json["show-title-textbox"] === "yes";
            document.getElementById("immersive-sticky-notes-check").checked = settings_json["immersive-sticky-notes"] === true || settings_json["immersive-sticky-notes"] === "yes";
            document.getElementById("show-sticky-watermark-check").checked = settings_json["show-sticky-watermark"] === true || settings_json["show-sticky-watermark"] === "yes";
            document.getElementById("default-sticky-pinned-check").checked = settings_json["default-sticky-pinned"] === true;
            document.getElementById("notes-background-follow-tag-colour-check").checked = settings_json["notes-background-follow-tag-colour"] === true || settings_json["notes-background-follow-tag-colour"] === "yes";

            if (document.getElementById("html-text-formatting-check").checked) {
                if (document
                    .getElementById("html-text-formatting-buttons")
                    .classList.contains("hidden")) document
                    .getElementById("html-text-formatting-buttons")
                    .classList.remove("hidden");
            } else {
                document
                    .getElementById("html-text-formatting-buttons")
                    .classList.add("hidden");
            }

            document.getElementById("show-undo-redo-check").checked = settings_json["undo-redo"] === true || settings_json["undo-redo"] === "yes";
            document.getElementById("show-bold-italic-underline-strikethrough-check").checked = settings_json["bold-italic-underline-strikethrough"] === true || settings_json["bold-italic-underline-strikethrough"] === "yes";
            document.getElementById("show-link-check").checked = settings_json["link"] === true || settings_json["link"] === "yes";
            document.getElementById("show-spellcheck-check").checked = settings_json["spellcheck"] === true || settings_json["spellcheck"] === "yes";
            document.getElementById("show-superscript-subscript-check").checked = settings_json["superscript-subscript"] === true || settings_json["superscript-subscript"] === "yes";
            document.getElementById("show-headers-check").checked = settings_json["headers"] === true || settings_json["headers"] === "yes";
            document.getElementById("show-small-big-check").checked = settings_json["small-big"] === true || settings_json["small-big"] === "yes";
            document.getElementById("show-highlighter-check").checked = settings_json["highlighter"] === true || settings_json["highlighter"] === "yes";
            document.getElementById("show-code-block-check").checked = settings_json["code-block"] === true || settings_json["code-block"] === "yes";
            document.getElementById("show-clear-formatting-check").checked = settings_json["clear-formatting"] === true || settings_json["clear-formatting"] === "yes";
            document.getElementById("show-lists-check").checked = settings_json["lists"] === true || settings_json["lists"] === "yes";

            let colourList = colourListDefault;
            colourList = Object.assign({}, {none: all_strings["none-colour"]}, colourList);
            document.getElementById("default-tag-colour-domain-select").innerHTML = "";
            document.getElementById("default-tag-colour-page-select").innerHTML = "";
            for (let colour in colourList) {
                let tagColourDomain = document.createElement("option");
                tagColourDomain.value = colour;
                tagColourDomain.textContent = colourList[colour];
                let tagColourPage = tagColourDomain.cloneNode(true);
                document
                    .getElementById("default-tag-colour-domain-select")
                    .append(tagColourDomain);
                document
                    .getElementById("default-tag-colour-page-select")
                    .append(tagColourPage);
            }

            const domainSel = document.getElementById("default-tag-colour-domain-select");
            domainSel.value = settings_json["default-tag-colour-domain"];
            domainSel.className = "select-box";
            domainSel.dataset.colorValues = "true";

            const pageSel = document.getElementById("default-tag-colour-page-select");
            pageSel.value = settings_json["default-tag-colour-page"];
            pageSel.className = "select-box";
            pageSel.dataset.colorValues = "true";

            let keyboardShortcutCtrlAltShiftDefault = document.getElementById("key-shortcut-ctrl-alt-shift-default-selected");
            let keyboardShortcutLetterNumberDefault = document.getElementById("key-shortcut-default-selected");
            let keyboardShortcutCtrlAltShiftDomain = document.getElementById("key-shortcut-ctrl-alt-shift-domain-selected");
            let keyboardShortcutLetterNumberDomain = document.getElementById("key-shortcut-domain-selected");
            let keyboardShortcutCtrlAltShiftPage = document.getElementById("key-shortcut-ctrl-alt-shift-page-selected");
            let keyboardShortcutLetterNumberPage = document.getElementById("key-shortcut-page-selected");
            let keyboardShortcutCtrlAltShiftSidebar = document.getElementById("key-shortcut-ctrl-alt-shift-sidebar-selected");
            let keyboardShortcutLetterNumberSidebar = document.getElementById("key-shortcut-sidebar-selected");

            keyboardShortcutCtrlAltShiftDefault.value = "Ctrl+Alt";
            keyboardShortcutLetterNumberDefault.value = "O";
            keyboardShortcutCtrlAltShiftDomain.value = "Ctrl+Alt";
            keyboardShortcutLetterNumberDomain.value = "D";
            keyboardShortcutCtrlAltShiftPage.value = "Ctrl+Alt";
            keyboardShortcutLetterNumberPage.value = "P";
            keyboardShortcutCtrlAltShiftSidebar.value = "Ctrl+Alt";
            keyboardShortcutLetterNumberSidebar.value = "S";

            ctrl_alt_shift.forEach((value) => {
                let keyboardShortcutCtrlAltShift = document.getElementById("key-shortcut-ctrl-alt-shift-" + value + "-selected");
                let keyboardShortcutLetterNumber = document.getElementById("key-shortcut-" + value + "-selected");
                if (settings_json["open-popup-" + value] !== undefined && settings_json["open-popup-" + value] !== "disabled") {
                    if (keyboardShortcutLetterNumber.classList.contains("hidden")) keyboardShortcutLetterNumber.classList.remove("hidden");
                    if (document
                        .getElementById("label-plus-shortcut-" + value)
                        .classList.contains("hidden")) document
                        .getElementById("label-plus-shortcut-" + value)
                        .classList.remove("hidden");
                    let splitKeyboardShortcut = settings_json["open-popup-" + value].split("+");
                    let letterNumberShortcut = splitKeyboardShortcut[splitKeyboardShortcut.length - 1];
                    let ctrlAltShiftShortcut = "";
                    if (splitKeyboardShortcut.length >= 2) {
                        for (let i = 0; i < splitKeyboardShortcut.length - 2; i++) {
                            ctrlAltShiftShortcut += splitKeyboardShortcut[i] + "+";
                        }
                        ctrlAltShiftShortcut += splitKeyboardShortcut[splitKeyboardShortcut.length - 2];
                    } else {
                        ctrlAltShiftShortcut = splitKeyboardShortcut[0];
                    }
                    keyboardShortcutLetterNumber.value = letterNumberShortcut;
                    keyboardShortcutCtrlAltShift.value = ctrlAltShiftShortcut;

                    let commandName = "_execute_browser_action";
                    if (value === "domain") commandName = "opened-by-domain"; else if (value === "page") commandName = "opened-by-page"; else if (value === "sidebar") commandName = "_execute_sidebar_action"; else if (value === "global") commandName = "opened-by-global";

                    onChangeShortcut(keyboardShortcutCtrlAltShift, keyboardShortcutLetterNumber, keyboardShortcutCtrlAltShift, value, settings_json);
                    onChangeShortcut(keyboardShortcutLetterNumber, keyboardShortcutLetterNumber, keyboardShortcutCtrlAltShift, value, settings_json);
                } else {
                    keyboardShortcutCtrlAltShift.value = settings_json["open-popup-" + value];
                    keyboardShortcutLetterNumber.classList.add("hidden");
                    document
                        .getElementById("label-plus-shortcut-" + value)
                        .classList.add("hidden");

                    onChangeShortcut(keyboardShortcutCtrlAltShift, keyboardShortcutLetterNumber, keyboardShortcutCtrlAltShift, value, settings_json);
                    onChangeShortcut(keyboardShortcutLetterNumber, keyboardShortcutLetterNumber, keyboardShortcutCtrlAltShift, value, settings_json);
                }
            });
            //console.log(JSON.stringify(settings_json));
        });
    });

    // the "auto" theme preview relies on the Firefox-only chrome.theme colours and is
    // hidden on Chrome, so only set up its swatches on Firefox
    if (!isChromeBuild()) checkTheme(false, "auto", function (params) {
        if (!params) return;
        document.getElementById("item-radio-theme-auto").style.backgroundColor = params[1];
        document.getElementById("theme-select-firefox").style.color = params[2];
        document.getElementById("primary-auto").style.backgroundColor = params[2];
        document.getElementById("primary-auto").style.color = params[4];
        document.getElementById("secondary-auto").style.backgroundColor = params[3];
        document.getElementById("secondary-auto").style.color = params[5];

        document.getElementById("primary-sticky-theme-auto").style.backgroundColor = params[3]; //primary
        document.getElementById("primary-sticky-theme-auto").style.color = params[5]; //on-primary
        document.getElementById("item-radio-sticky-theme-auto").style.backgroundColor = params[2]; //secondary
        document.getElementById("sticky-theme-select-auto").style.color = params[4]; //on-secondary

        /*
        colours_auto["primary"] = params[3];
        colours_auto["on-primary"] = params[5];
        colours_auto["secondary"] = params[2];
        colours_auto["on-secondary"] = params[4];*/
    });
}

//if sync storage contains "notefox-account", and it's saved the variable ["login-id", "password" and "expiry"], then show the string relative to "Manage your Notefox account", otherwise
//show the string relative to "Login or Sign up to Notefox". In addition, it's changed also the class of the button ("login-button", "manage-button")
function setNotefoxAccountLoginSignupManageButton() {
    chrome.storage.sync.get("notefox-account").then((result) => {
        //console.log(result["notefox-account"]);
        let account = result["notefox-account"];
        let isLogged = account !== undefined && account !== null && typeof account === "object" && Object.keys(account).length > 0 && account["login-id"] !== undefined;
        let button = document.getElementById("notefox-account-settings-button");
        if (button === null) return;
        if (isLogged) {
            //"Manage"
            button.value = all_strings["notefox-account-button-settings-manage"];
            if (button.classList.contains("login-button")) button.classList.remove("login-button");
            button.classList.add("manage-button");
        } else {
            //"Login or Sign up"
            button.value = all_strings["notefox-account-button-settings-login-or-signup"];
            if (button.classList.contains("manage-button")) button.classList.remove("manage-button");
            button.classList.add("login-button");
        }
        button.onclick = function () {
            chrome.runtime.sendMessage({"check-user": true});
            notefoxAccountLoginSignupManage();
            sendTelemetry("notefox-account-settings-button-clicked", "settings.js::setNotefoxAccountLoginSignupManageButton");
        };
    });
}

function onChangeShortcut(element, keyboardShortcutLetterNumber, keyboardShortcutCtrlAltShift, value, settings_json) {
    element.onchange = function () {
        if (keyboardShortcutCtrlAltShift.value !== "disabled") {
            if (keyboardShortcutLetterNumber.classList.contains("hidden")) keyboardShortcutLetterNumber.classList.remove("hidden");
            if (document
                .getElementById("label-plus-shortcut-" + value)
                .classList.contains("hidden")) document
                .getElementById("label-plus-shortcut-" + value)
                .classList.remove("hidden");
            settings_json["open-popup-" + value] = keyboardShortcutCtrlAltShift.value + "+" + keyboardShortcutLetterNumber.value;
        } else {
            keyboardShortcutLetterNumber.classList.add("hidden");
            document
                .getElementById("label-plus-shortcut-" + value)
                .classList.add("hidden");
            settings_json["open-popup-" + value] = "disabled";
        }

        saveSettings();
    };
}

function sendMessageUpdateToBackground() {
    chrome.runtime.sendMessage({updated: true});
}

function saveSettings(update_datetime = true) {
    chrome.storage.local.get(["storage"]).then((resultSyncLocalValue) => {
        sync_local.get(["settings", "last-update"]).then((rrr1) => {
            let lastUpdateToUse = rrr1["last-update"];
            if (update_datetime) lastUpdateToUse = getDate();
            //console.log("QAZ-12")
            sync_local
                .set({settings: settings_json, "last-update": lastUpdateToUse})
                .then((resultF) => {
                    //Saved
                    let buttonSave = document.getElementById("save-settings-button");
                    buttonSave.value = all_strings["saved-button"];

                    updateShortcut("_execute_browser_action", settings_json["open-popup-default"]);
                    //updateShortcut("opened-by-global", settings_json["open-popup-global"]);
                    updateShortcut("opened-by-domain", settings_json["open-popup-domain"]);
                    updateShortcut("opened-by-page", settings_json["open-popup-page"]);
                    updateShortcut("_execute_sidebar_action", settings_json["open-popup-sidebar"]);

                    sendMessageUpdateToBackground();

                    setTimeout(function () {
                        buttonSave.value = all_strings["save-settings-button"];
                    }, 2000);
                    //console.log(JSON.stringify(settings_json));

                    if ((rrr1 !== undefined && rrr1["settings"] !== undefined && rrr1["settings"]["theme"] !== undefined && rrr1["settings"]["theme"] !== settings_json["theme"]) || settings_json["theme"] === undefined) {
                        //checkTheme();
                    }
                    loadSettings();
                });
        });
    });
}

function loadAsideBar() {
    let all_notes = document.getElementById("all-notes-aside");
    let settings = document.getElementById("settings-aside");
    let help = document.getElementById("help-aside");
    let website = document.getElementById("website-aside");
    let donate = document.getElementById("donate-aside");
    let translate = document.getElementById("translate-aside");
    let version = document.getElementById("version-aside");

    all_notes.innerHTML = all_strings["all-notes-aside"];
    all_notes.onclick = function () {
        if (!disableAside) {
            sendTelemetry("all-notes-aside-clicked", "settings.js::aside-bar");
            window.open(links_aside_bar["all-notes"], "_self");
        }
    };
    settings.innerHTML = all_strings["settings-aside"];
    settings.onclick = function () {
        if (!disableAside) {
            sendTelemetry("settings-aside-clicked", "settings.js::aside-bar");
            window.open(links_aside_bar["settings"], "_self");
        }
    };
    help.innerHTML = all_strings["help-aside"];
    help.onclick = function () {
        if (!disableAside) {
            sendTelemetry("help-aside-clicked", "settings.js::aside-bar");
            window.open(links_aside_bar["help"], "_self");
        }
    };
    website.innerHTML = all_strings["website-aside"];
    website.onclick = function () {
        if (!disableAside) {
            sendTelemetry("website-aside-clicked", "settings.js::aside-bar");
            window.open(links_aside_bar["website"], "_self");
        }
    };
    donate.innerHTML = all_strings["donate-aside"];
    donate.onclick = function () {
        if (!disableAside) {
            sendTelemetry("donate-aside-clicked", "settings.js::aside-bar");
            window.open(links_aside_bar["donate"], "_self");
        }
    };
    translate.innerHTML = all_strings["translate-aside"];
    translate.onclick = function () {
        if (!disableAside) {
            sendTelemetry("translate-aside-clicked", "settings.js::aside-bar");
            window.open(links_aside_bar["translate"], "_self");
        }
    };

    version.innerHTML = all_strings["version-aside"].replaceAll("{{version}}", chrome.runtime.getManifest().version);

    //get the current tabUrl
    chrome.tabs.query({active: true, currentWindow: true}).then(tabs => {
        if (tabs.length > 0) {
            let tabUrl = tabs[0].url;
            //if it starts with "about:addons"
            if (tabUrl.startsWith("about:addons")) {
                document.getElementById("settings-dedication-section").classList.add("from-firefox-addons");
            } else {
                if (document.getElementById("settings-dedication-section").classList.contains("from-firefox-addons")) {
                    document.getElementById("settings-dedication-section").classList.remove("from-firefox-addons");
                }
            }
        }
    });
}

function loadDeveloperOptions() {
    if (document.getElementById("version-aside")) {
        document.getElementById("version-aside").onclick = function () {
            developerDetails(["general"], document.getElementById("version-aside"), 5, 5); // 5 clicks in 5 seconds
            sendTelemetry("version-aside-clicked", "settings.js::developer-options");
        };
    }

    if (document.getElementById("notefox-account-settings-text")) {
        developerDetails(["notefox-account"], document.getElementById("notefox-account-settings-text"), 5, 5); // 5 clicks in 5 seconds
    }

    if (document.getElementById("title-account")) {
        developerDetails(["notefox-account-token"], document.getElementById("title-account"), 8, 5); // 5 clicks in 5 seconds
    }
}

function developerDetails(type = [], element, times = 5, maxSeconds = 5) {
    let clickCount = 0;
    let clickTimeout = null;

    element.onclick = function () {
        //console.log(`click ${clickCount + 1}/${times} for ${type}`)
        clickCount++;
        if (clickTimeout) {
            clearTimeout(clickTimeout);
        }
        clickTimeout = setTimeout(() => {
            clickCount = 0;
        }, maxSeconds * 1000);

        if (clickCount === times) {
            if (type.includes("general")) {
                //GENERAL case
                chrome.storage.local.get(["settings"]).then((localData) => {
                    chrome.storage.sync
                        .get(["privacy", "installation"])
                        .then((syncData) => {
                            //console.log("localData", syncData);
                            //console.log("syncData", syncData);
                            const details = {
                                "notefox-version": chrome.runtime.getManifest().version ?? "??undefined??",
                                "web-browser": webBrowserUsed ?? "??undefined??",
                                installation: syncData.installation ?? "??undefined??",
                                "privacy-acceptance": syncData.privacy ?? "??undefined??",
                                settings: localData["settings"] ?? "??undefined??",
                            };
                            console.warn(startMessageDeveloperDetails("=GENERAL="), "\n", JSON.stringify(details), "\n", endMessageDeveloperDetails());
                        });
                });
            }
            if (type.includes("notefox-account")) {
                //NOTEFOX-ACCOUNT case
                chrome.storage.local
                    .get(["last-update", "last-sync"])
                    .then((localData) => {
                        chrome.storage.sync
                            .get("notefox-account")
                            .then((notefoxAccount) => {
                                let notefoxAccountToUse = notefoxAccount["notefox-account"];
                                if (notefoxAccountToUse !== undefined && notefoxAccountToUse["token"]) {
                                    //if it's present the token, remove it!
                                    notefoxAccountToUse["token"] = "===REMOVED-TO-PRESERVE-PRIVACY===";
                                }
                                const details = {
                                    "notefox-account": notefoxAccountToUse ?? "??undefined??",
                                    "last-update": localData["last-update"] ?? "??undefined??",
                                    "last-sync": localData["last-sync"] ?? "??undefined??",
                                };
                                console.warn(startMessageDeveloperDetails("=NOTEFOX-ACCOUNT="), JSON.stringify(details), endMessageDeveloperDetails());
                            });
                    });
            }
            if (type.includes("notefox-account-token")) {
                //NOTEFOX-ACCOUNT-TOKEN case
                chrome.storage.sync.get("notefox-account").then((notefoxAccount) => {
                    let token = "===NOT-FOUND===";
                    if (notefoxAccount["notefox-account"] !== undefined && notefoxAccount["notefox-account"]["token"]) {
                        //if it's present the token, remove it!
                        token = notefoxAccount["notefox-account"]["token"];
                    }
                    const details = {
                        "notefox-account-token": token ?? "??undefined??",
                    };
                    console.warn(startMessageDeveloperDetails("=NOTEFOX-ACCOUNT-TOKEN="), JSON.stringify(details), endMessageDeveloperDetails());
                });
            }
            if (type.length === 0) {
                console.error("DeveloperConsoleError: type is empty!");
                onError("settings.js::developerDetails", "DeveloperConsoleError: type is empty!");
            }
            clickCount = 0;
        }
        sendTelemetry("developer-details-clicked", "settings.js::developerDetails");
    };

    function startMessageDeveloperDetails(additionalString = "") {
        return `
//∨∨∨∨∨∨∨∨∨∨∨∨${additionalString}∨∨∨∨∨∨∨∨∨∨∨∨//
THIS IS AN ADVANCED FEATURE: DO NOT SHARE IT WITH ANYONE IF YOU DON'T KNOW WHAT YOU ARE DOING
//∨∨∨∨∨∨∨∨∨∨∨∨${additionalString}∨∨∨∨∨∨∨∨∨∨∨∨//`;
    }

    function endMessageDeveloperDetails(additionalString = "") {
        return `
//∧∧∧∧∧∧∧∧∧∧∧∧${additionalString}∧∧∧∧∧∧∧∧∧∧∧∧//
THIS IS AN ADVANCED FEATURE: DO NOT SHARE IT WITH ANYONE IF YOU DON'T KNOW WHAT YOU ARE DOING",
//∧∧∧∧∧∧∧∧∧∧∧∧${additionalString}∧∧∧∧∧∧∧∧∧∧∧∧//`;
    }
}

function getCurrentShortcuts(commands) {
    try {
        commands.forEach((command) => {
            settings_json[command] = command.shortcut;
        });
    } catch (e) {
        console.error("C-02)) " + e);
        onError("settings.js::getCurrentShortcuts", e.message);
    }
}

function updateShortcut(commandName, shortcut) {
    //to disable the shortcut -> the "shortcut" value have to be an empty string
    // chrome.commands is absent on the Chrome build (no "commands" in the manifest)
    if (typeof chrome.commands === "undefined" || chrome.commands === null || chrome.commands.update === undefined) return;
    try {
        if (shortcut !== "disabled") {
            chrome.commands.update({
                name: commandName, shortcut: shortcut,
            });
        } else {
            chrome.commands.update({
                name: commandName, shortcut: "",
            });
        }
    } catch (e) {
        console.error("C-03)) " + e);
        onError("settings.js::updateShortcut", e.message);
    }
}

async function clearAllNotes() {
    const account = (await browser.storage.sync.get("notefox-account"))["notefox-account"];
    const hasAccount = account !== undefined && account !== null && account["login-id"] !== undefined;
    let message = all_strings["clear-all-notes-confirmation"];
    if (hasAccount) message += "\n\n" + all_strings["clear-all-notes-account-warning"];

    if (confirm(message)) {
        const current = await sync_local.get(["websites", "websites-archive"]);
        const toDelete = [];
        [current["websites"], current["websites-archive"]].forEach((websites) => {
            migrateWebsites(websites);
            Object.keys(websites || {}).forEach((url) => toDelete.push({url: url, notes: websites[url] && websites[url]["all-notes"]}));
        });
        await recordDeletedNotes(toDelete);
        await deleteAttachmentImages(collectAttachmentIds(current["websites"], current["websites-archive"]));

        await sync_local.set({
            websites: {},
            "websites-archive": {},
            "labels-registry": normalizeLabelsRegistry(null),
            settings: {},
            "sticky-notes": {},
            "last-update": getDate(),
        });
        loaded();
        await sync_local.remove(["sticky-notes-coords", "sticky-notes-sizes", "sticky-notes-opacity"]);
    }
}

function getSingleNotePreviewSnippet(note) {
    if (!note) return "—";
    //only text: what is in a file to import must not load anything
    const plainBody = htmlToDiffLines(note["notes"] || "").join(" ").replace(/\s+/g, " ").trim();
    const title = (note["title"] || "").trim();
    let snippet = title ? (plainBody ? `${title} — ${plainBody}` : title) : plainBody;
    if (snippet.length > 70) snippet = snippet.substring(0, 70) + "…";
    return snippet || "—";
}

function getRelevantConflictNotePairs(existingEntry, importedEntry) {
    const allPairs = pairEntryNotesForDiff(existingEntry, importedEntry);
    const nonIdenticalPairs = allPairs.filter((p) => !p.identical);
    const importedDiffPairs = nonIdenticalPairs.filter((p) => p.importedNote !== null);
    if (importedDiffPairs.length > 0) return importedDiffPairs;
    if (nonIdenticalPairs.length > 0) return nonIdenticalPairs;
    return allPairs;
}

function getEntryPreviewSnippet(entry) {
    if (!entry || !Array.isArray(entry["all-notes"]) || entry["all-notes"].length === 0) return "";
    let snippet = getSingleNotePreviewSnippet(entry["all-notes"][0]);
    if (entry["all-notes"].length > 1) {
        snippet = `(${entry["all-notes"].length}) ${snippet}`;
    }
    return snippet;
}

function addLabelsToRegistry(registry, labelsToAdd) {
    labelsToAdd.tags.forEach((tag) => addLabelToRegistry(registry, "tag", tag));
    labelsToAdd.folders.forEach((folder) => addLabelToRegistry(registry, "folder", folder));
    return registry;
}

function showImportSummaryModal(stats) {
    const section = document.getElementById("import-summary-section");
    const titleEl = document.getElementById("import-summary-title");
    const statsEl = document.getElementById("import-summary-stats");
    const closeBtn = document.getElementById("close-import-summary-button");
    if (!section || !statsEl) return;

    if (titleEl) {
        titleEl.textContent = all_strings["import-summary-title"] || "Import completed";
    }

    statsEl.innerHTML = "";
    const rows = [
        {key: "import-summary-imported", fallback: "Imported: {{count}}", value: stats.imported || 0},
        {key: "import-summary-overwritten", fallback: "Overwritten: {{count}}", value: stats.overwritten || 0},
        {key: "import-summary-skipped", fallback: "Skipped: {{count}}", value: stats.skipped || 0},
        {key: "import-summary-merged", fallback: "Merged: {{count}}", value: stats.merged || 0},
    ];
    if ((stats.unchanged || 0) > 0) {
        rows.push({
            key: "import-summary-unchanged",
            fallback: "Unchanged (identical): {{count}}",
            value: stats.unchanged,
        });
    }
    rows.forEach((row) => {
        const div = document.createElement("div");
        div.className = "import-summary-row";
        const tpl = all_strings[row.key] || row.fallback;
        div.textContent = tpl.replaceAll("{{count}}", String(row.value));
        statsEl.appendChild(div);
    });

    if (closeBtn) {
        closeBtn.value = all_strings["close-button"] || "Close";
        closeBtn.onclick = function () {
            section.style.display = "none";
            hideBackgroundOpacity();
        };
    }

    showBackgroundOpacity();
    section.style.display = "block";
}

function appendInlineDiffText(container, parts, highlightClass) {
    if (!parts || parts.length === 0) {
        container.textContent = " ";
        return;
    }
    for (let i = 0; i < parts.length; i++) {
        const part = parts[i];
        if (part.changed) {
            const span = document.createElement("span");
            span.className = highlightClass;
            span.textContent = part.text;
            container.appendChild(span);
        } else {
            container.appendChild(document.createTextNode(part.text));
        }
    }
}

function buildDiffRenderGroups(diffOps) {
    const groups = [];
    let i = 0;
    while (i < diffOps.length) {
        if (diffOps[i].type === "equal") {
            groups.push({kind: "equal", op: diffOps[i]});
            i++;
        } else {
            const removed = [];
            const added = [];
            while (i < diffOps.length && diffOps[i].type !== "equal") {
                if (diffOps[i].type === "removed") removed.push(diffOps[i]);
                else added.push(diffOps[i]);
                i++;
            }
            const pairCount = Math.min(removed.length, added.length);
            const inlinePairs = [];
            for (let k = 0; k < pairCount; k++) {
                inlinePairs.push(computeInlineWordDiff(removed[k].text, added[k].text));
            }
            groups.push({kind: "change", removed, added, inlinePairs});
        }
    }
    return groups;
}

function renderUnifiedLineDiffTable(diffOps) {
    const table = document.createElement("div");
    table.className = "diff-unified-table";
    const groups = buildDiffRenderGroups(diffOps);

    const appendRow = (typeClass, oldNum, newNum, sign, text, inlineParts, inlineClass) => {
        const row = document.createElement("div");
        row.className = `diff-line ${typeClass}`;

        const numOld = document.createElement("span");
        numOld.className = "diff-line-num";
        numOld.textContent = oldNum !== null ? String(oldNum) : "";

        const numNew = document.createElement("span");
        numNew.className = "diff-line-num";
        numNew.textContent = newNum !== null ? String(newNum) : "";

        const signEl = document.createElement("span");
        signEl.className = "diff-line-sign";
        signEl.textContent = sign;

        const codeEl = document.createElement("span");
        codeEl.className = "diff-line-text";
        if (inlineParts) {
            appendInlineDiffText(codeEl, inlineParts, inlineClass);
        } else {
            codeEl.textContent = text !== "" ? text : " ";
        }

        row.appendChild(numOld);
        row.appendChild(numNew);
        row.appendChild(signEl);
        row.appendChild(codeEl);
        table.appendChild(row);
    };

    for (let g = 0; g < groups.length; g++) {
        const grp = groups[g];
        if (grp.kind === "equal") {
            appendRow("diff-line-equal", grp.op.oldLine, grp.op.newLine, " ", grp.op.text, null, "");
        } else {
            for (let r = 0; r < grp.removed.length; r++) {
                const op = grp.removed[r];
                const parts = r < grp.inlinePairs.length ? grp.inlinePairs[r].oldParts : null;
                appendRow("diff-line-removed", op.oldLine, null, "−", op.text, parts, "diff-word-removed");
            }
            for (let a = 0; a < grp.added.length; a++) {
                const op = grp.added[a];
                const parts = a < grp.inlinePairs.length ? grp.inlinePairs[a].newParts : null;
                appendRow("diff-line-added", null, op.newLine, "+", op.text, parts, "diff-word-added");
            }
        }
    }
    return table;
}

function renderSideBySideDiffTable(diffOps, labelExisting, labelImported) {
    const wrapper = document.createElement("div");
    wrapper.className = "diff-sbs-table";

    const colHeader = document.createElement("div");
    colHeader.className = "diff-sbs-header-row";
    const leftHead = document.createElement("div");
    leftHead.className = "diff-sbs-header-cell diff-sbs-header-existing";
    leftHead.textContent = labelExisting;
    const rightHead = document.createElement("div");
    rightHead.className = "diff-sbs-header-cell diff-sbs-header-imported";
    rightHead.textContent = labelImported;
    colHeader.appendChild(leftHead);
    colHeader.appendChild(rightHead);
    wrapper.appendChild(colHeader);

    const groups = buildDiffRenderGroups(diffOps);

    const buildCell = (typeClass, num, sign, text, inlineParts, inlineClass) => {
        const cell = document.createElement("div");
        cell.className = `diff-sbs-cell ${typeClass}`;
        const numEl = document.createElement("span");
        numEl.className = "diff-line-num";
        numEl.textContent = num !== null && num !== undefined ? String(num) : "";
        const signEl = document.createElement("span");
        signEl.className = "diff-line-sign";
        signEl.textContent = sign || " ";
        const textEl = document.createElement("span");
        textEl.className = "diff-line-text";
        if (inlineParts) {
            appendInlineDiffText(textEl, inlineParts, inlineClass);
        } else {
            textEl.textContent = text !== undefined && text !== "" ? text : " ";
        }
        cell.appendChild(numEl);
        cell.appendChild(signEl);
        cell.appendChild(textEl);
        return cell;
    };

    for (let g = 0; g < groups.length; g++) {
        const grp = groups[g];
        if (grp.kind === "equal") {
            const row = document.createElement("div");
            row.className = "diff-sbs-row";
            row.appendChild(buildCell("diff-line-equal", grp.op.oldLine, " ", grp.op.text, null, ""));
            row.appendChild(buildCell("diff-line-equal", grp.op.newLine, " ", grp.op.text, null, ""));
            wrapper.appendChild(row);
        } else {
            const maxRows = Math.max(grp.removed.length, grp.added.length);
            for (let k = 0; k < maxRows; k++) {
                const row = document.createElement("div");
                row.className = "diff-sbs-row";
                if (k < grp.removed.length) {
                    const op = grp.removed[k];
                    const parts = k < grp.inlinePairs.length ? grp.inlinePairs[k].oldParts : null;
                    row.appendChild(buildCell("diff-line-removed", op.oldLine, "−", op.text, parts, "diff-word-removed"));
                } else {
                    row.appendChild(buildCell("diff-line-empty", null, "", "", null, ""));
                }
                if (k < grp.added.length) {
                    const op = grp.added[k];
                    const parts = k < grp.inlinePairs.length ? grp.inlinePairs[k].newParts : null;
                    row.appendChild(buildCell("diff-line-added", op.newLine, "+", op.text, parts, "diff-word-added"));
                } else {
                    row.appendChild(buildCell("diff-line-empty", null, "", "", null, ""));
                }
                wrapper.appendChild(row);
            }
        }
    }
    return wrapper;
}

function getLocalizedColourName(colourKey) {
    const normalized = normalizeTagColourValue(colourKey);
    const stringKey = normalized + "-colour";
    return all_strings[stringKey] || normalized;
}

function renderConflictNoteDiffCard(pair, pairIdx, totalPairs, viewMode, existingEntry, importedEntry) {
    const labelExisting = all_strings["import-conflict-existing-label"] || "Existing";
    const labelImported = all_strings["import-conflict-imported-label"] || "Imported";
    const labelTitle = all_strings["title-label"] || "Title";
    const labelFolder = all_strings["folder-label"] || "Folder";
    const labelNoFolder = all_strings["no-folder-label"] || "No folder";
    const labelTags = all_strings["labels-menu-tags-section"] || "Tags";
    const labelColour = all_strings["import-conflict-diff-colour-label"] || "Colour";
    const labelLastUpdate = all_strings["import-conflict-diff-last-update-label"] || "Last updated";

    const card = document.createElement("div");
    card.className = "diff-note-card";

    if (totalPairs > 1 || !pair.existingNote || !pair.importedNote) {
        const cardHead = document.createElement("div");
        cardHead.className = "diff-note-card-header";
        const noteNumEl = document.createElement("span");
        noteNumEl.className = "diff-note-card-title";
        const noteNumTpl = all_strings["import-conflict-diff-note-number"] || "Note {{number}}";
        noteNumEl.textContent = noteNumTpl.replaceAll("{{number}}", String(pairIdx + 1));
        cardHead.appendChild(noteNumEl);

        if (pair.identical) {
            const statusBadge = document.createElement("span");
            statusBadge.className = "diff-note-status-badge diff-status-identical";
            statusBadge.textContent = all_strings["import-conflict-diff-identical-badge"] || "Identical";
            cardHead.appendChild(statusBadge);
        } else if (!pair.importedNote) {
            const statusBadge = document.createElement("span");
            statusBadge.className = "diff-note-status-badge diff-status-removed";
            statusBadge.textContent = all_strings["import-conflict-diff-only-existing"] || "Only in existing";
            cardHead.appendChild(statusBadge);
        } else if (!pair.existingNote) {
            const statusBadge = document.createElement("span");
            statusBadge.className = "diff-note-status-badge diff-status-added";
            statusBadge.textContent = all_strings["import-conflict-diff-only-imported"] || "Only in imported";
            cardHead.appendChild(statusBadge);
        }
        card.appendChild(cardHead);
    }

    const ex = pair.existingNote || {};
    const imp = pair.importedNote || {};
    const exCanon = canonicalizeNoteForComparison(ex);
    const impCanon = canonicalizeNoteForComparison(imp);

    const exEffectiveColour = exCanon.tagColour !== "none"
        ? exCanon.tagColour
        : normalizeTagColourValue(existingEntry && existingEntry["tag-colour"]);
    const impEffectiveColour = impCanon.tagColour !== "none"
        ? impCanon.tagColour
        : normalizeTagColourValue(importedEntry && importedEntry["tag-colour"]);

    const metaRows = [];
    if (exCanon.title !== impCanon.title || (exCanon.title !== "" && (!pair.existingNote || !pair.importedNote))) {
        metaRows.push({
            label: labelTitle,
            oldVal: pair.existingNote ? (exCanon.title || "—") : null,
            newVal: pair.importedNote ? (impCanon.title || "—") : null,
            changed: exCanon.title !== impCanon.title,
        });
    }
    if (exCanon.tagFolder !== impCanon.tagFolder) {
        metaRows.push({
            label: labelFolder,
            oldVal: pair.existingNote ? (exCanon.tagFolder || labelNoFolder) : null,
            newVal: pair.importedNote ? (impCanon.tagFolder || labelNoFolder) : null,
            changed: true,
        });
    }
    if (exCanon.attachments !== impCanon.attachments) {
        metaRows.push({
            label: all_strings["screenshot-label"] || "Screenshots",
            oldVal: pair.existingNote ? String(getNoteAttachments(ex).length) : null,
            newVal: pair.importedNote ? String(getNoteAttachments(imp).length) : null,
            changed: true,
        });
    }
    if (exEffectiveColour !== impEffectiveColour) {
        metaRows.push({
            label: labelColour,
            oldVal: pair.existingNote ? getLocalizedColourName(exEffectiveColour) : null,
            newVal: pair.importedNote ? getLocalizedColourName(impEffectiveColour) : null,
            changed: true,
        });
    }

    const exTagsRaw = Array.isArray(ex["tags-text"]) ? ex["tags-text"].map((t) => String(t).trim()).filter(Boolean) : [];
    const impTagsRaw = Array.isArray(imp["tags-text"]) ? imp["tags-text"].map((t) => String(t).trim()).filter(Boolean) : [];
    const exTagSet = new Set(exCanon.tags);
    const impTagSet = new Set(impCanon.tags);
    const tagsChanged = exCanon.tags.length !== impCanon.tags.length ||
        exCanon.tags.some((t, idx) => t !== impCanon.tags[idx]);

    const exDate = (ex["last-update"] || "").trim();
    const impDate = (imp["last-update"] || "").trim();
    const datesDifferent = exDate !== impDate && (exDate !== "" || impDate !== "");
    const pageContentChanged = exCanon.content !== impCanon.content;

    if (metaRows.length > 0 || tagsChanged || datesDifferent || pageContentChanged) {
        const metaBox = document.createElement("div");
        metaBox.className = "diff-meta-box";

        metaRows.forEach((mr) => {
            const mRow = document.createElement("div");
            mRow.className = "diff-meta-row";

            const mLabel = document.createElement("span");
            mLabel.className = "diff-meta-label";
            mLabel.textContent = mr.label;
            mRow.appendChild(mLabel);

            const mVals = document.createElement("div");
            mVals.className = "diff-meta-values";
            if (mr.oldVal !== null) {
                const oldChip = document.createElement("span");
                oldChip.className = "diff-meta-val diff-meta-removed";
                oldChip.textContent = `− ${mr.oldVal}`;
                mVals.appendChild(oldChip);
            }
            if (mr.oldVal !== null && mr.newVal !== null) {
                const arrow = document.createElement("span");
                arrow.className = "diff-meta-arrow";
                arrow.innerHTML = `<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><line x1="5" y1="12" x2="19" y2="12"></line><polyline points="13 6 19 12 13 18"></polyline></svg>`;
                mVals.appendChild(arrow);
            }
            if (mr.newVal !== null) {
                const newChip = document.createElement("span");
                newChip.className = "diff-meta-val diff-meta-added";
                newChip.textContent = `+ ${mr.newVal}`;
                mVals.appendChild(newChip);
            }
            mRow.appendChild(mVals);
            metaBox.appendChild(mRow);
        });

        if (tagsChanged) {
            const tRow = document.createElement("div");
            tRow.className = "diff-meta-row";
            const tLabel = document.createElement("span");
            tLabel.className = "diff-meta-label";
            tLabel.textContent = labelTags;
            tRow.appendChild(tLabel);

            const tVals = document.createElement("div");
            tVals.className = "diff-meta-values";
            const addedSeen = new Set();

            // Common tags first
            exTagsRaw.forEach((tag) => {
                const low = tag.toLowerCase();
                if (impTagSet.has(low) && !addedSeen.has(low)) {
                    addedSeen.add(low);
                    const chip = document.createElement("span");
                    chip.className = "diff-meta-val diff-meta-neutral";
                    chip.textContent = `#${tag}`;
                    tVals.appendChild(chip);
                }
            });
            // Removed tags (only in existing)
            exTagsRaw.forEach((tag) => {
                const low = tag.toLowerCase();
                if (!impTagSet.has(low)) {
                    const chip = document.createElement("span");
                    chip.className = "diff-meta-val diff-meta-removed";
                    chip.textContent = `− #${tag}`;
                    tVals.appendChild(chip);
                }
            });
            // Added tags (only in imported)
            impTagsRaw.forEach((tag) => {
                const low = tag.toLowerCase();
                if (!exTagSet.has(low)) {
                    const chip = document.createElement("span");
                    chip.className = "diff-meta-val diff-meta-added";
                    chip.textContent = `+ #${tag}`;
                    tVals.appendChild(chip);
                }
            });
            tRow.appendChild(tVals);
            metaBox.appendChild(tRow);
        }

        if (datesDifferent) {
            const dRow = document.createElement("div");
            dRow.className = "diff-meta-row diff-meta-row-subtle";
            const dLabel = document.createElement("span");
            dLabel.className = "diff-meta-label";
            dLabel.textContent = labelLastUpdate;
            dRow.appendChild(dLabel);

            const dVals = document.createElement("div");
            dVals.className = "diff-meta-values";
            if (exDate) {
                const exSpan = document.createElement("span");
                exSpan.className = "diff-meta-val diff-meta-neutral";
                exSpan.textContent = `${labelExisting}: ${exDate}`;
                dVals.appendChild(exSpan);
            }
            if (impDate) {
                const impSpan = document.createElement("span");
                impSpan.className = "diff-meta-val diff-meta-neutral";
                impSpan.textContent = `${labelImported}: ${impDate}`;
                dVals.appendChild(impSpan);
            }
            dRow.appendChild(dVals);
            metaBox.appendChild(dRow);
        }

        if (pageContentChanged) {
            const pRow = document.createElement("div");
            pRow.className = "diff-meta-row diff-meta-row-subtle";
            const pText = document.createElement("span");
            pText.className = "diff-meta-info-note";
            pText.textContent = all_strings["import-conflict-diff-page-content-changed"] || "Saved page content differs";
            pRow.appendChild(pText);
            metaBox.appendChild(pRow);
        }

        card.appendChild(metaBox);
    }

    const oldLines = pair.existingNote ? htmlToDiffLines(ex["notes"] || "") : [];
    const newLines = pair.importedNote ? htmlToDiffLines(imp["notes"] || "") : [];
    const plainDiffOps = computeLineDiff(oldLines, newLines);
    const hasPlainTextChanges = plainDiffOps.some((op) => op.type !== "equal");
    const rawHtmlDiffers = exCanon.notes !== impCanon.notes;

    let opsToRender = plainDiffOps;
    if (!hasPlainTextChanges && rawHtmlDiffers) {
        const notice = document.createElement("div");
        notice.className = "diff-info-banner";
        notice.textContent = all_strings["import-conflict-diff-formatting-only"] ||
            "Plain text is identical; showing HTML formatting differences:";
        card.appendChild(notice);
        const oldHtmlLines = exCanon.notes ? exCanon.notes.split("\n") : [];
        const newHtmlLines = impCanon.notes ? impCanon.notes.split("\n") : [];
        opsToRender = computeLineDiff(oldHtmlLines, newHtmlLines);
    } else if (!hasPlainTextChanges && !rawHtmlDiffers && !pair.identical) {
        const notice = document.createElement("div");
        notice.className = "diff-info-banner";
        notice.textContent = all_strings["import-conflict-diff-no-text-changes"] ||
            "Note text is identical (only metadata differs).";
        card.appendChild(notice);
    }

    if (opsToRender.length > 0) {
        const diffEl = viewMode === "side"
            ? renderSideBySideDiffTable(opsToRender, labelExisting, labelImported)
            : renderUnifiedLineDiffTable(opsToRender);
        card.appendChild(diffEl);
    }

    return card;
}

function showImportConflictsModal(conflicts, nonConflictCount, identicalCount, onConfirm, onCancel) {
    const section = document.getElementById("import-conflicts-section");
    const titleEl = document.getElementById("import-conflicts-title");
    const descEl = document.getElementById("import-conflicts-description");
    const identicalInfoEl = document.getElementById("import-conflicts-identical-info");
    const legendEl = document.getElementById("import-conflicts-options-legend");
    const applyAllLabel = document.getElementById("import-conflict-apply-all-label");
    const btnAllOverwrite = document.getElementById("import-conflict-all-overwrite");
    const btnAllSkip = document.getElementById("import-conflict-all-skip");
    const btnAllMerge = document.getElementById("import-conflict-all-merge");
    const listEl = document.getElementById("import-conflicts-list");
    const showMoreBtn = document.getElementById("import-conflicts-show-more-button");
    const cancelBtn = document.getElementById("cancel-import-conflicts-button");
    const applyBtn = document.getElementById("apply-import-conflicts-button");

    const diffSection = document.getElementById("import-conflict-diff-section");
    const diffCounterEl = document.getElementById("import-conflict-diff-counter");
    const diffTypeEl = document.getElementById("import-conflict-diff-type");
    const diffUrlEl = document.getElementById("import-conflict-diff-url");
    const diffViewUnifiedBtn = document.getElementById("import-conflict-diff-view-unified");
    const diffViewSideBtn = document.getElementById("import-conflict-diff-view-side");
    const diffNavWrap = document.getElementById("import-conflict-diff-nav");
    const diffPrevBtn = document.getElementById("import-conflict-diff-prev");
    const diffNextBtn = document.getElementById("import-conflict-diff-next");
    const diffCloseXBtn = document.getElementById("import-conflict-diff-close-x");
    const diffLegendExisting = document.getElementById("import-conflict-diff-legend-existing");
    const diffLegendImported = document.getElementById("import-conflict-diff-legend-imported");
    const diffBodyEl = document.getElementById("import-conflict-diff-body");
    const diffActOverwrite = document.getElementById("import-conflict-diff-action-overwrite");
    const diffActSkip = document.getElementById("import-conflict-diff-action-skip");
    const diffActMerge = document.getElementById("import-conflict-diff-action-merge");
    const diffActDesc = document.getElementById("import-conflict-diff-action-desc");
    const diffCloseBtn = document.getElementById("close-import-conflict-diff-button");

    if (!section || !listEl) return;

    const labelOverwrite = all_strings["import-conflict-overwrite"] || "Overwrite";
    const labelSkip = all_strings["import-conflict-skip"] || "Skip";
    const labelMerge = all_strings["import-conflict-merge"] || "Merge";
    const labelExisting = all_strings["import-conflict-existing-label"] || "Existing";
    const labelImported = all_strings["import-conflict-imported-label"] || "Imported";
    const labelCompare = all_strings["import-conflict-compare-button"] || "Compare";

    const actionDescriptions = {
        overwrite: all_strings["import-conflict-overwrite-description"] ||
            "Replaces the existing note with the imported one.",
        skip: all_strings["import-conflict-skip-description"] ||
            "Keeps the existing note and ignores the imported one.",
        merge: all_strings["import-conflict-merge-description"] ||
            "Combines both notes: appends different text (separated by ---), merges tags without duplicates, and preserves folder, colour, and newest date.",
    };

    if (titleEl) titleEl.textContent = all_strings["import-conflicts-title"] || "Import conflicts found";
    if (descEl) {
        const descTpl = all_strings["import-conflicts-description"] ||
            "{{conflicts}} conflicts found ({{new}} new notes will be imported). Choose how to handle existing notes:";
        descEl.textContent = descTpl
            .replaceAll("{{conflicts}}", String(conflicts.length))
            .replaceAll("{{new}}", String(nonConflictCount));
    }
    if (identicalInfoEl) {
        if ((identicalCount || 0) > 0) {
            const idTpl = all_strings["import-conflicts-identical-skipped"] ||
                "{{count}} identical notes have no conflicts and will remain unchanged.";
            identicalInfoEl.textContent = idTpl.replaceAll("{{count}}", String(identicalCount));
            identicalInfoEl.classList.remove("hidden");
        } else {
            identicalInfoEl.textContent = "";
            identicalInfoEl.classList.add("hidden");
        }
    }
    if (legendEl) {
        legendEl.innerHTML = "";
        [
            [labelOverwrite, actionDescriptions.overwrite],
            [labelSkip, actionDescriptions.skip],
            [labelMerge, actionDescriptions.merge],
        ].forEach(([name, desc]) => {
            const item = document.createElement("div");
            item.className = "import-conflicts-option-item";
            const nameEl = document.createElement("strong");
            nameEl.className = "import-conflicts-option-name";
            nameEl.textContent = `${name}: `;
            const descSpan = document.createElement("span");
            descSpan.textContent = desc;
            item.appendChild(nameEl);
            item.appendChild(descSpan);
            legendEl.appendChild(item);
        });
    }

    if (applyAllLabel) applyAllLabel.textContent = all_strings["import-conflict-apply-all-label"] || "Apply to all:";
    if (btnAllOverwrite) {
        btnAllOverwrite.value = labelOverwrite;
        btnAllOverwrite.title = actionDescriptions.overwrite;
    }
    if (btnAllSkip) {
        btnAllSkip.value = labelSkip;
        btnAllSkip.title = actionDescriptions.skip;
    }
    if (btnAllMerge) {
        btnAllMerge.value = labelMerge;
        btnAllMerge.title = actionDescriptions.merge;
    }
    if (cancelBtn) cancelBtn.value = all_strings["cancel-button"] || "Cancel";
    if (applyBtn) applyBtn.value = all_strings["import-conflict-apply-button"] || "Apply import";

    const getConflictKey = (c) => (c && c.conflictKey) ? c.conflictKey : (c ? c.url : "");

    let defaultAction = "skip";
    const resolutionsMap = new Map();
    for (let i = 0; i < conflicts.length; i++) {
        resolutionsMap.set(getConflictKey(conflicts[i]), defaultAction);
    }

    const updateApplyAllHighlight = (activeAction) => {
        [
            [btnAllOverwrite, "overwrite"],
            [btnAllSkip, "skip"],
            [btnAllMerge, "merge"],
        ].forEach(([btn, action]) => {
            if (!btn) return;
            if (action === activeAction) btn.classList.add("button-sel");
            else btn.classList.remove("button-sel");
        });
    };
    updateApplyAllHighlight(defaultAction);

    const typeLabels = {
        global: all_strings["global-label"] || "Global",
        domain: all_strings["domain-label"] || "Domain",
        subdomain: all_strings["subdomain-label"] || "Subdomain",
        page: all_strings["page-label"] || "Page",
    };

    const rowSelectByUrl = new Map();
    let activeDiffIndex = -1;
    let diffViewMode = "side";

    const closeDiffModal = (restoreConflictsList = true) => {
        if (diffSection) diffSection.style.display = "none";
        activeDiffIndex = -1;
        if (section && section.dataset) {
            delete section.dataset.hiddenForDiff;
        }
        if (restoreConflictsList && section) {
            section.style.display = "block";
        }
    };

    const syncDiffActionButtons = (action) => {
        [
            [diffActOverwrite, "overwrite"],
            [diffActSkip, "skip"],
            [diffActMerge, "merge"],
        ].forEach(([btn, act]) => {
            if (!btn) return;
            if (act === action) btn.classList.add("button-sel");
            else btn.classList.remove("button-sel");
        });
        if (diffActDesc) {
            diffActDesc.textContent = actionDescriptions[action] || "";
        }
    };

    const setSingleConflictResolution = (conflictKey, action) => {
        resolutionsMap.set(conflictKey, action);
        const sel = rowSelectByUrl.get(conflictKey);
        if (sel) sel.value = action;
        let allSame = true;
        for (let i = 0; i < conflicts.length; i++) {
            if (resolutionsMap.get(getConflictKey(conflicts[i])) !== action) {
                allSame = false;
                break;
            }
        }
        updateApplyAllHighlight(allSame ? action : null);
    };

    const renderConflictDiffView = () => {
        if (!diffSection || activeDiffIndex < 0 || activeDiffIndex >= conflicts.length) return;
        const c = conflicts[activeDiffIndex];

        if (diffCounterEl) {
            const tpl = all_strings["import-conflict-diff-title"] || "Conflict {{current}} of {{total}}";
            diffCounterEl.textContent = tpl
                .replaceAll("{{current}}", String(activeDiffIndex + 1))
                .replaceAll("{{total}}", String(conflicts.length));
        }
        if (diffTypeEl) {
            diffTypeEl.textContent = typeLabels[c.type] || c.type;
        }
        if (diffUrlEl) {
            const displayUrl = c.displayUrl || (c.url === "**global" ? (all_strings["global-label"] || "Global") : c.url);
            diffUrlEl.textContent = displayUrl;
            diffUrlEl.title = displayUrl;
        }
        if (diffViewUnifiedBtn) {
            diffViewUnifiedBtn.textContent = all_strings["import-conflict-diff-view-unified"] || "Row by row";
            diffViewUnifiedBtn.classList.toggle("active", diffViewMode === "unified");
        }
        if (diffViewSideBtn) {
            diffViewSideBtn.textContent = all_strings["import-conflict-diff-view-side-by-side"] || "Side by side";
            diffViewSideBtn.classList.toggle("active", diffViewMode === "side");
        }
        if (diffNavWrap) {
            diffNavWrap.classList.toggle("hidden", conflicts.length <= 1);
        }
        if (diffPrevBtn) {
            const prevLabel = all_strings["import-conflict-diff-prev-button"] || "Previous";
            diffPrevBtn.disabled = activeDiffIndex <= 0;
            diffPrevBtn.title = prevLabel;
            if (typeof diffPrevBtn.setAttribute === "function") diffPrevBtn.setAttribute("aria-label", prevLabel);
        }
        if (diffNextBtn) {
            const nextLabel = all_strings["import-conflict-diff-next-button"] || "Next";
            diffNextBtn.disabled = activeDiffIndex >= conflicts.length - 1;
            diffNextBtn.title = nextLabel;
            if (typeof diffNextBtn.setAttribute === "function") diffNextBtn.setAttribute("aria-label", nextLabel);
        }
        if (diffCloseXBtn) {
            const closeLabel = all_strings["close-button"] || "Close";
            diffCloseXBtn.title = closeLabel;
            if (typeof diffCloseXBtn.setAttribute === "function") diffCloseXBtn.setAttribute("aria-label", closeLabel);
        }
        if (diffLegendExisting) {
            diffLegendExisting.textContent = `− ${labelExisting}`;
        }
        if (diffLegendImported) {
            diffLegendImported.textContent = `+ ${labelImported}`;
        }
        if (diffActOverwrite) {
            diffActOverwrite.value = labelOverwrite;
            diffActOverwrite.title = actionDescriptions.overwrite;
        }
        if (diffActSkip) {
            diffActSkip.value = labelSkip;
            diffActSkip.title = actionDescriptions.skip;
        }
        if (diffActMerge) {
            diffActMerge.value = labelMerge;
            diffActMerge.title = actionDescriptions.merge;
        }
        if (diffCloseBtn) {
            diffCloseBtn.value = all_strings["close-button"] || "Close";
        }

        const cKey = getConflictKey(c);
        const currentAction = resolutionsMap.get(cKey) || defaultAction;
        syncDiffActionButtons(currentAction);

        if (diffBodyEl) {
            diffBodyEl.innerHTML = "";
            if (c.existingNote !== undefined || c.importedNote !== undefined) {
                diffBodyEl.appendChild(
                    renderConflictNoteDiffCard(
                        {existingNote: c.existingNote || null, importedNote: c.importedNote || null, identical: false},
                        0,
                        1,
                        diffViewMode,
                        c.existingEntry,
                        c.importedEntry
                    )
                );
            } else {
                const pairs = getRelevantConflictNotePairs(c.existingEntry, c.importedEntry);
                for (let p = 0; p < pairs.length; p++) {
                    diffBodyEl.appendChild(
                        renderConflictNoteDiffCard(pairs[p], p, pairs.length, diffViewMode, c.existingEntry, c.importedEntry)
                    );
                }
            }
            diffBodyEl.scrollTop = 0;
        }
    };

    const openConflictDiffModal = (idx) => {
        if (!diffSection || idx < 0 || idx >= conflicts.length) return;
        activeDiffIndex = idx;
        renderConflictDiffView();
        if (section) {
            if (section.dataset) section.dataset.hiddenForDiff = "true";
            section.style.display = "none";
        }
        diffSection.style.display = "block";
    };

    if (diffViewUnifiedBtn) {
        diffViewUnifiedBtn.onclick = () => {
            diffViewMode = "unified";
            renderConflictDiffView();
        };
    }
    if (diffViewSideBtn) {
        diffViewSideBtn.onclick = () => {
            diffViewMode = "side";
            renderConflictDiffView();
        };
    }
    if (diffPrevBtn) {
        diffPrevBtn.onclick = () => {
            if (activeDiffIndex > 0) {
                activeDiffIndex--;
                renderConflictDiffView();
            }
        };
    }
    if (diffNextBtn) {
        diffNextBtn.onclick = () => {
            if (activeDiffIndex < conflicts.length - 1) {
                activeDiffIndex++;
                renderConflictDiffView();
            }
        };
    }
    if (diffCloseXBtn) diffCloseXBtn.onclick = () => closeDiffModal(true);
    if (diffCloseBtn) diffCloseBtn.onclick = () => closeDiffModal(true);
    if (diffSection) {
        diffSection.onclick = (e) => {
            if (e.target === diffSection) closeDiffModal(true);
        };
    }
    [
        [diffActOverwrite, "overwrite"],
        [diffActSkip, "skip"],
        [diffActMerge, "merge"],
    ].forEach(([btn, action]) => {
        if (!btn) return;
        btn.onclick = () => {
            if (activeDiffIndex < 0 || activeDiffIndex >= conflicts.length) return;
            setSingleConflictResolution(getConflictKey(conflicts[activeDiffIndex]), action);
            syncDiffActionButtons(action);
        };
    });

    if (diffSection && diffSection._keydownHandler) {
        document.removeEventListener("keydown", diffSection._keydownHandler);
        diffSection._keydownHandler = null;
    }
    const onDiffKeyDown = (e) => {
        if (!diffSection || diffSection.style.display !== "block") return;
        const tag = e.target && e.target.tagName ? e.target.tagName.toLowerCase() : "";
        if (tag === "input" || tag === "textarea" || tag === "select") return;
        if (e.key === "ArrowLeft" && activeDiffIndex > 0) {
            e.preventDefault();
            activeDiffIndex--;
            renderConflictDiffView();
        } else if (e.key === "ArrowRight" && activeDiffIndex < conflicts.length - 1) {
            e.preventDefault();
            activeDiffIndex++;
            renderConflictDiffView();
        }
    };
    if (diffSection) diffSection._keydownHandler = onDiffKeyDown;
    document.addEventListener("keydown", onDiffKeyDown);
    const cleanupListeners = () => {
        document.removeEventListener("keydown", onDiffKeyDown);
        if (diffSection) diffSection._keydownHandler = null;
        closeDiffModal(false);
    };

    listEl.innerHTML = "";
    const BATCH_SIZE = 100;
    let renderedCount = 0;

    const renderMoreConflicts = () => {
        const frag = document.createDocumentFragment();
        const end = Math.min(renderedCount + BATCH_SIZE, conflicts.length);
        for (let i = renderedCount; i < end; i++) {
            const c = conflicts[i];
            const conflictIdx = i;
            const row = document.createElement("div");
            row.className = "import-conflict-row";

            const info = document.createElement("div");
            info.className = "import-conflict-info import-conflict-info-clickable";
            info.title = labelCompare;
            info.onclick = () => openConflictDiffModal(conflictIdx);

            const headerLine = document.createElement("div");
            headerLine.className = "import-conflict-header";

            const badge = document.createElement("span");
            badge.className = "import-conflict-type";
            badge.textContent = typeLabels[c.type] || c.type;
            headerLine.appendChild(badge);

            const urlSpan = document.createElement("span");
            urlSpan.className = "import-conflict-url";
            urlSpan.textContent = c.displayUrl || (c.url === "**global" ? (all_strings["global-label"] || "Global") : c.url);
            urlSpan.title = urlSpan.textContent;
            headerLine.appendChild(urlSpan);
            info.appendChild(headerLine);

            const previews = document.createElement("div");
            previews.className = "import-conflict-previews";
            let existingSnippet;
            let importedSnippet;
            if (c.existingNote !== undefined || c.importedNote !== undefined) {
                existingSnippet = getSingleNotePreviewSnippet(c.existingNote);
                importedSnippet = getSingleNotePreviewSnippet(c.importedNote);
            } else {
                const relevantPairs = getRelevantConflictNotePairs(c.existingEntry, c.importedEntry);
                const primaryPair = relevantPairs.length > 0 ? relevantPairs[0] : null;
                existingSnippet = primaryPair
                    ? getSingleNotePreviewSnippet(primaryPair.existingNote)
                    : getEntryPreviewSnippet(c.existingEntry);
                importedSnippet = primaryPair
                    ? getSingleNotePreviewSnippet(primaryPair.importedNote)
                    : getEntryPreviewSnippet(c.importedEntry);
            }

            const existingLine = document.createElement("div");
            existingLine.className = "import-conflict-preview-line";
            existingLine.textContent = `${labelExisting}: ${existingSnippet}`;
            previews.appendChild(existingLine);

            const importedLine = document.createElement("div");
            importedLine.className = "import-conflict-preview-line";
            importedLine.textContent = `${labelImported}: ${importedSnippet}`;
            previews.appendChild(importedLine);

            info.appendChild(previews);

            const actionsWrap = document.createElement("div");
            actionsWrap.className = "import-conflict-actions";

            const compareBtn = document.createElement("button");
            compareBtn.type = "button";
            compareBtn.className = "import-conflict-compare-btn";
            compareBtn.textContent = labelCompare;
            compareBtn.onclick = (e) => {
                e.stopPropagation();
                openConflictDiffModal(conflictIdx);
            };
            actionsWrap.appendChild(compareBtn);

            const cKey = getConflictKey(c);
            const select = document.createElement("select");
            select.className = "import-conflict-select";
            select.dataset.conflictUrl = cKey;
            [
                ["overwrite", labelOverwrite],
                ["skip", labelSkip],
                ["merge", labelMerge],
            ].forEach(([val, txt]) => {
                const opt = document.createElement("option");
                opt.value = val;
                opt.textContent = txt;
                select.appendChild(opt);
            });
            select.value = resolutionsMap.get(cKey) || defaultAction;
            select.onchange = function () {
                setSingleConflictResolution(cKey, this.value);
            };
            rowSelectByUrl.set(cKey, select);
            actionsWrap.appendChild(select);

            row.appendChild(info);
            row.appendChild(actionsWrap);
            frag.appendChild(row);
        }
        listEl.appendChild(frag);
        renderedCount = end;

        if (showMoreBtn) {
            const remaining = conflicts.length - renderedCount;
            if (remaining > 0) {
                const tpl = all_strings["import-conflict-show-more-button"] || "Show more ({{remaining}} remaining)";
                showMoreBtn.value = tpl.replaceAll("{{remaining}}", String(remaining));
                showMoreBtn.classList.remove("hidden");
            } else {
                showMoreBtn.classList.add("hidden");
            }
        }
    };

    const applyActionToAll = (action) => {
        defaultAction = action;
        for (let i = 0; i < conflicts.length; i++) {
            resolutionsMap.set(getConflictKey(conflicts[i]), action);
        }
        listEl.querySelectorAll(".import-conflict-select").forEach((sel) => {
            sel.value = action;
        });
        updateApplyAllHighlight(action);
        if (activeDiffIndex >= 0 && activeDiffIndex < conflicts.length) {
            syncDiffActionButtons(action);
        }
    };

    if (btnAllOverwrite) btnAllOverwrite.onclick = () => applyActionToAll("overwrite");
    if (btnAllSkip) btnAllSkip.onclick = () => applyActionToAll("skip");
    if (btnAllMerge) btnAllMerge.onclick = () => applyActionToAll("merge");
    if (showMoreBtn) showMoreBtn.onclick = renderMoreConflicts;

    if (cancelBtn) {
        cancelBtn.onclick = function () {
            cleanupListeners();
            section.style.display = "none";
            if (typeof onCancel === "function") onCancel();
        };
    }

    if (applyBtn) {
        applyBtn.onclick = function () {
            cleanupListeners();
            section.style.display = "none";
            if (typeof onConfirm === "function") onConfirm(resolutionsMap, defaultAction);
        };
    }

    renderMoreConflicts();
    showBackgroundOpacity();
    section.style.display = "block";
}

function importAllNotes(from_file = false) {
    document.getElementById("import-now-all-notes-button").value = all_strings["import-now-button"];

    chrome.storage.local
        .get(["storage", "settings", "websites", "sticky-notes-coords", "sticky-notes-sizes", "sticky-notes-opacity", "last-update",])
        .then((result) => {
            let jsonImportElement = document.getElementById("json-import");

            document.getElementById("import-from-file-button").value = all_strings["import-notes-from-file-button"];

            //console.log(JSON.stringify(result));
            if (show_conversion_message_attention) {
                if (document.getElementById("import-now-all-notes-from-local-button")) {
                    document.getElementById("import-now-all-notes-from-local-button").onclick = function () {
                        result["notefox"] = {};
                        result["notefox"]["version"] = "3.2";
                        result["storage"] = "sync";
                        result["sticky-notes"] = {};
                        result["sticky-notes"]["coords"] = result["sticky-notes-coords"];
                        result["sticky-notes"]["sizes"] = result["sticky-notes-sizes"];
                        result["sticky-notes"]["opacity"] = result["sticky-notes-opacity"];
                        delete result["sticky-notes-coords"];
                        delete result["sticky-notes-sizes"];
                        delete result["sticky-notes-opacity"];
                        jsonImportElement.value = JSON.stringify(result);

                        sendTelemetry("import-now-all-notes-from-local-button-clicked", "settings.js::importAllNotes");
                    };
                }
            } else {
                if (document.getElementById("import-now-all-notes-from-local-button")) document
                    .getElementById("import-now-all-notes-from-local-button")
                    .remove();
            }

            if (result["last-update"] === undefined || result["last-update"] === null) result["last-update"] = getDate(); else result["last-update"] = correctDatetime(result["last-update"]);

            let n_errors = 0;
            showBackgroundOpacity();
            document.getElementById("import-section").style.display = "block";
            jsonImportElement.value = "";
            jsonImportElement.focus();

            document.getElementById("cancel-import-all-notes-button").onclick = function () {
                hideBackgroundOpacity();
                document.getElementById("import-section").style.display = "none";
                sendTelemetry("cancel-import-all-notes-button-clicked", "settings.js::importAllNotes");
            };
            document.getElementById("import-now-all-notes-button").onclick = function () {
                let value = jsonImportElement.value;

                const showImportError = (description) => {
                    let errorSubSection = document.createElement("div");
                    errorSubSection.classList.add("sub-section", "background-light-red");
                    errorSubSection.id = "error-message-" + n_errors;
                    errorSubSection.textContent = "Error: " + description;
                    setTimeout(function () {
                        errorSubSection.remove();
                    }, 10000);
                    n_errors++;

                    let mainSection = document.getElementById("import-sub-sections");
                    mainSection.insertBefore(errorSubSection, mainSection.childNodes[0]);
                };
                const importFailed = (err) => {
                    disableAside = false;
                    document.getElementById("cancel-import-all-notes-button").style.display = "inline-block";
                    document.getElementById("import-from-file-button").style.display = "inline-block";
                    document.getElementById("import-now-all-notes-button").disabled = false;
                    document.getElementById("cancel-import-all-notes-button").disabled = false;
                    document.getElementById("import-now-all-notes-button").value = all_strings["import-now-button"];
                    document.getElementById("loading-importing").classList.add("hidden");
                    showBackgroundOpacity();
                    document.getElementById("import-section").style.display = "block";
                    showImportError(err.message);
                    console.error("E10: " + err);
                    onError("settings.js::importAllNotes", err.message);
                };

                if (value.replaceAll(" ", "") !== "") {
                    let error = false;
                    let error_description = "";
                    try {
                        //json_to_export = {"notefox": notefox_json, "websites": websites_json, "settings": settings_json, "sticky-notes": sticky_notes_json};
                        let json_to_import_temp = JSON.parse(value);
                        let continue_ok = false;
                        let cancel = false;
                        let importedWebsites = {};
                        let hasImportedSettings = false;
                        let importedSettings = null;
                        let hasImportedSticky = false;
                        let importedSticky = {};

                        if (json_to_import_temp["notefox"] === undefined || (json_to_import_temp["notefox"] !== undefined && json_to_import_temp["notefox"]["version"] === undefined)) {
                            //version before 2.0 (export in a different way)
                            cancel = !confirm(all_strings["notefox-version-too-old-try-to-import-data-anyway"]);
                            if (!cancel) {
                                importedWebsites = json_to_import_temp;
                            }
                        }
                        if (json_to_import_temp["notefox"] !== undefined) {
                            let check_version = checkTwoVersions(json_to_import_temp["notefox"]["version"], "3.3.1.8");
                            if (check_version === "<") {
                                cancel = !confirm(all_strings["notefox-version-different-try-to-import-data-anyway"]);
                                continue_ok = !cancel;
                            } else {
                                continue_ok = true;
                            }
                        } else if (!cancel) {
                            cancel = !confirm(all_strings["notefox-version-different-try-to-import-data-anyway"]);
                            continue_ok = !cancel;
                        }

                        if (continue_ok) {
                            if (json_to_import_temp["notefox"] !== undefined && json_to_import_temp["websites"] !== undefined) {
                                importedWebsites = json_to_import_temp["websites"];
                            }
                            if (json_to_import_temp["notefox"] !== undefined && json_to_import_temp["settings"] !== undefined) {
                                hasImportedSettings = true;
                                importedSettings = cloneNoteData(json_to_import_temp["settings"]);
                                for (let setting in importedSettings) {
                                    if (importedSettings[setting] === "yes") importedSettings[setting] = true;
                                    else if (importedSettings[setting] === "no") importedSettings[setting] = false;
                                }
                            }
                            if (json_to_import_temp["notefox"] !== undefined && json_to_import_temp["sticky-notes"] !== undefined) {
                                hasImportedSticky = true;
                                if (json_to_import_temp["sticky-notes"].coords !== undefined) importedSticky.coords = json_to_import_temp["sticky-notes"].coords;
                                if (json_to_import_temp["sticky-notes"].sizes !== undefined) importedSticky.sizes = json_to_import_temp["sticky-notes"].sizes;
                                if (json_to_import_temp["sticky-notes"].opacity !== undefined) importedSticky.opacity = json_to_import_temp["sticky-notes"].opacity;

                                if (importedSticky.coords === undefined || importedSticky.coords === null) importedSticky.coords = {x: "20px", y: "20px"};
                                if (importedSticky.sizes === undefined || importedSticky.sizes === null) importedSticky.sizes = {w: "300px", h: "300px"};
                                if (importedSticky.opacity === undefined || importedSticky.opacity === null) importedSticky.opacity = {value: 0.7};
                            }

                            const importedArchive = (json_to_import_temp["notefox"] !== undefined && json_to_import_temp["websites-archive"] !== undefined && json_to_import_temp["websites-archive"] !== null)
                                ? json_to_import_temp["websites-archive"]
                                : {};
                            const importedLabelsRegistry = (json_to_import_temp["notefox"] !== undefined && json_to_import_temp["labels-registry"] !== undefined)
                                ? json_to_import_temp["labels-registry"]
                                : null;

                            browser.storage.local
                                .get(["storage"])
                                .then((resultSyncOrLocalToUse) => {
                                    let storageTemp;
                                    if (json_to_import_temp["storage"] !== undefined) storageTemp = json_to_import_temp["storage"];
                                    if (storageTemp === undefined && resultSyncOrLocalToUse["storage"] !== undefined) storageTemp = resultSyncOrLocalToUse["storage"];
                                    else if (storageTemp !== "sync" && storageTemp !== "local") storageTemp = "local";

                                    const getExistingData = () => sync_local.get(["websites", "websites-archive", "labels-registry", "settings"]);
                                    const startImport = () => getExistingData()
                                        .then((existingData) => {
                                            const existingDataString = JSON.stringify(existingData);
                                            const existingWebsites = (existingData && existingData["websites"]) ? existingData["websites"] : {};
                                            const existingArchive = (existingData && existingData["websites-archive"]) ? existingData["websites-archive"] : {};
                                            const existingRegistry = normalizeLabelsRegistry(existingData && existingData["labels-registry"]);

                                            //a note which is already here, only on the other side of the archive, is not a new note
                                            const activeToImport = removeNotesFoundIn(importedWebsites, existingArchive);
                                            const archiveToImport = removeNotesFoundIn(importedArchive, existingWebsites);

                                            const activeDetection = detectImportConflicts(existingWebsites, activeToImport.websites);
                                            const archiveDetection = detectImportConflicts(existingArchive, archiveToImport.websites);

                                            const ARCHIVE_KEY_PREFIX = "archive\u0000";
                                            const combinedConflicts = activeDetection.conflicts.concat(
                                                archiveDetection.conflicts.map((c) => Object.assign({}, c, {
                                                    conflictKey: ARCHIVE_KEY_PREFIX + (c.conflictKey || c.url),
                                                    url: ARCHIVE_KEY_PREFIX + c.url,
                                                    displayUrl: `[${all_strings["archive-tab-label"] || "Archive"}] ${c.url === "**global" ? (all_strings["global-label"] || "Global") : c.url}`,
                                                }))
                                            );
                                            const totalNonConflict = activeDetection.newNotesCount + archiveDetection.newNotesCount;
                                            const totalIdentical = activeDetection.identicalCount + archiveDetection.identicalCount + activeToImport.removedCount + archiveToImport.removedCount;

                                            const finalizeImport = (resolutionsMap, defaultAction) => {
                                                const activeRes = new Map();
                                                const archiveRes = new Map();
                                                if (resolutionsMap && typeof resolutionsMap.forEach === "function") {
                                                    resolutionsMap.forEach((act, k) => {
                                                        if (k.startsWith(ARCHIVE_KEY_PREFIX)) {
                                                            archiveRes.set(k.substring(ARCHIVE_KEY_PREFIX.length), act);
                                                        } else {
                                                            activeRes.set(k, act);
                                                        }
                                                    });
                                                }

                                                const activeApplied = applyImportWithResolutions(
                                                    existingWebsites,
                                                    activeToImport.websites,
                                                    activeRes,
                                                    defaultAction
                                                );
                                                const archiveApplied = applyImportWithResolutions(
                                                    existingArchive,
                                                    archiveToImport.websites,
                                                    archiveRes,
                                                    defaultAction
                                                );

                                                const stats = {
                                                    imported: activeApplied.stats.imported + archiveApplied.stats.imported,
                                                    overwritten: activeApplied.stats.overwritten + archiveApplied.stats.overwritten,
                                                    skipped: activeApplied.stats.skipped + archiveApplied.stats.skipped,
                                                    merged: activeApplied.stats.merged + archiveApplied.stats.merged,
                                                    unchanged: totalIdentical,
                                                };

                                                const mergedRegistry = importedLabelsRegistry
                                                    ? addLabelsToRegistry(existingRegistry, normalizeLabelsRegistry(importedLabelsRegistry))
                                                    : existingRegistry;

                                                websites_json = activeApplied.websites;
                                                websites_json_to_show = websites_json;
                                                if (hasImportedSettings) {
                                                    settings_json = importedSettings;
                                                } else if (existingData && existingData["settings"] !== undefined) {
                                                    settings_json = existingData["settings"];
                                                }

                                                disableAside = true;
                                                document.getElementById("cancel-import-all-notes-button").style.display = "none";
                                                document.getElementById("import-from-file-button").style.display = "none";

                                                browser.storage.local
                                                    .set({storage: storageTemp})
                                                    .then(() => {
                                                        checkSyncLocal();

                                                        document.getElementById("import-now-all-notes-button").disabled = true;
                                                        document.getElementById("cancel-import-all-notes-button").disabled = true;
                                                        document.getElementById("import-now-all-notes-button").value = all_strings["importing-button"];
                                                        if (document.getElementById("loading-importing").classList.contains("hidden")) {
                                                            document.getElementById("loading-importing").classList.remove("hidden");
                                                        }

                                                        const payload = {
                                                            websites: websites_json,
                                                            "websites-archive": archiveApplied.websites,
                                                            "labels-registry": mergedRegistry,
                                                            settings: settings_json,
                                                            "last-update": getDate(),
                                                        };
                                                        if (hasImportedSticky) {
                                                            payload["sticky-notes-coords"] = importedSticky.coords;
                                                            payload["sticky-notes-sizes"] = importedSticky.sizes;
                                                            payload["sticky-notes-opacity"] = importedSticky.opacity;
                                                        }

                                                        importAttachmentImages(json_to_import_temp["attachments"])
                                                            .then(() => sync_local.set(payload))
                                                            .then(function () {
                                                                browser.storage.local.set({storage: storageTemp});

                                                                disableAside = false;
                                                                document.getElementById("cancel-import-all-notes-button").style.display = "inline-block";
                                                                document.getElementById("import-from-file-button").style.display = "inline-block";
                                                                document.getElementById("import-now-all-notes-button").disabled = false;
                                                                document.getElementById("cancel-import-all-notes-button").disabled = false;
                                                                document.getElementById("import-now-all-notes-button").value = all_strings["imported-button"];

                                                                document.getElementById("import-section").style.display = "none";
                                                                document.getElementById("loading-importing").classList.add("hidden");

                                                                browser.runtime.sendMessage({"updated": true});
                                                                loaded();
                                                                showImportSummaryModal(stats);
                                                            })
                                                            .catch(importFailed);
                                                    })
                                                    .catch(importFailed);
                                            };

                                            if (combinedConflicts.length > 0) {
                                                document.getElementById("import-section").style.display = "none";
                                                showImportConflictsModal(
                                                    combinedConflicts,
                                                    totalNonConflict,
                                                    totalIdentical,
                                                    (resolutionsMap, defaultAction) => {
                                                        getExistingData()
                                                            .then((currentData) => {
                                                                //notes changed while the conflicts were shown: look for them again
                                                                if (JSON.stringify(currentData) !== existingDataString) return startImport();
                                                                finalizeImport(resolutionsMap, defaultAction);
                                                            })
                                                            .catch(importFailed);
                                                    },
                                                    () => {
                                                        hideBackgroundOpacity();
                                                    }
                                                );
                                            } else {
                                                finalizeImport(new Map(), "overwrite");
                                            }
                                        });
                                    return startImport();
                                })
                                .catch(importFailed);
                        }

                        if (!continue_ok && !cancel) {
                            error = true;
                            error_description = "One or more parameters are not correct and it's not possible import data.";
                        }
                        //console.log(JSON.stringify(json_to_export_temp));
                    } catch (e) {
                        //console.log("Error: " + e.toString());
                        error = true;
                        error_description = e.toString();
                    }

                    if (error) {
                        showImportError(error_description);
                    }
                }
            };

            if (from_file) {
                importFromFile();
            }
        });
}

function importFromFile() {
    try {
        let input = document.getElementById("import-from-file-input-hidden");
        input.value = ""; //Reset to empty
        input.onchange = function (e) {
            const file = this.files[0];
            //console.log(file);
            if (file === undefined || file.name === "") {
                return;
            }
            const isJsonFile = file.type === "application/json" || file.name.toLowerCase().endsWith(".json");
            if (!isJsonFile) {
                return;
            }

            const filename = file.name;

            const fileReaderOnLoadHandler = function () {
                let data = undefined;
                try {
                    data = JSON.parse(this.result);
                    //console.log(data);

                    document.getElementById("json-import").value = JSON.stringify(data);
                    document.getElementById("import-now-all-notes-button").click();
                } catch (e) {
                    console.error(`I-E2: ${e}`);
                    onError("settings.js::importFromFile::I-E2", e.message);
                }
            };

            const fr = new FileReader();
            fr.onload = fileReaderOnLoadHandler;
            fr.readAsText(file);
        };
        input.click();
    } catch (e) {
        console.error(`I-E1: ${e}`);
        onError("settings.js::importFromFile::I-E1", e.message);
    }
}

function exportAllNotes(to_file = false) {
    showBackgroundOpacity();
    chrome.storage.local.get(["storage"]).then((getStorageTemp) => {
        sync_local
            .get(["sticky-notes-coords", "sticky-notes-opacity", "sticky-notes-sizes", "websites", "websites-archive", "labels-registry", "last-update",])
            .then(async (result) => {
                // Handle the result
                let sticky_notes = {};
                sticky_notes.coords = result["sticky-notes-coords"];
                sticky_notes.sizes = result["sticky-notes-sizes"];
                sticky_notes.opacity = result["sticky-notes-opacity"];

                let websites_json = result["websites"];
                let websites_archive_json = result["websites-archive"] || {};
                let labels_registry_json = normalizeLabelsRegistry(result["labels-registry"]);

                if (sticky_notes.coords === undefined && sticky_notes.coords === null) {
                    sticky_notes.coords = {x: "20px", y: "20px"};
                }
                if (sticky_notes.sizes === undefined || sticky_notes.sizes === null) {
                    sticky_notes.sizes = {w: "300px", h: "300px"};
                }
                if (sticky_notes.opacity === undefined || sticky_notes.opacity === null) {
                    sticky_notes.opacity = {value: 0.7};
                }
                sticky_notes.opacity.value = Number.parseFloat(sticky_notes.opacity.value).toFixed(2);

                //console.log(JSON.stringify(result));

                let lastUpdateToExport = result["last-update"];
                if (lastUpdateToExport === undefined || lastUpdateToExport === null) lastUpdateToExport = getDate(); else lastUpdateToExport = correctDatetime(lastUpdateToExport);

                json_to_export = {};
                for (setting in settings_json) {
                    if (settings_json[setting] === "yes") settings_json[setting] = true; else if (settings_json[setting] === "no") settings_json[setting] = false;
                }

                //console.log("QAZ-15")
                json_to_export = {
                    notefox: notefox_json,
                    settings: settings_json,
                    websites: websites_json,
                    "websites-archive": websites_archive_json,
                    "labels-registry": labels_registry_json,
                    "sticky-notes": sticky_notes,
                    storage: getStorageTemp["storage"],
                    "last-update": lastUpdateToExport,
                    //the screenshots attached to the notes, so that the backup is complete also without an account
                    "attachments": await getAttachmentImages(collectAttachmentIds(websites_json, websites_archive_json)),
                };
                document.getElementById("export-section").style.display = "block";
                document.getElementById("json-export").value = JSON.stringify(json_to_export);

                document.getElementById("cancel-export-all-notes-button").onclick = function () {
                    hideBackgroundOpacity();
                    document.getElementById("export-section").style.display = "none";

                    document.getElementById("cancel-export-all-notes-button").value = all_strings["cancel-button"];
                    document.getElementById("copy-now-all-notes-button").value = all_strings["copy-now-button"];

                    sendTelemetry("cancel-export-all-notes-button-clicked", "settings.js::exportAllNotes");
                };
                document.getElementById("copy-now-all-notes-button").onclick = function () {
                    document.getElementById("cancel-export-all-notes-button").value = all_strings["close-button"];
                    document.getElementById("copy-now-all-notes-button").value = all_strings["copied-button"];

                    document.getElementById("json-export").value = JSON.stringify(json_to_export);
                    document.getElementById("json-export").select();
                    document.execCommand("copy");

                    sendTelemetry("copy-now-all-notes-button-clicked", "settings.js::exportAllNotes");
                };

                document.getElementById("export-to-file-button").value = all_strings["export-notes-to-file-button"];
                if (to_file) {
                    exportToFile();
                }
            })
            .catch((e) => {
                console.error(`E-E2: ${e}`);
                onError("settings.js::exportAllNotes", e.message);
            });
    });
}

function exportErrorLogs(to_file = false) {
    showBackgroundOpacity();
    chrome.storage.local.get(["storage"]).then((getStorageTemp) => {
        chrome.storage.local
            .get("error-logs")
            .then((result) => {
                let error_logs = result["error-logs"];
                if (error_logs === undefined || error_logs === null) {
                    error_logs = [];
                }

                //console.log("QAZ-15")
                json_to_export = {
                    notefox: notefox_json, settings: settings_json, errors: error_logs,
                };
                document.getElementById("show-error-logs-section").style.display = "block";
                document.getElementById("json-show-error-logs").value = JSON.stringify(json_to_export);

                document.getElementById("cancel-show-error-logs-button").onclick = function () {
                    hideBackgroundOpacity();
                    document.getElementById("show-error-logs-section").style.display = "none";

                    document.getElementById("cancel-show-error-logs-button").value = all_strings["cancel-button"];
                    document.getElementById("copy-now-show-error-logs-button").value = all_strings["copy-now-button"];

                    sendTelemetry("cancel-show-error-logs-button-clicked", "settings.js::exportErrorLogs");
                };
                document.getElementById("copy-now-show-error-logs-button").onclick = function () {
                    document.getElementById("cancel-show-error-logs-button").value = all_strings["close-button"];
                    document.getElementById("copy-now-show-error-logs-button").value = all_strings["copied-button"];

                    document.getElementById("json-show-error-logs").value = JSON.stringify(json_to_export);
                    document.getElementById("json-show-error-logs").select();
                    document.execCommand("copy");

                    sendTelemetry("copy-now-show-error-logs-button-clicked", "settings.js::exportErrorLogs");
                };

                document.getElementById("show-error-logs-to-file-button").value = all_strings["show-error-logs-to-file-button"];
                if (to_file) {
                    exportToFileErrorLogs();
                }
            })
            .catch((e) => {
                console.error(`E-E2: ${e}`);
                onError("settings.js::exportErrorLogs", e.message);
            });
    });
}

function exportToFileErrorLogs() {
    const data = JSON.stringify(json_to_export);
    const blob = new Blob([data], {type: "application/json"});

    const today = new Date();
    const year = today.getFullYear();
    const month = String(today.getMonth() + 1).padStart(2, "0"); // Month is 0-based, so add 1
    const day = String(today.getDate()).padStart(2, "0");

    const formattedDate = `${year}_${month}_${day}`;

    chrome.downloads.download({
        url: URL.createObjectURL(blob),
        filename: "notefox_error_logs_" + formattedDate + "_" + Date.now() + ".json",
        saveAs: false, // Show the file save dialog
    });

    setTimeout(function () {
        if (document.getElementById("show-error-logs-section").style.display !== "none") {
            document.getElementById("cancel-show-error-logs-button").click();
        }
    }, 1000);

    document.getElementById("cancel-show-error-logs-button").value = all_strings["close-button"];
    document.getElementById("show-error-logs-to-file-button").value = all_strings["exported-notes-to-file-button"];
}

function exportToFile() {
    const data = JSON.stringify(json_to_export);
    const blob = new Blob([data], {type: "application/json"});

    const today = new Date();
    const year = today.getFullYear();
    const month = String(today.getMonth() + 1).padStart(2, "0"); // Month is 0-based, so add 1
    const day = String(today.getDate()).padStart(2, "0");

    const formattedDate = `${year}_${month}_${day}`;

    chrome.downloads.download({
        url: URL.createObjectURL(blob),
        filename: "notefox_" + notefox_json.version.toString() + "_" + formattedDate + "_" + Date.now() + ".json",
        saveAs: false, // Show the file save dialog
    });

    setTimeout(function () {
        if (document.getElementById("export-section").style.display !== "none") {
            document.getElementById("cancel-export-all-notes-button").click();
        }
    }, 1000);

    document.getElementById("cancel-export-all-notes-button").value = all_strings["close-button"];
    document.getElementById("export-to-file-button").value = all_strings["exported-notes-to-file-button"];
}

function deleteErrorLogs() {
    let confirmationDeleteErrorLogs = confirm(all_strings["delete-error-logs-confirmation"]);
    if (confirmationDeleteErrorLogs) {
        chrome.storage.local.remove("error-logs").then((result) => {
            loaded();
        });
    }
}

function changeApiEndpoint() {
    hideAllPopups();

    //get current "api-endpoint" from "settings" storage
    let default_value = settings_json["api-endpoint"];
    if (default_value === undefined || default_value === null) {
        default_value = "";
    }

    let change_api_text = all_strings["change-api-endpoint-message-dialog-text"];

    let text;
    let api_url = prompt(change_api_text, default_value);
    api_url = safeLink(api_url);
    if (api_url !== null) {
        //set the new "api-endpoint" in "settings" storage
        //settings_json["api-endpoint"] = api_url;
        //console.info("New API endpoint set: ", api_url);
        sync_local.get("settings").then((result) => {
            let settings_json_temp = {}
            if (result["settings"] !== undefined && result["settings"] !== null) {
                settings_json_temp = result["settings"];
            }
            settings_json_temp["api-endpoint"] = api_url;
            sync_local.set({"settings": settings_json_temp}).then(() => {
                alert(all_strings["api-endpoint-changed-alert"].replaceAll("{{api_endpoint}}", api_url));
                //settings_json["api-endpoint"] = api_url;
                loadSettings();
            });
        });
    } else {
        //invalid url
    }
}

function resetApiEndpoint() {
    //set to undefined the "api-endpoint" in "settings" storage
    if (confirm(all_strings["api-endpoint-reset-alert"])) {
        sync_local.get("settings").then((result) => {
            let settings_json_temp = {}
            if (result["settings"] !== undefined && result["settings"] !== null) {
                settings_json_temp = result["settings"];
            }
            delete settings_json_temp["api-endpoint"];
            sync_local.set({"settings": settings_json_temp}).then(() => {
                loadSettings();
            });
        });
    }
}

function safeLink(link) {
    //clear the link to get safe url
    let urlToReturn = null;
    if (link !== null) {
        try {
            let url = new URL(link);
            urlToReturn = url.origin + url.pathname;

            //check if the last character is a "/" and remove it
            if (urlToReturn.endsWith("/")) {
                urlToReturn = urlToReturn.slice(0, -1);
            }
        } catch (e) {
            urlToReturn = null;
        }
    }
    return urlToReturn;
}

function notefoxServerError() {
    let section = document.getElementById("notefox-server-error-section");
    let background = document.getElementById("background-opacity");

    if (document.getElementById("account-section").style.display === "block") {
        hideBackgroundOpacity();
        document.getElementById("account-section").style.display = "none";
    }

    if (document.getElementById("show-error-logs-section").style.display === "block") {
        document.getElementById("show-error-logs-section").style.display = "none";
    }

    section.style.display = "block";
    background.style.display = "block";

    let title = document.getElementById("notefox-server-error-title");
    title.textContent = all_strings["notefox-account-message-server-error-title"];
    let text = document.getElementById("notefox-server-error-text");
    text.innerHTML = all_strings["notefox-account-message-server-error-text"];
    let text2 = document.getElementById("notefox-server-error-text2");
    text2.innerHTML = all_strings["notefox-account-message-server-error-text2"];
    let text3 = document.getElementById("notefox-server-error-text3");
    text3.innerHTML = all_strings["notefox-account-message-server-error-text3"];
    let button1 = document.getElementById("notefox-server-error-button1");
    button1.value = all_strings["notefox-account-message-button1"];
    button1.onclick = function () {
        //log out
        section.style.display = "none";
        background.style.display = "none";

        chrome.storage.sync.remove("notefox-account");
        chrome.storage.local.set({"notefox-server-error-shown": true});
        sendTelemetry("notefox-server-error-logout");
        window.close();
    }
    let button2 = document.getElementById("notefox-server-error-button2");
    button2.value = all_strings["notefox-account-message-button2"];
    button2.onclick = function () {
        //close the message
        section.style.display = "none";
        background.style.display = "none";

        chrome.storage.local.set({"notefox-server-error-shown": true}).then(() => {
            //console.log("Notefox server error shown set to true");
        });
        sendTelemetry("notefox-server-error-continue");
    }
}

function notefoxAccountLoginSignupManage(action = null, data = null, firstTime = false) {
    showBackgroundOpacity();

    var elements = document.getElementsByClassName("button-close-notefox-account");
    for (var i = 0; i < elements.length; i++) {
        elements[i].value = all_strings["cancel-button"];
        elements[i].onclick = function () {
            hideBackgroundOpacity();
            document.getElementById("account-section").style.display = "none";
            abortSavAccount();

            sendTelemetry("close-notefox-account-button-clicked", "settings.js::notefoxAccountLoginSignupManage");
        };
    }
    chrome.storage.sync.get(["notefox-account"]).then((savedData) => {
        document.getElementById("account-section").style.display = "block";

        checkServerStatus();

        document
            .getElementById("notefox-account-signup-section")
            .classList.add("hidden");
        document
            .getElementById("notefox-account-login-section")
            .classList.add("hidden");
        document
            .getElementById("notefox-account-manage-section")
            .classList.add("hidden");
        document
            .getElementById("notefox-account-delete-section")
            .classList.add("hidden");
        document
            .getElementById("notefox-account-change-password-section")
            .classList.add("hidden");
        document
            .getElementById("notefox-account-otp-section")
            .classList.add("hidden");
        document
            .getElementById("notefox-account-history-section")
            .classList.add("hidden");
        document
            .getElementById("notefox-account-sessions-section")
            .classList.add("hidden");
        document
            .getElementById("notefox-account-savaccount-section")
            .classList.add("hidden");

        document
            .getElementById("account-section--change-password-verify-grid")
            .classList.add("hidden");
        document
            .getElementById("account-section--otp-grid")
            .classList.add("hidden");
        document
            .getElementById("account-section--otp-verify-grid")
            .classList.add("hidden");

        document
            .getElementById("account-section--signup-grid")
            .classList.add("hidden");
        document
            .getElementById("account-section--verify-signup-grid")
            .classList.add("hidden");
        document
            .getElementById("account-section--login-grid")
            .classList.add("hidden");
        document
            .getElementById("account-section--verify-login-grid")
            .classList.add("hidden");
        document
            .getElementById("account-section--delete-grid")
            .classList.add("hidden");
        document
            .getElementById("account-section--verify-delete-grid")
            .classList.add("hidden");

        document.getElementById("login-exprired-section").classList.add("hidden");

        if (action !== "savaccount") abortSavAccount();
        refreshSavAccountButtons();

        document.getElementById("text-account").innerHTML = "";
        document.getElementById("message-from-api").innerHTML = "";
        document.getElementById("message-from-api").classList.add("hidden");

        let title = document.getElementById("title-account");

        //console.log(savedData["notefox-account"]);

        if (firstTime) {
            chrome.runtime.sendMessage({"sync-now": true});
        }

        setNotefoxAccountLoginSignupManageButton();

        let account = savedData["notefox-account"];
        let has_account = account !== undefined && account !== null && typeof account === "object" && Object.keys(account).length > 0 && account["login-id"] !== undefined;
        let managing_account = false;
        if ((action === null || action === "manage") && has_account) {
            if (account["expiry"] !== undefined && account["expiry"] !== "" && account["expiry"] !== null) {
                //get the current datetime and compare it with the expiry date
                let current_datetime = new Date();
                let expiry_datetime = new Date(account["expiry"]);

                if (current_datetime > expiry_datetime) {
                    //login expired
                    action = "login-expired";
                    data = {};
                } else {
                    managing_account = true;
                }
            } else {
                //login, no expiry set
                managing_account = true;
            }
        }

        if (managing_account) {
            //Manage account section
            title.innerText = all_strings["notefox-account-button-settings-manage"];
            if (document
                .getElementById("notefox-account-manage-section")
                .classList.contains("hidden")) document
                .getElementById("notefox-account-manage-section")
                .classList.remove("hidden");

            updateSyncDatetime();
            setInterval(function () {
                updateSyncDatetime();
            }, 10000);

            let sync_button = document.getElementById("sync-now-button");

            sync_button.onclick = function () {
                //console.log("Sync now pressed");

                chrome.runtime.sendMessage({"sync-now": true});

                sync_button.classList.add("syncing-button");
                if (sync_button.classList.contains("synced-button")) sync_button.classList.remove("synced-button");
                if (sync_button.classList.contains("sync-button")) sync_button.classList.remove("sync-button");
                sync_button.disabled = true;
                sync_button.value = all_strings["notefox-account-button-settings-syncing"];
                if (document.getElementById("loading-syncing").classList.contains("hidden")) document.getElementById("loading-syncing").classList.remove("hidden");

                setTimeout(function () {
                    sync_local.get("last-sync").then((result) => {
                        let last_sync = correctDatetime(result["last-sync"]);
                        if (result["last-sync"] === undefined || result["last-sync"] === null) last_sync = all_strings["never-update"];
                        document.getElementById("last-sync").innerHTML = all_strings["notefox-account-label-last-sync-text"]
                            .replaceAll("{{last-sync}}", last_sync)
                            .replaceAll("{{parameters}}", "class=''");

                        if (sync_button.classList.contains("syncing-button")) sync_button.classList.remove("syncing-button");
                        sync_button.disabled = false;
                        sync_button.classList.add("synced-button");
                        sync_button.value = all_strings["notefox-account-button-settings-synced"];
                        document.getElementById("loading-syncing").classList.add("hidden");

                        setTimeout(function () {
                            if (sync_button.classList.contains("synced-button")) sync_button.classList.remove("synced-button");
                            sync_button.classList.add("sync-button");
                            sync_button.value = all_strings["notefox-account-button-settings-sync"];
                            document.getElementById("loading-syncing").classList.add("hidden");
                        }, 1000);
                    });
                }, 500);

                sendTelemetry("sync-now-button-clicked", "settings.js::notefoxAccountLoginSignupManage");
            };

            document.getElementById("manage-logout").onclick = function () {
                callApiAndHandle("logout", {
                    "login-id": savedData["notefox-account"]["login-id"],
                    token: savedData["notefox-account"]["token"],
                });

                sendTelemetry("manage-logout-button-clicked", "settings.js::notefoxAccountLoginSignupManage");
            };

            document.getElementById("manage-logout-all-devices").onclick = function () {
                callApiAndHandle("logout-all", {
                    "login-id": savedData["notefox-account"]["login-id"],
                    token: savedData["notefox-account"]["token"],
                });

                sendTelemetry("manage-logout-all-devices-button-clicked", "settings.js::notefoxAccountLoginSignupManage");
            };

            document.getElementById("manage-delete-account-button").onclick = function () {
                notefoxAccountLoginSignupManage("delete");

                sendTelemetry("manage-delete-account-button-clicked", "settings.js::notefoxAccountLoginSignupManage");
            };

            document.getElementById("manage-change-password-button").onclick = function () {
                notefoxAccountLoginSignupManage("change-password");

                sendTelemetry("manage-change-password-button-clicked", "settings.js::notefoxAccountLoginSignupManage");
            };

            //two-factor authentication: the state is read from the server
            loadOtpState(savedData["notefox-account"]);

            document.getElementById("manage-otp-button").onclick = function () {
                notefoxAccountLoginSignupManage(otp_enabled === false ? "otp-enable" : "otp-disable");

                sendTelemetry("manage-otp-button-clicked", "settings.js::notefoxAccountLoginSignupManage");
            };

            //synchronisation history: hidden when the server keeps no mirror table
            let history_row = document.getElementById("manage-history-row");
            if (isSyncHistoryAvailable()) {
                if (history_row.classList.contains("hidden")) history_row.classList.remove("hidden");
            } else {
                history_row.classList.add("hidden");
            }

            //the history is a permission of the account: it is read from the server
            loadSyncHistoryPermission(savedData["notefox-account"]);

            document.getElementById("manage-history-button").onclick = function () {
                //the section is opened in both cases: an account without the
                //permission finds there the button that opens the help page
                notefoxAccountLoginSignupManage("history");

                sendTelemetry(sync_history_enabled === false ? "manage-history-not-enabled-button-clicked" : "manage-history-button-clicked", "settings.js::notefoxAccountLoginSignupManage");
            };

            document.getElementById("manage-sessions-button").onclick = function () {
                notefoxAccountLoginSignupManage("sessions");

                sendTelemetry("manage-sessions-button-clicked", "settings.js::notefoxAccountLoginSignupManage");
            };

            //console.log(savedData["notefox-account"]);
        }

        //TODO: start testing! -- remove the following part
        //managing_account = false;
        //action = "login-expired";
        //action = "login";
        //TODO: end testing! -- remove the previous part

        if (!managing_account) {
            //Other sections
            if (action === "login-expired") {
                //show a message and then set action to "login"

                setNotefoxAccountLoginSignupManageButton();

                document.getElementById("login-exprired-section").innerHTML = all_strings["notefox-account-login-expired-text"];
                if (document
                    .getElementById("login-exprired-section")
                    .classList.contains("hidden")) document
                    .getElementById("login-exprired-section")
                    .classList.remove("hidden");

                action = "login";
            }

            if (action === "verify-login") {
                title.innerText = all_strings["notefox-account-button-settings-login"];
                //console.log(data);
                if (document
                    .getElementById("notefox-account-login-section")
                    .classList.contains("hidden")) document
                    .getElementById("notefox-account-login-section")
                    .classList.remove("hidden");
                if (document
                    .getElementById("account-section--verify-login-grid")
                    .classList.contains("hidden")) document
                    .getElementById("account-section--verify-login-grid")
                    .classList.remove("hidden");
                document.getElementById("text-account").innerHTML = all_strings["notefox-account-insert-verification-code-text"];

                document.getElementById("login-submit").classList.add("hidden");
                if (document
                    .getElementById("verify-login-new-code")
                    .classList.contains("hidden")) document
                    .getElementById("verify-login-new-code")
                    .classList.remove("hidden");
                if (document
                    .getElementById("verify-login-submit")
                    .classList.contains("hidden")) document
                    .getElementById("verify-login-submit")
                    .classList.remove("hidden");

                let email = "";
                let password = "";
                let login_id = "";
                if (data !== null) {
                    if (data.email !== undefined) email = data.email;
                    if (data.password !== undefined) password = data.password;
                    if (data["login-id"] !== undefined) login_id = data["login-id"];
                }

                let verify_login_submit_element = document.getElementById("verify-login-submit");
                let new_code_element = document.getElementById("verify-login-new-code");
                let cancel_element = document.getElementById("login-cancel");
                let code_element = document.getElementById("verify-login-code");
                let spinner_loading = document.getElementById("loading-login");

                code_element.value = "";

                if (verify_login_submit_element.classList.contains("hidden")) verify_login_submit_element.classList.remove("hidden");
                if (new_code_element.classList.contains("hidden")) new_code_element.classList.remove("hidden");
                if (code_element.classList.contains("hidden")) code_element.classList.remove("hidden");

                verify_login_submit_element.disabled = false;
                spinner_loading.classList.add("hidden");
                new_code_element.disabled = false;
                cancel_element.disabled = false;
                code_element.disabled = false;

                code_element.focus();

                try {
                    verify_login_submit_element.onclick = function () {
                        let code = code_element.value;
                        if (code === "") {
                            showMessageNotefoxAccount(all_strings["empty-fields-alert"], true);
                            code_element.classList.add("textbox-error");
                            code_element.disabled = false;
                            spinner_loading.classList.add("hidden");
                        } else if (email === "" || password === "" || login_id === "") {
                            notefoxAccountLoginSignupManage("login");
                        } else {
                            callApiAndHandle("login-verify", {
                                email: email, password: password, "login-id": login_id, "verification-code": code,
                            });
                            verify_login_submit_element.disabled = true;
                            if (spinner_loading.classList.contains("hidden")) spinner_loading.classList.remove("hidden");
                            new_code_element.disabled = true;
                            cancel_element.disabled = true;
                            code_element.disabled = true;
                            disableAside = true;
                        }

                        sendTelemetry("verify-login-submit-button-clicked", "settings.js::notefoxAccountLoginSignupManage");
                    };
                } catch (e) {
                    console.error(e);
                    onError("settings.js::notefoxAccountLoginSignupManage::verify_login_submit_element-events|verify-login", e.message);
                }

                try {
                    code_element.onkeyup = function (e) {
                        if (e.key === "Enter") {
                            verify_login_submit_element.click();
                        }
                    };
                } catch (e) {
                    console.error(e);
                    onError("settings.js::notefoxAccountLoginSignupManage::code_element-events|verify-login", e.message);
                }

                try {
                    new_code_element.onclick = function () {
                        if (email === "" || password === "" || login_id === "") {
                            notefoxAccountLoginSignupManage("login");
                        } else {
                            callApiAndHandle("login-new-code", {
                                email: email, password: password, "login-id": login_id,
                            });

                            verify_login_submit_element.disabled = true;
                            if (spinner_loading.classList.contains("hidden")) spinner_loading.classList.remove("hidden");
                            new_code_element.disabled = true;
                            cancel_element.disabled = true;
                            code_element.disabled = true;
                            disableAside = true;
                        }

                        sendTelemetry("verify-login-new-code-button-clicked", "settings.js::notefoxAccountLoginSignupManage");
                    };
                } catch (e) {
                    console.error(e);
                    onError("settings.js::notefoxAccountLoginSignupManage::new_code_element-events|verify-login", e.message);
                }
            } else if (action === "savaccount") {
                showSavAccountSection(data);
            } else if (action === "verify-signup") {
                title.innerText = all_strings["notefox-account-button-settings-signup"];
                if (document
                    .getElementById("notefox-account-signup-section")
                    .classList.contains("hidden")) document
                    .getElementById("notefox-account-signup-section")
                    .classList.remove("hidden");
                if (document
                    .getElementById("account-section--verify-signup-grid")
                    .classList.contains("hidden")) document
                    .getElementById("account-section--verify-signup-grid")
                    .classList.remove("hidden");
                document.getElementById("text-account").innerHTML = all_strings["notefox-account-insert-verification-code-text"];

                let email = "";
                let password = "";
                if (data !== null) {
                    if (data.email !== undefined) email = data.email;
                    if (data.password !== undefined) password = data.password;
                }

                document.getElementById("signup-submit").classList.add("hidden");
                document.getElementById("verify-signup").classList.add("hidden");

                let submit_element = document.getElementById("verify-signup-submit");
                let new_code_element = document.getElementById("verify-signup-new-code");
                if (submit_element.classList.contains("hidden")) submit_element.classList.remove("hidden");
                if (new_code_element.classList.contains("hidden")) new_code_element.classList.remove("hidden");

                let cancel_element = document.getElementById("signup-cancel");
                let code_element = document.getElementById("verify-signup-code");
                let email_element = document.getElementById("verify-signup-email");
                let password_element = document.getElementById("verify-signup-password");
                let spinner_loading = document.getElementById("loading-signup");

                if (submit_element.classList.contains("hidden")) submit_element.classList.remove("hidden");
                if (code_element.classList.contains("hidden")) code_element.classList.remove("hidden");

                submit_element.disabled = false;
                new_code_element.disabled = false;
                cancel_element.disabled = false;
                code_element.disabled = false;
                email_element.disabled = true;
                password_element.disabled = true;
                spinner_loading.classList.add("hidden");

                email_element.value = email;
                password_element.value = password;

                code_element.value = "";

                code_element.focus();

                if (email === "" || password === "") {
                    email_element.disabled = false;
                    if (email_element.classList.contains("hidden")) email_element.classList.remove("hidden");
                    password_element.disabled = false;
                    if (password_element.classList.contains("hidden")) password_element.classList.remove("hidden");

                    if (password === "") password_element.focus();
                    if (email === "") email_element.focus();
                }

                try {
                    email_element.disabled = true;
                    email_element.onfocus = function () {
                        if (email_element.classList.contains("textbox-error")) email_element.classList.remove("textbox-error");
                    }
                    email_element.onblur = function () {
                        if (email_element.value === "") email_element.classList.add("textbox-error");
                    }
                    email_element.onkeyup(function (e) {
                        if (e.key === "Enter") {
                            if (password_element.value === "") {
                                password_element.focus();
                            } else {
                                submit_element.click();
                            }
                        }
                    })
                } catch (e) {
                    console.error(e);
                    onError("settings.js::notefoxAccountLoginSignupManage::email_element-events|verify-signup", e.message);
                }
                try {
                    password_element.onfocus = function () {
                        if (password_element.classList.contains("textbox-error")) password_element.classList.remove("textbox-error");
                    }
                    password_element.onblur = function () {
                        if (password_element.value === "") password_element.classList.add("textbox-error");
                    }
                    password_element.onkeyup = function (e) {
                        if (e.key === "Enter") {
                            if (code_element.value === "") {
                                code_element.focus();
                            } else {
                                submit_element.click();
                            }
                        }
                    }
                } catch (e) {
                    console.error(e);
                    onError("settings.js::notefoxAccountLoginSignupManage::password_element-events|verify-signup", e.message);
                }

                try {
                    code_element.onfocus = function () {
                        if (code_element.classList.contains("textbox-error")) code_element.classList.remove("textbox-error");
                    };
                    code_element.onblur = function () {
                        if (code_element.value === "") code_element.classList.add("textbox-error");
                    };
                    code_element.oninput = function () {
                        if (code_element.value === "" && code_element.classList.contains("monospace")) code_element.classList.remove("monospace"); else code_element.classList.add("monospace");
                    };

                    code_element.onkeyup = function (e) {
                        if (e.key === "Enter") {
                            submit_element.click();
                        }
                    };
                } catch (e) {
                    console.error(e);
                    onError("settings.js::notefoxAccountLoginSignupManage::code_element-events|verify-signup", e.message);
                }

                try {
                    new_code_element.onclick = function () {
                        let email = email_element.value;
                        let password = password_element.value;

                        if (email === "" || password === "") {
                            showMessageNotefoxAccount(all_strings["empty-fields-alert"], true);

                            if (email === "") email_element.classList.add("textbox-error");
                            if (password === "") password_element.classList.add("textbox-error");
                        } else {
                            callApiAndHandle("signup-new-code", {email: email, password: password});

                            submit_element.disabled = true;
                            if (spinner_loading.classList.contains("hidden")) spinner_loading.classList.remove("hidden");
                            new_code_element.disabled = true;
                            cancel_element.disabled = true;
                            code_element.disabled = true;
                            email_element.disabled = true;
                            password_element.disabled = true;
                            disableAside = true;
                        }

                        sendTelemetry("verify-signup-new-code-button-clicked", "settings.js::notefoxAccountLoginSignupManage");
                    };
                } catch (e) {
                    console.error(e);
                    onError("settings.js::notefoxAccountLoginSignupManage::new_code_element-events|verify-signup", e.message);
                }

                try {
                    submit_element.onclick = function () {
                        let email = email_element.value;
                        let password = password_element.value;
                        let code = code_element.value;

                        if (code === "") {
                            showMessageNotefoxAccount(all_strings["empty-fields-alert"], true);
                            code_element.classList.add("textbox-error");
                            submit_element.disabled = false;
                            spinner_loading.classList.add("hidden");
                        } else {
                            callApiAndHandle("signup-verify", {
                                email: email, password: password, "verification-code": code,
                            });

                            submit_element.disabled = true;
                            if (spinner_loading.classList.contains("hidden")) spinner_loading.classList.remove("hidden");
                            new_code_element.disabled = true;
                            cancel_element.disabled = true;
                            code_element.disabled = true;
                            email_element.disabled = true;
                            password_element.disabled = true;
                            disableAside = true;
                        }

                        sendTelemetry("verify-signup-submit-button-clicked", "settings.js::notefoxAccountLoginSignupManage");
                    };
                } catch (e) {
                    console.error(e);
                    onError("settings.js::notefoxAccountLoginSignupManage::submit_element-events|verify-signup", e.message);
                }
            } else if (action === "delete") {
                title.innerText = all_strings["notefox-account-button-settings-delete"];

                document.getElementById("text-account").innerHTML = all_strings["notefox-account-settings-delete-text"];
                if (document
                    .getElementById("notefox-account-delete-section")
                    .classList.contains("hidden")) document
                    .getElementById("notefox-account-delete-section")
                    .classList.remove("hidden");
                if (document
                    .getElementById("account-section--delete-grid")
                    .classList.contains("hidden")) document
                    .getElementById("account-section--delete-grid")
                    .classList.remove("hidden");
                if (document.getElementById("delete-submit").classList.contains("hidden")) document.getElementById("delete-submit").classList.remove("hidden");
                if (document.getElementById("delete-cancel").classList.contains("hidden")) document.getElementById("delete-cancel").classList.remove("hidden");
                document.getElementById("verify-delete-submit").classList.add("hidden");
                document
                    .getElementById("verify-delete-new-code")
                    .classList.add("hidden");

                let email_element = document.getElementById("delete-email");
                let password_element = document.getElementById("delete-password");
                let delete_submit_element = document.getElementById("delete-submit");
                let cancel_element = document.getElementById("delete-cancel");
                let spinner_loading = document.getElementById("loading-delete");

                email_element.value = "";
                password_element.value = "";

                email_element.disabled = false;
                password_element.disabled = false;
                delete_submit_element.disabled = false;
                cancel_element.disabled = false;
                spinner_loading.classList.add("hidden");

                try {
                    email_element.onfocus = function () {
                        if (email_element.classList.contains("textbox-error")) email_element.classList.remove("textbox-error");
                    }
                    email_element.onblur = function () {
                        if (email_element.value === "") email_element.classList.add("textbox-error");
                    }
                    email_element.onkeyup = function (e) {
                        if (e.key === "Enter") {
                            if (password_element.value === "") {
                                password_element.focus();
                            } else {
                                delete_submit_element.click();
                            }
                        }
                    }
                } catch (e) {
                    console.error(e);
                    onError("settings.js::notefoxAccountLoginSignupManage::email_element-events|delete", e.message);
                }

                try {
                    password_element.onfocus = function () {
                        if (password_element.classList.contains("textbox-error")) password_element.classList.remove("textbox-error");
                    }
                    password_element.onblur = function () {
                        if (password_element.value === "") password_element.classList.add("textbox-error");
                    }
                    password_element.onkeyup = function (e) {
                        if (e.key === "Enter") {
                            delete_submit_element.click();
                        }
                    }
                } catch (e) {
                    console.error(e);
                    onError("settings.js::notefoxAccountLoginSignupManage::password_element-events|delete", e.message);
                }

                try {
                    delete_submit_element.onclick = function () {
                        let email = email_element.value;
                        let password = password_element.value;

                        if (email === "" || password === "") {
                            showMessageNotefoxAccount(all_strings["empty-fields-alert"], true);

                            if (email === "") email_element.classList.add("textbox-error");
                            if (password === "") password_element.classList.add("textbox-error");

                            delete_submit_element.disabled = false;
                            spinner_loading.classList.add("hidden");
                        } else {
                            callApiAndHandle("delete-account", {email: email, password: password});

                            email_element.disabled = true;
                            password_element.disabled = true;
                            delete_submit_element.disabled = true;
                            cancel_element.disabled = true;
                            if (spinner_loading.classList.contains("hidden")) spinner_loading.classList.remove("hidden");
                            disableAside = true;

                            /*chrome.storage.sync.remove("notefox-account").then((result) => {
                                chrome.storage.local
                                    .remove([
                                        "last-sync",
                                        "last-update",
                                        "opened-by-shortcut",
                                        "settings",
                                        "sticky-notes",
                                        "websites",
                                    ])
                                    .then((result) => {
                                        notefoxAccountLoginSignupManage();
                                    });
                            });*/
                        }

                        sendTelemetry("delete-submit-button-clicked", "settings.js::notefoxAccountLoginSignupManage");
                    };
                } catch (e) {
                    console.error(e);
                    onError("settings.js::notefoxAccountLoginSignupManage::delete_submit_element-events|delete", e.message);
                }
            } else if (action === "delete-verify") {
                title.innerText = all_strings["notefox-account-button-settings-delete"];

                if (document
                    .getElementById("notefox-account-delete-section")
                    .classList.contains("hidden")) document
                    .getElementById("notefox-account-delete-section")
                    .classList.remove("hidden");
                if (document
                    .getElementById("account-section--verify-delete-grid")
                    .classList.contains("hidden")) document
                    .getElementById("account-section--verify-delete-grid")
                    .classList.remove("hidden");
                if (document
                    .getElementById("verify-delete-submit")
                    .classList.contains("hidden")) document
                    .getElementById("verify-delete-submit")
                    .classList.remove("hidden");
                if (document
                    .getElementById("verify-delete-new-code")
                    .classList.contains("hidden")) document
                    .getElementById("verify-delete-new-code")
                    .classList.remove("hidden");
                if (document
                    .getElementById("verify-delete-code")
                    .classList.contains("hidden")) document
                    .getElementById("verify-delete-code")
                    .classList.remove("hidden");
                if (document.getElementById("delete-cancel").classList.contains("hidden")) document.getElementById("delete-cancel").classList.remove("hidden");
                document.getElementById("delete-submit").classList.add("hidden");

                let email = "";
                let password = "";
                let login_id = savedData["notefox-account"]["login-id"];
                let token = savedData["notefox-account"]["token"];

                if (data !== null) {
                    if (data.email !== undefined) email = data.email;
                    if (data.password !== undefined) password = data.password;
                }

                let verify_delete_submit_element = document.getElementById("verify-delete-submit");
                let new_code_element = document.getElementById("verify-delete-new-code");
                let cancel_element = document.getElementById("delete-cancel");
                let code_element = document.getElementById("verify-delete-code");
                let spinner_loading = document.getElementById("loading-delete");

                code_element.value = "";

                if (verify_delete_submit_element.classList.contains("hidden")) verify_delete_submit_element.classList.remove("hidden");
                if (new_code_element.classList.contains("hidden")) new_code_element.classList.remove("hidden");
                if (code_element.classList.contains("hidden")) code_element.classList.remove("hidden");

                verify_delete_submit_element.disabled = false;
                new_code_element.disabled = false;
                cancel_element.disabled = false;
                code_element.disabled = false;
                spinner_loading.classList.add("hidden");

                code_element.focus();

                try {
                    verify_delete_submit_element.onclick = function () {
                        let code = code_element.value;
                        if (code === "") {
                            showMessageNotefoxAccount(all_strings["empty-fields-alert"], true);
                            code_element.classList.add("textbox-error");

                            verify_delete_submit_element.disabled = false;
                            spinner_loading.classList.add("hidden");
                        } else if (email === "" || password === "" || login_id === "" || token === "") {
                            /*if (email === "") console.log("email is empty");
                            if (password === "") console.log("password is empty");
                            if (login_id === "") console.log("login_id is empty");
                            if (token === "") console.log("token is empty");*/

                            //notefoxAccountLoginSignupManage("delete");
                        } else {
                            showMessageNotefoxAccount(all_strings["notefox-account-deleting-account-text"], false);

                            callApiAndHandle("delete-account-verify", {
                                email: email, password: password, "deleting-code": code,
                            });
                            verify_delete_submit_element.disabled = true;
                            new_code_element.disabled = true;
                            cancel_element.disabled = true;
                            code_element.disabled = true;
                            if (spinner_loading.classList.contains("hidden")) spinner_loading.classList.remove("hidden");
                            disableAside = true;
                        }

                        sendTelemetry("verify-delete-submit-button-clicked", "settings.js::notefoxAccountLoginSignupManage");
                    };
                } catch (e) {
                    console.error(e);
                    onError("settings.js::notefoxAccountLoginSignupManage::verify_delete_submit_element-events|delete-verify", e.message);
                }

                try {
                    code_element.onkeyup = function (e) {
                        if (e.key === "Enter") {
                            verify_delete_submit_element.click();
                        }
                    };
                } catch (e) {
                    console.error(e);
                    onError("settings.js::notefoxAccountLoginSignupManage::code_element-events|delete-verify", e.message);
                }

                try {
                    new_code_element.onclick = function () {
                        if (email === "" || password === "" || login_id === "" || token === "") {
                            notefoxAccountLoginSignupManage("delete");
                        } else {
                            callApiAndHandle("delete-account-new-code", {email: email, password: password});

                            verify_delete_submit_element.disabled = true;
                            new_code_element.disabled = true;
                            cancel_element.disabled = true;
                            code_element.disabled = true;
                            if (spinner_loading.classList.contains("hidden")) spinner_loading.classList.remove("hidden");
                            disableAside = true;
                        }

                        sendTelemetry("verify-delete-new-code-button-clicked", "settings.js::notefoxAccountLoginSignupManage");
                    };
                } catch (e) {
                    console.error(e);
                    onError("settings.js::notefoxAccountLoginSignupManage::new_code_element-events|delete-verify", e.message);
                }
            } else if (action === "change-password") {
                title.innerText = all_strings["notefox-account-button-settings-change-password"];

                if (document
                    .getElementById("notefox-account-change-password-section")
                    .classList.contains("hidden")) document
                    .getElementById("notefox-account-change-password-section")
                    .classList.remove("hidden");
                if (document
                    .getElementById("account-section--change-password-grid")
                    .classList.contains("hidden")) document
                    .getElementById("account-section--change-password-grid")
                    .classList.remove("hidden");

                document.getElementById("account-section--change-password-verify-grid").classList.add("hidden");
                document.getElementById("change-password-verify-submit").classList.add("hidden");
                document.getElementById("change-password-new-code").classList.add("hidden");
                if (document
                    .getElementById("change-password-submit")
                    .classList.contains("hidden")) document
                    .getElementById("change-password-submit")
                    .classList.remove("hidden");

                document.getElementById("text-account").innerHTML = getString("notefox-account-change-password-text");

                let password = "";
                let new_password = "";
                let new_password_confirm = "";

                let password_element = document.getElementById("change-password-old-password");
                let new_password_element = document.getElementById("change-password-new-password");
                let new_password_confirm_element = document.getElementById("change-password-new-password-confirm");
                let spinner_loading = document.getElementById("loading-change-password");

                password_element.value = "";
                new_password_element.value = "";
                new_password_confirm_element.value = "";

                let change_password_submit_element = document.getElementById("change-password-submit");
                let cancel_element = document.getElementById("change-password-cancel");

                change_password_submit_element.disabled = false;
                cancel_element.disabled = false;
                password_element.disabled = false;
                new_password_element.disabled = false;
                new_password_confirm_element.disabled = false;
                spinner_loading.classList.add("hidden");

                try {
                    password_element.onfocus = function () {
                        if (password_element.classList.contains("textbox-error")) password_element.classList.remove("textbox-error");
                    };
                    password_element.onblur = function () {
                        if (password_element.value === "") password_element.classList.add("textbox-error");
                    };
                    password_element.onkeyup = function (e) {
                        if (e.key === "Enter") {
                            if (new_password_element.value === "") {
                                new_password_element.focus();
                            } else if (new_password_confirm_element.value === "") {
                                new_password_confirm_element.focus();
                            } else {
                                change_password_submit_element.click();
                            }
                        }
                    };
                } catch (e) {
                    console.error(e);
                    onError("settings.js::notefoxAccountLoginSignupManage::password_element-events|change-password", e.message);
                }

                try {
                    new_password_element.onfocus = function () {
                        if (new_password_element.classList.contains("textbox-error")) new_password_element.classList.remove("textbox-error");
                    };
                    new_password_element.onblur = function () {
                        if (new_password_element.value === "") new_password_element.classList.add("textbox-error");
                    };
                    new_password_confirm_element.onfocus = function () {
                        if (new_password_confirm_element.classList.contains("textbox-error")) new_password_confirm_element.classList.remove("textbox-error");
                    };
                    new_password_confirm_element.onblur = function () {
                        if (new_password_confirm_element.value === "") new_password_confirm_element.classList.add("textbox-error");
                    };

                    new_password_confirm_element.onkeyup = function (e) {
                        if (e.key === "Enter") {
                            change_password_submit_element.click();
                        }
                    };
                } catch (e) {
                    console.error(e);
                    onError("settings.js::notefoxAccountLoginSignupManage::new_password_elements-events|change-password", e.message);
                }

                try {
                    change_password_submit_element.onclick = function () {
                        password = password_element.value;
                        new_password = new_password_element.value;
                        new_password_confirm = new_password_confirm_element.value;

                        if (password === "" || new_password === "" || new_password_confirm === "") {
                            showMessageNotefoxAccount(all_strings["empty-fields-alert"], true);

                            if (password === "") password_element.classList.add("textbox-error");
                            if (new_password === "") new_password_element.classList.add("textbox-error");
                            if (new_password_confirm === "") new_password_confirm_element.classList.add("textbox-error");

                            change_password_submit_element.disabled = false;
                            spinner_loading.classList.add("hidden");
                        } else if (new_password !== new_password_confirm) {
                            showMessageNotefoxAccount(all_strings["passwords-not-equal-alert"], true);

                            new_password_element.classList.add("textbox-error");
                            new_password_confirm_element.classList.add("textbox-error");
                            change_password_submit_element.disabled = false;
                            spinner_loading.classList.add("hidden");
                        } else if (!isStrongPassword(new_password)) {
                            showMessageNotefoxAccount(all_strings["password-not-strong-alert"], true);

                            new_password_element.classList.add("textbox-error");
                            new_password_confirm_element.classList.add("textbox-error");
                            change_password_submit_element.disabled = false;
                            spinner_loading.classList.add("hidden");
                        } else {
                            callApiAndHandle("change-password", {
                                "login-id": savedData["notefox-account"]["login-id"],
                                token: savedData["notefox-account"]["token"],
                                password: password,
                                "new-password": new_password,
                                email: getNotefoxAccountEmail(savedData["notefox-account"]),
                            });

                            change_password_submit_element.disabled = true;
                            cancel_element.disabled = true;
                            password_element.disabled = true;
                            new_password_element.disabled = true;
                            new_password_confirm_element.disabled = true;
                            if (spinner_loading.classList.contains("hidden")) spinner_loading.classList.remove("hidden");
                            disableAside = true;
                        }

                        sendTelemetry("change-password-submit-button-clicked", "settings.js::notefoxAccountLoginSignupManage");
                    };
                } catch (e) {
                    console.error(e);
                    onError("settings.js::notefoxAccountLoginSignupManage::change_password_submit_element-events|change-password", e.message);
                }
            } else if (action === "change-password-verify") {
                //second step of the password change: the code emailed by the server (v2)
                title.innerText = all_strings["notefox-account-button-settings-change-password"];

                if (document
                    .getElementById("notefox-account-change-password-section")
                    .classList.contains("hidden")) document
                    .getElementById("notefox-account-change-password-section")
                    .classList.remove("hidden");
                if (document
                    .getElementById("account-section--change-password-verify-grid")
                    .classList.contains("hidden")) document
                    .getElementById("account-section--change-password-verify-grid")
                    .classList.remove("hidden");

                document.getElementById("account-section--change-password-grid").classList.add("hidden");
                document.getElementById("change-password-submit").classList.add("hidden");

                document.getElementById("text-account").innerHTML = all_strings["notefox-account-insert-verification-code-text"];
                showMessageNotefoxAccount(getString("notefox-account-message-password-change-code-sent"));

                let password = "";
                let new_password = "";
                if (data !== null) {
                    if (data.password !== undefined) password = data.password;
                    if (data["new-password"] !== undefined) new_password = data["new-password"];
                }

                let verify_submit_element = document.getElementById("change-password-verify-submit");
                let new_code_element = document.getElementById("change-password-new-code");
                let cancel_element = document.getElementById("change-password-cancel");
                let code_element = document.getElementById("change-password-code");
                let spinner_loading = document.getElementById("loading-change-password");

                code_element.value = "";

                if (verify_submit_element.classList.contains("hidden")) verify_submit_element.classList.remove("hidden");
                if (new_code_element.classList.contains("hidden")) new_code_element.classList.remove("hidden");
                if (code_element.classList.contains("hidden")) code_element.classList.remove("hidden");

                verify_submit_element.disabled = false;
                new_code_element.disabled = false;
                cancel_element.disabled = false;
                code_element.disabled = false;
                spinner_loading.classList.add("hidden");

                code_element.focus();

                try {
                    verify_submit_element.onclick = function () {
                        let code = code_element.value;
                        if (code === "") {
                            showMessageNotefoxAccount(all_strings["empty-fields-alert"], true);
                            code_element.classList.add("textbox-error");

                            verify_submit_element.disabled = false;
                            spinner_loading.classList.add("hidden");
                        } else if (password === "" || new_password === "") {
                            notefoxAccountLoginSignupManage("change-password");
                        } else {
                            callApiAndHandle("change-password-verify", {
                                "login-id": savedData["notefox-account"]["login-id"],
                                token: savedData["notefox-account"]["token"],
                                password: password,
                                "new-password": new_password,
                                "verification-code": code,
                                email: getNotefoxAccountEmail(savedData["notefox-account"]),
                            });

                            verify_submit_element.disabled = true;
                            new_code_element.disabled = true;
                            cancel_element.disabled = true;
                            code_element.disabled = true;
                            if (spinner_loading.classList.contains("hidden")) spinner_loading.classList.remove("hidden");
                            disableAside = true;
                        }

                        sendTelemetry("change-password-verify-submit-button-clicked", "settings.js::notefoxAccountLoginSignupManage");
                    };
                } catch (e) {
                    console.error(e);
                    onError("settings.js::notefoxAccountLoginSignupManage::verify_submit_element-events|change-password-verify", e.message);
                }

                try {
                    code_element.onkeyup = function (e) {
                        if (e.key === "Enter") {
                            verify_submit_element.click();
                        }
                    };
                } catch (e) {
                    console.error(e);
                    onError("settings.js::notefoxAccountLoginSignupManage::code_element-events|change-password-verify", e.message);
                }

                try {
                    new_code_element.onclick = function () {
                        if (password === "") {
                            notefoxAccountLoginSignupManage("change-password");
                        } else {
                            callApiAndHandle("change-password-new-code", {
                                "login-id": savedData["notefox-account"]["login-id"],
                                token: savedData["notefox-account"]["token"],
                                password: password,
                                email: getNotefoxAccountEmail(savedData["notefox-account"]),
                            });

                            verify_submit_element.disabled = true;
                            new_code_element.disabled = true;
                            cancel_element.disabled = true;
                            code_element.disabled = true;
                            if (spinner_loading.classList.contains("hidden")) spinner_loading.classList.remove("hidden");
                            disableAside = true;
                        }

                        sendTelemetry("change-password-new-code-button-clicked", "settings.js::notefoxAccountLoginSignupManage");
                    };
                } catch (e) {
                    console.error(e);
                    onError("settings.js::notefoxAccountLoginSignupManage::new_code_element-events|change-password-verify", e.message);
                }
            } else if (action === "history") {
                //synchronisation history (v2): the dated list of the previous versions
                title.innerText = getString("notefox-account-history-title");

                if (document
                    .getElementById("notefox-account-history-section")
                    .classList.contains("hidden")) document
                    .getElementById("notefox-account-history-section")
                    .classList.remove("hidden");

                document.getElementById("account-section--history-text").innerHTML = getString("notefox-account-history-text");

                let list_element = document.getElementById("account-section--history-list");
                let restore_element = document.getElementById("history-restore");
                let cancel_element = document.getElementById("history-cancel");
                let how_to_get_element = document.getElementById("history-how-to-get");
                let spinner_loading = document.getElementById("loading-history");

                list_element.innerHTML = "";
                restore_element.classList.add("hidden");
                restore_element.disabled = false;
                cancel_element.disabled = false;
                how_to_get_element.classList.add("hidden");
                history_selected_snapshot = null;

                how_to_get_element.onclick = function () {
                    openSyncHistoryHelpPage();

                    sendTelemetry("history-how-to-get-button-clicked", "settings.js::notefoxAccountLoginSignupManage");
                };

                if (sync_history_enabled === false) {
                    //the permission is already known to be missing: nothing is
                    //asked to the server, only the way to obtain it is offered
                    spinner_loading.classList.add("hidden");
                    document.getElementById("account-section--history-text").innerHTML = getString("notefox-account-history-not-enabled");
                    showSyncHistoryHelpButton();
                } else {
                    if (spinner_loading.classList.contains("hidden")) spinner_loading.classList.remove("hidden");

                    loadSyncHistory(savedData["notefox-account"]);
                }
            } else if (action === "sessions") {
                title.innerText = getString("notefox-account-sessions-title");

                if (document
                    .getElementById("notefox-account-sessions-section")
                    .classList.contains("hidden")) document
                    .getElementById("notefox-account-sessions-section")
                    .classList.remove("hidden");

                document.getElementById("account-section--sessions-text").innerHTML = getString("notefox-account-sessions-text");

                let sessions_list_element = document.getElementById("account-section--sessions-list");
                let sessions_spinner = document.getElementById("loading-sessions");

                sessions_list_element.innerHTML = "";
                if (sessions_spinner.classList.contains("hidden")) sessions_spinner.classList.remove("hidden");

                loadActiveSessions(savedData["notefox-account"], sessions_list_element, sessions_spinner);
            } else if (action === "otp-enable" || action === "otp-disable") {
                //two-factor authentication (v2): the password is always required
                let enabling = action === "otp-enable";

                title.innerText = getString(enabling ? "notefox-account-otp-title-enable" : "notefox-account-otp-title-disable");

                if (document
                    .getElementById("notefox-account-otp-section")
                    .classList.contains("hidden")) document
                    .getElementById("notefox-account-otp-section")
                    .classList.remove("hidden");
                if (document
                    .getElementById("account-section--otp-grid")
                    .classList.contains("hidden")) document
                    .getElementById("account-section--otp-grid")
                    .classList.remove("hidden");

                document.getElementById("account-section--otp-text").innerHTML = getString(enabling ? "notefox-account-otp-enable-text" : "notefox-account-otp-disable-text");

                let submit_element = document.getElementById("otp-submit");
                let verify_submit_element = document.getElementById("otp-verify-submit");
                let cancel_element = document.getElementById("otp-cancel");
                let password_element = document.getElementById("otp-password");
                let spinner_loading = document.getElementById("loading-otp");

                password_element.value = "";
                document.getElementById("otp-code").value = "";

                verify_submit_element.classList.add("hidden");
                if (submit_element.classList.contains("hidden")) submit_element.classList.remove("hidden");
                submit_element.value = getString(enabling ? "notefox-account-button-settings-otp-enable" : "notefox-account-button-settings-otp-disable");

                submit_element.disabled = false;
                cancel_element.disabled = false;
                password_element.disabled = false;
                spinner_loading.classList.add("hidden");
                if (password_element.classList.contains("textbox-error")) password_element.classList.remove("textbox-error");

                password_element.focus();

                try {
                    password_element.onfocus = function () {
                        if (password_element.classList.contains("textbox-error")) password_element.classList.remove("textbox-error");
                    };
                    password_element.onblur = function () {
                        if (password_element.value === "") password_element.classList.add("textbox-error");
                    };
                    password_element.onkeyup = function (e) {
                        if (e.key === "Enter") {
                            submit_element.click();
                        }
                    };
                } catch (e) {
                    console.error(e);
                    onError("settings.js::notefoxAccountLoginSignupManage::password_element-events|otp", e.message);
                }

                try {
                    submit_element.onclick = function () {
                        let password = password_element.value;
                        if (password === "") {
                            showMessageNotefoxAccount(all_strings["empty-fields-alert"], true);
                            password_element.classList.add("textbox-error");

                            submit_element.disabled = false;
                            spinner_loading.classList.add("hidden");
                        } else {
                            callApiAndHandle(enabling ? "otp-enable" : "otp-disable", {
                                "login-id": savedData["notefox-account"]["login-id"],
                                token: savedData["notefox-account"]["token"],
                                password: password,
                                email: getNotefoxAccountEmail(savedData["notefox-account"]),
                            });

                            submit_element.disabled = true;
                            cancel_element.disabled = true;
                            password_element.disabled = true;
                            if (spinner_loading.classList.contains("hidden")) spinner_loading.classList.remove("hidden");
                            disableAside = true;
                        }

                        sendTelemetry("otp-submit-button-clicked", "settings.js::notefoxAccountLoginSignupManage");
                    };
                } catch (e) {
                    console.error(e);
                    onError("settings.js::notefoxAccountLoginSignupManage::submit_element-events|otp", e.message);
                }
            } else if (action === "otp-disable-verify") {
                //second step: the code emailed by the server
                title.innerText = getString("notefox-account-otp-title-disable");

                if (document
                    .getElementById("notefox-account-otp-section")
                    .classList.contains("hidden")) document
                    .getElementById("notefox-account-otp-section")
                    .classList.remove("hidden");
                if (document
                    .getElementById("account-section--otp-verify-grid")
                    .classList.contains("hidden")) document
                    .getElementById("account-section--otp-verify-grid")
                    .classList.remove("hidden");

                document.getElementById("account-section--otp-grid").classList.add("hidden");
                document.getElementById("account-section--otp-text").innerHTML = all_strings["notefox-account-insert-verification-code-text"];

                let password = "";
                if (data !== null && data.password !== undefined) password = data.password;

                let submit_element = document.getElementById("otp-submit");
                let verify_submit_element = document.getElementById("otp-verify-submit");
                let cancel_element = document.getElementById("otp-cancel");
                let code_element = document.getElementById("otp-code");
                let spinner_loading = document.getElementById("loading-otp");

                code_element.value = "";

                submit_element.classList.add("hidden");
                if (verify_submit_element.classList.contains("hidden")) verify_submit_element.classList.remove("hidden");
                verify_submit_element.value = getString("notefox-account-button-settings-otp-disable");

                verify_submit_element.disabled = false;
                cancel_element.disabled = false;
                code_element.disabled = false;
                spinner_loading.classList.add("hidden");
                if (code_element.classList.contains("textbox-error")) code_element.classList.remove("textbox-error");

                code_element.focus();

                try {
                    verify_submit_element.onclick = function () {
                        let code = code_element.value;
                        if (code === "") {
                            showMessageNotefoxAccount(all_strings["empty-fields-alert"], true);
                            code_element.classList.add("textbox-error");

                            verify_submit_element.disabled = false;
                            spinner_loading.classList.add("hidden");
                        } else if (password === "") {
                            notefoxAccountLoginSignupManage("otp-disable");
                        } else {
                            callApiAndHandle("otp-disable-verify", {
                                "login-id": savedData["notefox-account"]["login-id"],
                                token: savedData["notefox-account"]["token"],
                                password: password,
                                "verification-code": code,
                                email: getNotefoxAccountEmail(savedData["notefox-account"]),
                            });

                            verify_submit_element.disabled = true;
                            cancel_element.disabled = true;
                            code_element.disabled = true;
                            if (spinner_loading.classList.contains("hidden")) spinner_loading.classList.remove("hidden");
                            disableAside = true;
                        }

                        sendTelemetry("otp-verify-submit-button-clicked", "settings.js::notefoxAccountLoginSignupManage");
                    };
                } catch (e) {
                    console.error(e);
                    onError("settings.js::notefoxAccountLoginSignupManage::verify_submit_element-events|otp-disable-verify", e.message);
                }

                try {
                    code_element.onkeyup = function (e) {
                        if (e.key === "Enter") {
                            verify_submit_element.click();
                        }
                    };
                } catch (e) {
                    console.error(e);
                    onError("settings.js::notefoxAccountLoginSignupManage::code_element-events|otp-disable-verify", e.message);
                }
            } else if (action === "login") {
                title.innerText = all_strings["notefox-account-button-settings-login"];
                if (document
                    .getElementById("notefox-account-login-section")
                    .classList.contains("hidden")) document
                    .getElementById("notefox-account-login-section")
                    .classList.remove("hidden");
                if (document
                    .getElementById("account-section--login-grid")
                    .classList.contains("hidden")) document
                    .getElementById("account-section--login-grid")
                    .classList.remove("hidden");
                document.getElementById("text-account").innerHTML = all_strings["notefox-account-logging-in-text"];

                document.getElementById("login-not-yet-account-text").innerHTML = all_strings["notefox-account-not-yet-an-account"];
                document.getElementById("login-not-yet-account-button").innerText = all_strings["notefox-account-button-settings-signup"];

                document.getElementById("verify-email-not-actived").classList.add("hidden");

                try {
                    document.getElementById("login-not-yet-account-button").onclick = function () {
                        notefoxAccountLoginSignupManage("signup");

                        sendTelemetry("login-not-yet-account-button-clicked", "settings.js::notefoxAccountLoginSignupManage");
                    };
                } catch (e) {
                    console.error(e);
                    onError("settings.js::notefoxAccountLoginSignupManage::login-not-yet-account-button-events|login", e.message);
                }

                let email = "";
                let password = "";
                if (data !== null) {
                    if (data.email !== undefined) email = data.email;
                    if (data.password !== undefined) password = data.password;
                }

                document.getElementById("verify-login-submit").classList.add("hidden");
                document
                    .getElementById("verify-login-new-code")
                    .classList.add("hidden");

                let login_submit_element = document.getElementById("login-submit");
                let cancel_element = document.getElementById("login-cancel");
                let email_element = document.getElementById("login-email");
                let password_element = document.getElementById("login-password");
                let spinner_loading = document.getElementById("loading-login");

                login_submit_element.disabled = false;
                cancel_element.disabled = false;
                email_element.disabled = false;
                password_element.disabled = false;
                spinner_loading.classList.add("hidden");

                if (login_submit_element.classList.contains("hidden")) login_submit_element.classList.remove("hidden");

                if (email_element.classList.contains("textbox-error")) email_element.classList.remove("textbox-error");
                if (password_element.classList.contains("textbox-error")) password_element.classList.remove("textbox-error");

                email_element.value = email;
                password_element.value = password;

                if (data !== null && data.message !== undefined) showMessageNotefoxAccount(data.message, true);

                try {
                    email_element.disabled = false;
                    email_element.onfocus = function () {
                        if (email_element.classList.contains("textbox-error")) email_element.classList.remove("textbox-error");
                    };
                    email_element.onblur = function () {
                        if (email_element.value === "") email_element.classList.add("textbox-error");
                    };
                    email_element.onkeyup = function (e) {
                        if (e.key === "Enter") {
                            if (password_element.value === "") {
                                password_element.focus();
                            } else {
                                login_submit_element.click();
                            }
                        }
                    }
                    email_element.onkeyup = function (e) {
                        if (e.key === "Enter") {
                            if (password_element.value === "") {
                                password_element.focus();
                            } else {
                                login_submit_element.click();
                            }
                        }
                    }
                } catch (e) {
                    console.error(e);
                    onError("settings.js::notefoxAccountLoginSignupManage::email_element-events|login", e.message);
                }

                try {
                    password_element.onfocus = function () {
                        if (password_element.classList.contains("textbox-error")) password_element.classList.remove("textbox-error");
                    };
                    password_element.onblur = function () {
                        if (password_element.value === "") password_element.classList.add("textbox-error");
                    };
                    password_element.onkeyup = function (e) {
                        if (e.key === "Enter") {
                            login_submit_element.click();
                        }
                    };
                } catch (e) {
                    console.error(e);
                    onError("settings.js::notefoxAccountLoginSignupManage::password_element-events|login", e.message);
                }

                try {
                    login_submit_element.onclick = function () {
                        let email = email_element.value;
                        let password = password_element.value;

                        if (email === "" || password === "") {
                            showMessageNotefoxAccount(all_strings["empty-fields-alert"], true);

                            if (email === "") email_element.classList.add("textbox-error");
                            if (password === "") password_element.classList.add("textbox-error");

                            login_submit_element.disabled = false;
                            spinner_loading.classList.add("hidden");
                        } else {
                            requestNotefoxServerPermission().then(granted => {
                                if (!granted) {
                                    showMessageNotefoxAccount(getString("notefox-account-permission-denied-alert"), true);
                                    return;
                                }
                                callApiAndHandle("login", {email: email, password: password});

                                login_submit_element.disabled = true;
                                cancel_element.disabled = true;
                                email_element.disabled = true;
                                password_element.disabled = true;
                                if (spinner_loading.classList.contains("hidden")) spinner_loading.classList.remove("hidden");
                                disableAside = true;
                            });
                        }

                        sendTelemetry("login-submit-button-clicked", "settings.js::notefoxAccountLoginSignupManage");
                    };
                } catch (e) {
                    console.error(e);
                    onError("settings.js::notefoxAccountLoginSignupManage::login_submit_element-events|login", e.message);
                }
            } else if (action === "signup" || action === null) {
                title.innerText = all_strings["notefox-account-button-settings-signup"];
                if (document
                    .getElementById("notefox-account-signup-section")
                    .classList.contains("hidden")) document
                    .getElementById("notefox-account-signup-section")
                    .classList.remove("hidden");
                if (document
                    .getElementById("account-section--signup-grid")
                    .classList.contains("hidden")) document
                    .getElementById("account-section--signup-grid")
                    .classList.remove("hidden");
                document.getElementById("text-account").innerHTML = all_strings["notefox-account-signing-up-text"]
                    .replaceAll("{{parameters1}}", "href='" + links.terms + "'")
                    .replace("{{parameters2}}", "href='" + links.privacy + "'");

                document.getElementById("verify-signup-submit").classList.add("hidden");
                document
                    .getElementById("verify-signup-new-code")
                    .classList.add("hidden");

                document.getElementById("signup-username").value = "";
                document.getElementById("signup-email").value = "";
                document.getElementById("signup-password").value = "";
                document.getElementById("signup-confirm-password").value = "";

                document.getElementById("signup-already-account-text").innerHTML = all_strings["notefox-account-already-an-account"];
                document.getElementById("signup-already-account-button").innerText = all_strings["notefox-account-button-settings-login"];
                document.getElementById("signup-already-account-button").onclick = function () {
                    notefoxAccountLoginSignupManage("login");

                    sendTelemetry("signup-already-account-button-clicked", "settings.js::notefoxAccountLoginSignupManage");
                };

                let signup_submit_element = document.getElementById("signup-submit");
                if (signup_submit_element.classList.contains("hidden")) signup_submit_element.classList.remove("hidden");

                let cancel_element = document.getElementById("signup-cancel");
                let email_element = document.getElementById("signup-email");
                let username_element = document.getElementById("signup-username");
                let password_element = document.getElementById("signup-password");
                let confirm_password_element = document.getElementById("signup-confirm-password");
                let spinner_loading = document.getElementById("loading-signup");

                signup_submit_element.disabled = false;
                cancel_element.disabled = false;
                email_element.disabled = false;
                username_element.disabled = false;
                password_element.disabled = false;
                confirm_password_element.disabled = false;
                spinner_loading.classList.add("hidden");

                if (email_element.classList.contains("textbox-error")) email_element.classList.remove("textbox-error");
                if (username_element.classList.contains("textbox-error")) username_element.classList.remove("textbox-error");
                if (password_element.classList.contains("textbox-error")) password_element.classList.remove("textbox-error");
                if (confirm_password_element.classList.contains("textbox-error")) confirm_password_element.classList.remove("textbox-error");

                try {
                    email_element.onfocus = function () {
                        if (email_element.classList.contains("textbox-error")) email_element.classList.remove("textbox-error");
                    };
                    email_element.onblur = function () {
                        if (email_element.value === "") email_element.classList.add("textbox-error");
                    };
                    email_element.onkeyup = function (e) {
                        if (e.key === "Enter") {
                            password_element.focus();
                        }
                    }
                } catch (e) {
                    console.error(e);
                    onError("settings.js::notefoxAccountLoginSignupManage::email_element-events|signup", e.message);
                }

                try {
                    username_element.onfocus = function () {
                        if (username_element.classList.contains("textbox-error")) username_element.classList.remove("textbox-error");
                    };
                    username_element.onblur = function () {
                        if (username_element.value === "") username_element.classList.add("textbox-error");
                    };

                    //if press enter
                    username_element.onkeyup = function (e) {
                        if (e.key === "Enter") {
                            email_element.focus();
                        }
                    }
                } catch (e) {
                    console.error(e);
                    onError("settings.js::notefoxAccountLoginSignupManage::username_element-events|signup", e.message);
                }

                try {
                    password_element.onfocus = function () {
                        if (password_element.classList.contains("textbox-error")) password_element.classList.remove("textbox-error");
                    };
                    password_element.onblur = function () {
                        if (password_element.value === "") password_element.classList.add("textbox-error");
                    };

                    password_element.onkeyup = function (e) {
                        if (e.key === "Enter") {
                            confirm_password_element.focus();
                        }
                    }
                } catch (e) {
                    console.error(e);
                    onError("settings.js::notefoxAccountLoginSignupManage::password_element-events|signup", e.message);
                }

                try {
                    confirm_password_element.onfocus = function () {
                        if (confirm_password_element.classList.contains("textbox-error")) confirm_password_element.classList.remove("textbox-error");
                    };
                    confirm_password_element.onblur = function () {
                        if (confirm_password_element.value === "") confirm_password_element.classList.add("textbox-error");
                    };

                    confirm_password_element.onkeyup = function (e) {
                        if (e.key === "Enter") {
                            signup_submit_element.click();
                        }
                    };
                } catch (e) {
                    console.error(e);
                    onError("settings.js::notefoxAccountLoginSignupManage::confirm_password_element-events|signup", e.message);
                }

                try {
                    signup_submit_element.onclick = function () {
                        let username = document.getElementById("signup-username").value;
                        let password = document.getElementById("signup-password").value;
                        let password2 = document.getElementById("signup-confirm-password").value;
                        let email = document.getElementById("signup-email").value;

                        if (username === "" || password === "" || password2 === "" || email === "") {
                            showMessageNotefoxAccount(all_strings["empty-fields-alert"], true);

                            if (username === "") username_element.classList.add("textbox-error");
                            if (password === "") password_element.classList.add("textbox-error");
                            if (password2 === "") confirm_password_element.classList.add("textbox-error");
                            if (email === "") email_element.classList.add("textbox-error");
                            signup_submit_element.disabled = false;
                            spinner_loading.classList.add("hidden");
                        } else if (password !== password2) {
                            showMessageNotefoxAccount(all_strings["passwords-not-equal-alert"], true);

                            password_element.classList.add("textbox-error");
                            confirm_password_element.classList.add("textbox-error");
                            signup_submit_element.disabled = false;
                            spinner_loading.classList.add("hidden");
                        } else if (!isStrongPassword(password)) {
                            showMessageNotefoxAccount(all_strings["password-not-strong-alert"], true);

                            password_element.classList.add("textbox-error");
                            confirm_password_element.classList.add("textbox-error");
                            signup_submit_element.disabled = false;
                            spinner_loading.classList.add("hidden");
                        } else {
                            requestNotefoxServerPermission().then(granted => {
                                if (!granted) {
                                    showMessageNotefoxAccount(getString("notefox-account-permission-denied-alert"), true);
                                    return;
                                }
                                callApiAndHandle("signup", {username: username, password: password, email: email});

                                signup_submit_element.disabled = true;
                                cancel_element.disabled = true;
                                email_element.disabled = true;
                                username_element.disabled = true;
                                password_element.disabled = true;
                                confirm_password_element.disabled = true;
                                if (spinner_loading.classList.contains("hidden")) spinner_loading.classList.remove("hidden");
                                disableAside = true;
                            });
                        }

                        sendTelemetry("signup-submit-button-clicked", "settings.js::notefoxAccountLoginSignupManage");
                    };
                } catch (e) {
                    console.error(e);
                    onError("settings.js::notefoxAccountLoginSignupManage::signup_submit_element-events|signup", e.message);
                }
            } else if (action === "manage") {
                //console.log(`Data: ${JSON.stringify(data)}`);
                if (data !== null) {
                    //the revision of a previous session doesn't count: the first synchronisation must merge
                    browser.storage.local.remove(["sync-revision", "sync-status", "sync-last-error"])
                        .then(() => browser.storage.sync.set({"notefox-account": data}))
                        .then((result) => {
                            setNotefoxAccountLoginSignupManageButton();
                            notefoxAccountLoginSignupManage("manage");
                        });
                }
            }
        }
    });
}

function updateSyncDatetime() {
    sync_local.get("last-sync").then((result) => {
        let last_sync = correctDatetime(result["last-sync"]);
        if (result["last-sync"] === undefined || result["last-sync"] === null) last_sync = all_strings["never-update"];
        document.getElementById("last-sync").innerHTML = all_strings["notefox-account-label-last-sync-text"]
            .replaceAll("{{last-sync}}", last_sync)
            .replaceAll("{{parameters}}", "class=''");
    });
}

let server_status = null;

/**
 * Read GET /status once and warn the user when a part of the server is not
 * available (database, schema or mailer)
 * @returns {Promise<void>}
 */
async function checkServerStatus() {
    const warning_element = document.getElementById("account-server-status");
    if (warning_element === null) return;

    const result = await callApi("api-status", {});
    if (!result.ok || result.data === null || result.data === undefined) {
        //the server is unreachable: it is already reported by the other messages
        server_status = null;
        warning_element.classList.add("hidden");
        refreshSavAccountButtons();
        return;
    }

    server_status = result.data;
    refreshSavAccountButtons();

    let areas = [];
    if (server_status["database"] === false) areas.push(getString("notefox-account-server-status-area-database", "database"));
    if (server_status["schema"] === false) areas.push(getString("notefox-account-server-status-area-schema", "schema"));
    if (server_status["mailer"] === false) areas.push(getString("notefox-account-server-status-area-mailer", "mailer"));

    if (areas.length > 0) {
        warning_element.innerHTML = getString("notefox-account-server-status-warning").replaceAll("{{areas}}", areas.join(", "));
        if (warning_element.classList.contains("hidden")) warning_element.classList.remove("hidden");
    } else {
        warning_element.innerHTML = "";
        warning_element.classList.add("hidden");
    }
}

/**
 * True when the server keeps the v1 mirror table, i.e. when a synchronisation
 * history can exist at all
 * @returns {boolean}
 */
function isSyncHistoryAvailable() {
    if (server_status === null || server_status === undefined) return true;
    const details = server_status["schema-details"];
    if (details === undefined || details === null || details["legacy-mirror"] === undefined) return true;
    return details["legacy-mirror"] !== false;
}

let history_selected_snapshot = null;

/**
 * Sync history permission of the account ("history-enabled" of
 * POST /data/services): null when it has not been read yet
 * @type {boolean|null}
 */
let sync_history_enabled = null;

/**
 * Open the page explaining how to obtain the sync history permission, in a new
 * tab: it is never opened on its own, only when the user asks for it
 */
function openSyncHistoryHelpPage() {
    chrome.tabs.create({url: links.history_sync_help});
}

/**
 * Show, in the history section, the button that opens the page explaining how
 * to obtain the sync history permission
 */
function showSyncHistoryHelpButton() {
    const how_to_get_element = document.getElementById("history-how-to-get");
    if (how_to_get_element === null) return;

    how_to_get_element.value = getString("notefox-account-button-settings-history-how-to-get");
    if (how_to_get_element.classList.contains("hidden")) how_to_get_element.classList.remove("hidden");
}

/**
 * Read the sync history permission of the account (data/services) and update
 * the row in the manage section: the history is a permission, not a feature,
 * so an account without it is offered the way to obtain it
 * @param account - the stored "notefox-account" object
 * @returns {Promise<void>}
 */
async function loadSyncHistoryPermission(account) {
    const row = document.getElementById("manage-history-row");
    const text_element = document.getElementById("manage-history-text");
    const button = document.getElementById("manage-history-button");
    if (row === null || text_element === null || button === null) return;

    sync_history_enabled = null;

    if (account === undefined || account === null || account["login-id"] === undefined) return;

    const result = await callApi("get-services", {
        "login-id": account["login-id"], token: account["token"],
    });

    if (!result.ok || result.data === null || result.data === undefined || result.data["history-enabled"] === undefined) {
        //the permission is unknown (old server, network error): the row stays
        //as it is and the 433 is handled when the history is opened
        return;
    }

    sync_history_enabled = result.data["history-enabled"] === true;

    if (sync_history_enabled) {
        text_element.innerHTML = getString("notefox-account-settings-history-text");
        button.value = getString("notefox-account-button-settings-history");
    } else {
        text_element.innerHTML = getString("notefox-account-settings-history-not-enabled-text");
        button.value = getString("notefox-account-button-settings-history-how-to-get");
    }
}

/**
 * Format a date of the synchronisation history, tolerating a missing value
 * @param value {string|undefined|null}
 * @returns {string}
 */
function syncHistoryDate(value) {
    if (value === undefined || value === null || value === "") return all_strings["never-update"];
    return correctDatetime(value);
}

/**
 * Load the dated list of the previous synced versions (data/get/history)
 * @param account - the stored "notefox-account" object
 * @returns {Promise<void>}
 */
async function loadSyncHistory(account) {
    const list_element = document.getElementById("account-section--history-list");
    const text_element = document.getElementById("account-section--history-text");
    const spinner_loading = document.getElementById("loading-history");
    if (list_element === null) return;

    const result = await callApi("get-history", {
        "login-id": account["login-id"], token: account["token"],
    });

    spinner_loading.classList.add("hidden");
    list_element.innerHTML = "";

    if (result.code === 433) {
        //the account has no sync history permission: the page explaining how to
        //obtain it is offered with a button, never opened on its own
        sync_history_enabled = false;
        text_element.innerHTML = getString("notefox-account-history-not-enabled");
        showSyncHistoryHelpButton();
        return;
    }

    if (result.code === 432) {
        //this service keeps no history at all: it is not an error
        text_element.innerHTML = getString("notefox-account-history-not-available");
        return;
    }

    let entries = [];
    if (result.data !== null && result.data !== undefined && Array.isArray(result.data["entries"])) entries = result.data["entries"];

    if (!result.ok && result.code !== 201) {
        showMessageNotefoxAccount(getAccountErrorString(result.code), true);
        return;
    }

    if (entries.length === 0) {
        //an empty history is a normal state
        let empty_element = document.createElement("div");
        empty_element.innerHTML = getString("notefox-account-history-empty");
        list_element.appendChild(empty_element);
        return;
    }

    entries.forEach(function (entry) {
        let entry_element = document.createElement("input");
        entry_element.type = "button";
        entry_element.className = "button width-100 margin-top-5-px";
        entry_element.value = getString("notefox-account-history-entry")
            .replaceAll("{{inserted-date}}", syncHistoryDate(entry["inserted-date"]))
            .replaceAll("{{updated-locally-date}}", syncHistoryDate(entry["updated-locally-date"]));
        entry_element.onclick = function () {
            selectSyncHistoryEntry(account, entry);

            sendTelemetry("history-entry-clicked", "settings.js::loadSyncHistory");
        };
        list_element.appendChild(entry_element);
    });
}

/**
 * Download the version chosen by the user and ask for a confirmation before
 * applying it (data/get/history/download)
 * @param account - the stored "notefox-account" object
 * @param entry - the entry chosen in the list
 * @returns {Promise<void>}
 */
async function selectSyncHistoryEntry(account, entry) {
    const restore_element = document.getElementById("history-restore");
    const spinner_loading = document.getElementById("loading-history");

    history_selected_snapshot = null;
    restore_element.classList.add("hidden");
    if (spinner_loading.classList.contains("hidden")) spinner_loading.classList.remove("hidden");

    const result = await callApi("get-history-download", {
        "login-id": account["login-id"], token: account["token"], id: entry["id"],
    });

    spinner_loading.classList.add("hidden");

    if (result.code === 201) {
        //the entry does not exist any more
        showMessageNotefoxAccount(getString("notefox-account-history-entry-not-found"), true);
        return;
    }

    if (result.code === 433) {
        //the permission has been revoked in the meantime
        sync_history_enabled = false;
        showMessageNotefoxAccount(getString("notefox-account-history-not-enabled"), true);
        showSyncHistoryHelpButton();
        return;
    }

    if (!result.ok || result.data === null || result.data === undefined || result.data["data"] === undefined) {
        showMessageNotefoxAccount(getAccountErrorString(result.code), true);
        return;
    }

    history_selected_snapshot = result.data["data"];

    showMessageNotefoxAccount(getString("notefox-account-history-selected")
        .replaceAll("{{date}}", syncHistoryDate(result.data["inserted-date"])), true);

    restore_element.disabled = false;
    if (restore_element.classList.contains("hidden")) restore_element.classList.remove("hidden");
    restore_element.onclick = function () {
        restoreSyncHistory();

        sendTelemetry("history-restore-button-clicked", "settings.js::selectSyncHistoryEntry");
    };
}

/**
 * Apply the downloaded version locally and let the sync service send it as a
 * normal insert
 * @returns {Promise<void>}
 */
async function restoreSyncHistory() {
    const restore_element = document.getElementById("history-restore");
    const cancel_element = document.getElementById("history-cancel");
    const spinner_loading = document.getElementById("loading-history");

    if (history_selected_snapshot === null) return;

    restore_element.disabled = true;
    cancel_element.disabled = true;
    if (spinner_loading.classList.contains("hidden")) spinner_loading.classList.remove("hidden");
    disableAside = true;

    const result = await callApi("sync-restore", {snapshot: history_selected_snapshot});

    spinner_loading.classList.add("hidden");
    cancel_element.disabled = false;
    disableAside = false;

    if (result.ok) {
        history_selected_snapshot = null;
        restore_element.classList.add("hidden");
        showMessageNotefoxAccount(getString("notefox-account-history-restored"));
        loadSettings();
    } else {
        restore_element.disabled = false;
        showMessageNotefoxAccount(getAccountErrorString(result.code), true);
    }
}

let otp_enabled = null;

/**
 * Read the state of the two-factor authentication (otp/status) and update the
 * row in the manage section
 * @param account - the stored "notefox-account" object
 * @returns {Promise<void>}
 */
async function loadOtpState(account) {
    const row = document.getElementById("manage-otp-row");
    const state_element = document.getElementById("manage-otp-state");
    const button = document.getElementById("manage-otp-button");
    if (row === null || state_element === null || button === null) return;

    otp_enabled = null;
    state_element.innerHTML = getString("notefox-account-otp-state-unknown");
    button.value = getString("notefox-account-button-settings-otp-disable");
    button.disabled = true;
    if (row.classList.contains("hidden")) row.classList.remove("hidden");

    if (account === undefined || account === null || account["login-id"] === undefined) return;

    const result = await callApi("otp-status", {
        "login-id": account["login-id"], token: account["token"],
    });

    if (result.code === 503) {
        //the server schema is incomplete: the two-factor cannot be managed at all
        row.classList.add("hidden");
        return;
    }

    if (!result.ok || result.data === null || result.data === undefined || result.data["otp-enabled"] === undefined) {
        //the state is unknown: the row stays visible but disabled
        return;
    }

    otp_enabled = result.data["otp-enabled"] !== false;
    state_element.innerHTML = getString(otp_enabled ? "notefox-account-otp-state-enabled" : "notefox-account-otp-state-disabled");
    button.value = getString(otp_enabled ? "notefox-account-button-settings-otp-disable" : "notefox-account-button-settings-otp-enable");
    button.disabled = false;
}

/**
 * Load the active sessions list from the API and render them
 */
async function loadActiveSessions(account, list_element, spinner) {
    if (account === undefined || account === null || account["login-id"] === undefined) {
        spinner.classList.add("hidden");
        return;
    }

    const result = await callApi("get-sessions", {
        "login-id": account["login-id"], token: account["token"],
    });

    spinner.classList.add("hidden");

    if (!result.ok || result.data === null || result.data === undefined || result.data["sessions"] === undefined) {
        list_element.innerHTML = "<div class='session-empty'>" + getString("notefox-account-sessions-empty") + "</div>";
        return;
    }

    const sessions = result.data["sessions"];
    if (sessions.length === 0) {
        list_element.innerHTML = "<div class='session-empty'>" + getString("notefox-account-sessions-empty") + "</div>";
        return;
    }

    list_element.innerHTML = "";
    sessions.forEach(function (entry) {
        let item = document.createElement("div");
        item.className = "session-item" + (entry["current"] ? " session-item--current" : "");

        let info = document.createElement("div");
        info.className = "session-item-info";

        let id_line = document.createElement("div");
        id_line.className = "session-item-id";
        let id_code = document.createElement("code");
        id_code.textContent = entry["login-id-short"];
        id_line.appendChild(id_code);
        if (entry["current"]) {
            let badge = document.createElement("span");
            badge.className = "session-badge";
            badge.textContent = getString("notefox-account-sessions-current");
            id_line.appendChild(badge);
        }
        info.appendChild(id_line);

        let details = document.createElement("div");
        details.className = "session-item-details";

        if (entry["ip-address"]) {
            let ip = document.createElement("span");
            ip.textContent = entry["ip-address"];
            details.appendChild(ip);
        }

        if (entry["verified"]) {
            if (details.childNodes.length > 0) {
                let sep = document.createElement("span");
                sep.className = "session-item-sep";
                sep.textContent = "·";
                details.appendChild(sep);
            }
            let date_span = document.createElement("span");
            let parsed = new Date(entry["verified"].replace(" ", "T"));
            date_span.textContent = isNaN(parsed.getTime()) ? entry["verified"] : parsed.toLocaleString();
            details.appendChild(date_span);
        }

        if (entry["expiry"]) {
            if (details.childNodes.length > 0) {
                let sep = document.createElement("span");
                sep.className = "session-item-sep";
                sep.textContent = "·";
                details.appendChild(sep);
            }
            let expiry_span = document.createElement("span");
            let parsed_expiry = new Date(entry["expiry"].replace(" ", "T"));
            let expiry_text = isNaN(parsed_expiry.getTime()) ? entry["expiry"] : parsed_expiry.toLocaleString();
            expiry_span.textContent = getString("notefox-account-sessions-expires").replace("{{date}}", expiry_text);
            details.appendChild(expiry_span);
        }

        info.appendChild(details);
        item.appendChild(info);

        if (!entry["current"]) {
            let revoke_btn = document.createElement("input");
            revoke_btn.type = "button";
            revoke_btn.className = "button button-red session-revoke-button";
            revoke_btn.value = getString("notefox-account-sessions-revoke");
            revoke_btn.onclick = function () {
                if (!confirm(getString("notefox-account-sessions-revoke-confirm"))) return;
                revoke_btn.disabled = true;
                revokeSession(account, entry["login-id"], list_element, spinner);
            };
            item.appendChild(revoke_btn);
        }

        list_element.appendChild(item);
    });
}

async function revokeSession(account, target_login_id, list_element, spinner) {
    const result = await callApi("revoke-session", {
        "login-id": account["login-id"], token: account["token"], target: target_login_id,
    });

    if (result.ok) {
        showMessageNotefoxAccount(getString("notefox-account-sessions-revoked"), false);
        if (spinner.classList.contains("hidden")) spinner.classList.remove("hidden");
        loadActiveSessions(account, list_element, spinner);
    } else {
        showMessageNotefoxAccount(result.description || "Error", true);
    }
}

/**
 * Email of the account, stored at login: it is needed by the endpoints that
 * send a confirmation email (password change, two-factor)
 * @param account - the stored "notefox-account" object
 * @returns {string} - the email or an empty string when it is unknown
 */
function getNotefoxAccountEmail(account) {
    if (account !== undefined && account !== null && account["email"] !== undefined && account["email"] !== null) return account["email"];
    return "";
}

/**
 * The access to the Notefox servers is an optional permission: it's requested only when the Notefox account,
 * the telemetry or the automatic sending of the error logs are used.
 * NB: it must be called directly by a user action (e.g. onclick), otherwise Firefox rejects the request
 * @returns {Promise<boolean>} - true if the permission is granted
 */
function requestNotefoxServerPermission() {
    const permissionsToRequest = {
        origins: ["https://*.notefox.eu/*"]
    };
    try {
        return chrome.permissions.request(permissionsToRequest).catch(e => {
            console.error("P11)) " + e);
            onError("settings.js::requestNotefoxServerPermission::P11", e.message);
            return false;
        });
    } catch (e) {
        console.error("P12)) " + e);
        onError("settings.js::requestNotefoxServerPermission::P12", e.message);
        return Promise.resolve(false);
    }
}

/**
 * Check if the access to the Notefox servers is granted
 * @returns {Promise<boolean>}
 */
function hasNotefoxServerPermission() {
    return chrome.permissions.contains({origins: ["https://*.notefox.eu/*"]}).catch(() => false);
}

/**
 * Call the API v2 through the background bridge and await its answer
 * @param type {string} - the type of the request (see api_request in js/api-service.js)
 * @param data {object} - the payload of the request
 * @returns {Promise<{ok: boolean, status: string, code: number, data: any, description: (string|undefined)}>}
 */
async function callApi(type, data = {}) {
    let result = undefined;
    try {
        result = await chrome.runtime.sendMessage({api: true, type: type, data: data});
    } catch (e) {
        console.error("[settings.js::callApi] " + type, e);
    }

    if (result === undefined || result === null || result["code"] === undefined) {
        //the background page did not answer: treated as a network failure
        result = {ok: false, status: "Error", code: 499, data: null, description: "No answer from the API"};
    }

    return result;
}

/**
 * Call the API v2 and dispatch the answer to the handler of that flow
 * @param type {string} - the type of the request
 * @param data {object} - the payload of the request
 * @returns {Promise<{ok: boolean, status: string, code: number, data: any, description: (string|undefined)}>}
 */
async function callApiAndHandle(type, data = {}) {
    const result = await callApi(type, data);
    dispatchApiResponse(type, result);
    return result;
}

function dispatchApiResponse(type, data) {
    switch (type) {
        case "signup":
            signUpResponse(data);
            break;
        case "signup-new-code":
            signUpNewCodeResponse(data);
            break;
        case "signup-verify":
            signUpVerifyResponse(data);
            break;
        case "login":
            loginResponse(data);
            break;
        case "login-new-code":
            loginNewCodeResponse(data);
            break;
        case "login-verify":
            loginVerifyResponse(data);
            break;
        case "logout":
            logoutResponse(data);
            break;
        case "logout-all":
            logoutAllResponse(data);
            break;
        case "delete-account":
            deleteResponse(data);
            break;
        case "delete-account-verify":
            deleteVerifyResponse(data);
            break;
        case "delete-account-new-code":
            deleteVerifyNewCodeResponse(data);
            break;
        case "change-password":
            changePasswordResponse(data);
            break;
        case "change-password-verify":
            changePasswordVerifyResponse(data);
            break;
        case "change-password-new-code":
            changePasswordNewCodeResponse(data);
            break;
        case "otp-enable":
            otpEnableResponse(data);
            break;
        case "otp-disable":
            otpDisableResponse(data);
            break;
        case "otp-disable-verify":
            otpDisableVerifyResponse(data);
            break;
        default:
            console.error("Error: " + type + " is not a valid type");
            onError("settings.js::dispatchApiResponse", "Error: " + type + " is not a valid type");
    }

    disableAside = false;
}

function showMessageNotefoxAccount(message, warning = false) {
    let notefox_section = document.getElementById("account-section");
    let notefox_visible = notefox_section.style.display !== "none";
    let notefox_message = document.getElementById("message-from-api");
    if (notefox_message.classList.contains("hidden")) notefox_message.classList.remove("hidden");
    if (notefox_message.classList.contains("section-warning")) notefox_message.classList.remove("section-warning");
    if (notefox_visible) {
        notefox_message.innerHTML = message;

        if (warning) notefox_message.classList.add("section-warning");
    }
}

function signUpResponse(data) {
    document.getElementById("signup-cancel").disabled = false;
    //data should be defined as {code: X, status: Y, data: Z}

    let submit_element = document.getElementById("signup-submit");
    let cancel_element = document.getElementById("signup-cancel");
    let email_element = document.getElementById("signup-email");
    let username_element = document.getElementById("signup-username");
    let password_element = document.getElementById("signup-password");
    let confirm_password_element = document.getElementById("signup-confirm-password");
    let verify_signup_element = document.getElementById("verify-signup");
    let spinner_loading = document.getElementById("loading-signup");

    submit_element.disabled = false;
    cancel_element.disabled = false;
    email_element.disabled = false;
    username_element.disabled = false;
    password_element.disabled = false;
    confirm_password_element.disabled = false;
    verify_signup_element.classList.add("hidden");
    disableAside = false;
    if (spinner_loading.classList.contains("hidden")) spinner_loading.classList.remove("hidden");

    if (data !== undefined && data.code !== undefined && data.status !== undefined) {
        if (data.code === 200) {
            //Success
            notefoxAccountLoginSignupManage("verify-signup", {
                email: email_element.value, password: password_element.value,
            });
        } else if (data.code === 400 || data.code === 401) {
            //Error
            showMessageNotefoxAccount(getAccountErrorString(data.code), true);
        } else {
            //Unknown
            showMessageNotefoxAccount(getAccountErrorString(data.code), true);
            spinner_loading.classList.add("hidden");
        }
        spinner_loading.classList.add("hidden");
    }
}

function signUpNewCodeResponse(data) {
    let submit_element = document.getElementById("verify-signup-submit");
    let new_code_element = document.getElementById("verify-signup-new-code");
    if (submit_element.classList.contains("hidden")) submit_element.classList.remove("hidden");
    if (new_code_element.classList.contains("hidden")) new_code_element.classList.remove("hidden");

    let cancel_element = document.getElementById("signup-cancel");
    let code_element = document.getElementById("verify-signup-code");
    let email_element = document.getElementById("verify-signup-email");
    let password_element = document.getElementById("verify-signup-password");
    let spinner_loading = document.getElementById("loading-signup");

    submit_element.disabled = false;
    new_code_element.disabled = false;
    cancel_element.disabled = false;
    code_element.disabled = false;
    disableAside = false;
    if (spinner_loading.classList.contains("hidden")) spinner_loading.classList.remove("hidden");

    if (data !== undefined && data.code !== undefined && data.status !== undefined) {
        if (data.code === 200) {
            //Success
            showMessageNotefoxAccount(all_strings["notefox-account-message-verification-code-sent"]);
        } else if (data.code === 400 || data.code === 401) {
            //Error
            showMessageNotefoxAccount(getAccountErrorString(data.code), true);
        } else if (data.code === 412) {
            showMessageNotefoxAccount(getAccountErrorString(data.code), true);
        } else {
            //Unknown
            showMessageNotefoxAccount(getAccountErrorString(data.code), true);
            spinner_loading.classList.add("hidden");
        }
        spinner_loading.classList.add("hidden");
    }
}

function signUpVerifyResponse(data) {
    let submit_element = document.getElementById("verify-signup-submit");
    let new_code_element = document.getElementById("verify-signup-new-code");
    if (submit_element.classList.contains("hidden")) submit_element.classList.remove("hidden");
    if (new_code_element.classList.contains("hidden")) new_code_element.classList.remove("hidden");

    let cancel_element = document.getElementById("signup-cancel");
    let code_element = document.getElementById("verify-signup-code");
    let email_element = document.getElementById("verify-signup-email");
    let password_element = document.getElementById("verify-signup-password");
    let spinner_loading = document.getElementById("loading-signup");

    submit_element.disabled = false;
    new_code_element.disabled = false;
    cancel_element.disabled = false;
    code_element.disabled = false;
    disableAside = false;
    if (spinner_loading.classList.contains("hidden")) spinner_loading.classList.remove("hidden");

    if (data !== undefined && data.code !== undefined && data.status !== undefined) {
        if (data.code === 200) {
            //Success
            showMessageNotefoxAccount("Verify: OK");
            notefoxAccountLoginSignupManage("login", {
                email: email_element.value,
            });
        } else if (data.code === 400 || data.code === 401) {
            //Error
            showMessageNotefoxAccount(`Verify: Error (${data.code})`, true);
        } else if (data.code === 410) {
            //Invalid credentials
            showMessageNotefoxAccount(getAccountErrorString(data.code), true);
            notefoxAccountLoginSignupManage("verify-signup", {
                email: email_element.value,
            });
        } else if (data.code === 413) {
            //invalid verification code
            showMessageNotefoxAccount(getAccountErrorString(data.code), true);
        } else if (data.code === 414) {
            //user already used
            showMessageNotefoxAccount(getAccountErrorString(data.code), true);
        } else {
            //Unknown
            showMessageNotefoxAccount(getAccountErrorString(data.code), true);
            spinner_loading.classList.add("hidden");
        }
        spinner_loading.classList.add("hidden");
    }
}

function loginResponse(data) {
    let login_submit_element = document.getElementById("login-submit");
    let cancel_element = document.getElementById("login-cancel");
    let email_element = document.getElementById("login-email");
    let password_element = document.getElementById("login-password");
    let spinner_loading = document.getElementById("loading-login");
    let verify_email_element = document.getElementById("verify-email-not-actived");

    login_submit_element.disabled = false;
    cancel_element.disabled = false;
    email_element.disabled = false;
    password_element.disabled = false;
    disableAside = false;
    if (spinner_loading.classList.contains("hidden")) spinner_loading.classList.remove("hidden");

    if (data !== undefined && data.code !== undefined && data.status !== undefined) {
        if (data.code === 200 && data["data"] !== undefined && data["data"]["otp-required"] === false) {
            //Success: the two-factor authentication is disabled, the token is already there
            let account = data["data"];
            account["email"] = email_element.value;
            notefoxAccountLoginSignupManage("manage", account, (firstTime = true));
        } else if (data.code === 200 && data["data"] !== undefined) {
            //Success: a verification code has been emailed
            notefoxAccountLoginSignupManage("verify-login", {
                email: email_element.value, password: password_element.value, "login-id": data["data"]["login-id"],
            });
        } else if (data.code === 400 || data.code === 401) {
            //Error
            showMessageNotefoxAccount(getAccountErrorString(data.code), true);
        } else if (data.code === 410) {
            //Invalid credentials
            showMessageNotefoxAccount(getAccountErrorString(data.code), true);
        } else if (data.code === 411) {
            //Account not verified (need to verify email)
            showMessageNotefoxAccount(getAccountErrorString(data.code), true);
            if (verify_email_element.classList.contains("hidden")) verify_email_element.classList.remove("hidden");
            login_submit_element.disabled = true;
            login_submit_element.classList.add("hidden");
            verify_email_element.onclick = function () {
                notefoxAccountLoginSignupManage("verify-signup", {
                    email: email_element.value,
                });

                sendTelemetry("verify-email-not-actived-button-clicked", "settings.js::notefoxAccountLoginSignupManage");
            };
        } else {
            //Unknown
            showMessageNotefoxAccount(getAccountErrorString(data.code), true);
            spinner_loading.classList.add("hidden");
        }
        spinner_loading.classList.add("hidden");
    }
}

function loginNewCodeResponse(data) {
    let submit_element = document.getElementById("verify-login-submit");
    let new_code_element = document.getElementById("verify-login-new-code");
    if (submit_element.classList.contains("hidden")) submit_element.classList.remove("hidden");
    if (new_code_element.classList.contains("hidden")) new_code_element.classList.remove("hidden");

    let cancel_element = document.getElementById("login-cancel");
    let code_element = document.getElementById("verify-login-code");
    let spinner_loading = document.getElementById("loading-login");

    submit_element.disabled = false;
    new_code_element.disabled = false;
    cancel_element.disabled = false;
    code_element.disabled = false;
    disableAside = false;
    if (spinner_loading.classList.contains("hidden")) spinner_loading.classList.remove("hidden");

    if (data !== undefined && data.code !== undefined && data.status !== undefined) {
        if (data.code === 200) {
            //Success
            showMessageNotefoxAccount(all_strings["notefox-account-message-verification-code-sent"]);
        } else if (data.code === 400 || data.code === 401) {
            //Error
            showMessageNotefoxAccount(getAccountErrorString(data.code), true);
        } else if (data.code === 410) {
            //Invalid credentials
            showMessageNotefoxAccount(getAccountErrorString(data.code), true);
        } else if (data.code === 415) {
            //Invalid login-id or already verified
            showMessageNotefoxAccount(getAccountErrorString(data.code), true);
        } else {
            //Unknown
            showMessageNotefoxAccount(getAccountErrorString(data.code), true);
            spinner_loading.classList.add("hidden");
        }
        spinner_loading.classList.add("hidden");
    }
}

function loginVerifyResponse(data) {
    let submit_element = document.getElementById("verify-login-submit");
    let new_code_element = document.getElementById("verify-login-new-code");
    if (submit_element.classList.contains("hidden")) submit_element.classList.remove("hidden");
    if (new_code_element.classList.contains("hidden")) new_code_element.classList.remove("hidden");

    let cancel_element = document.getElementById("login-cancel");
    let code_element = document.getElementById("verify-login-code");
    let email_element = document.getElementById("login-email");
    let password_element = document.getElementById("login-password");
    let spinner_loading = document.getElementById("loading-login");

    submit_element.disabled = false;
    new_code_element.disabled = false;
    cancel_element.disabled = false;
    code_element.disabled = false;
    disableAside = false;
    if (spinner_loading.classList.contains("hidden")) spinner_loading.classList.remove("hidden");

    if (data !== undefined && data.code !== undefined && data.status !== undefined) {
        if (data.code === 200) {
            //Success
            let account = data["data"];
            if (account !== undefined && account !== null) account["email"] = email_element.value;
            notefoxAccountLoginSignupManage("manage", account, (firstTime = true));

            //location.reload();
        } else if (data.code === 400 || data.code === 401) {
            //Error
            showMessageNotefoxAccount(getAccountErrorString(data.code), true);
        } else if (data.code === 410 && data["data"] !== undefined && data["data"]["login-id"] !== undefined) {
            //Invalid credentials
            showMessageNotefoxAccount(getAccountErrorString(data.code), true);
            notefoxAccountLoginSignupManage("verify-login", {
                email: email_element.value, password: password_element.value, "login-id": data["data"]["login-id"],
            });
        } else if (data.code === 413) {
            //Invalid verification code
            showMessageNotefoxAccount(getAccountErrorString(data.code), true);
        } else {
            //Unknown
            showMessageNotefoxAccount(getAccountErrorString(data.code), true);
            spinner_loading.classList.add("hidden");
        }
        spinner_loading.classList.add("hidden");
    }
}

function logoutResponse(data) {
    if (data !== undefined && data.code !== undefined && data.status !== undefined) {
        if (data.code === 200 || data.code === 451) {
            //Success
            browser.storage.sync.remove("notefox-account").then((result) => {
                removeAccountLocalData()
                    .then((result) => {
                        setNotefoxAccountLoginSignupManageButton();
                        notefoxAccountLoginSignupManage("login");
                        if (data.code === 451) {
                            showMessageNotefoxAccount(getAccountErrorString(data.code), true);
                        }
                    });
            });
        } else if (data.code === 400 || data.code === 401) {
            //Error
            showMessageNotefoxAccount(getAccountErrorString(data.code), true);
        } else {
            //Unknown
            showMessageNotefoxAccount(getAccountErrorString(data.code), true);
        }
    }
}

function logoutAllResponse(data) {
    if (data !== undefined && data.code !== undefined && data.status !== undefined) {
        if (data.code === 200) {
            //Success
            browser.storage.sync.remove("notefox-account").then((result) => {
                removeAccountLocalData()
                    .then((result) => {
                        setNotefoxAccountLoginSignupManageButton();
                        notefoxAccountLoginSignupManage("login");
                    });
            });
        } else if (data.code === 400 || data.code === 401) {
            //Error
            showMessageNotefoxAccount(getAccountErrorString(data.code), true);
        } else if (data.code === 451) {
            //Login-id already disabled or expired
            browser.storage.sync.remove("notefox-account").then(() => {
                removeAccountLocalData()
                    .then(() => {
                        setNotefoxAccountLoginSignupManageButton();
                        notefoxAccountLoginSignupManage("login");
                        showMessageNotefoxAccount(getAccountErrorString(data.code), true);
                    });
            });
        } else {
            //Unknown
            showMessageNotefoxAccount(getAccountErrorString(data.code), true);
        }
    }
}

function changePasswordResponse(data) {
    let change_password_submit_element = document.getElementById("change-password-submit");
    let cancel_element = document.getElementById("change-password-cancel");
    let password_element = document.getElementById("change-password-old-password");
    let new_password_element = document.getElementById("change-password-new-password");
    let new_password_confirm_element = document.getElementById("change-password-new-password-confirm");
    let spinner_loading = document.getElementById("loading-change-password");

    change_password_submit_element.disabled = false;
    cancel_element.disabled = false;
    password_element.disabled = false;
    new_password_element.disabled = false;
    new_password_confirm_element.disabled = false;
    disableAside = false;
    if (spinner_loading.classList.contains("hidden")) spinner_loading.classList.remove("hidden");

    if (data !== undefined && data.code !== undefined && data.status !== undefined) {
        if (data.code === 200) {
            //Success: nothing has been changed yet, a code has been emailed (v2)
            notefoxAccountLoginSignupManage("change-password-verify", {
                password: password_element.value, "new-password": new_password_element.value,
            });
        } else if (data.code === 400 || data.code === 401) {
            //Error
            showMessageNotefoxAccount(getAccountErrorString(data.code), true);
        } else if (data.code === 402) {
            //Login-id not found, disabled, expired or invalid
            showMessageNotefoxAccount(getAccountErrorString(data.code), true);
        } else if (data.code === 405) {
            //Token not valid
            showMessageNotefoxAccount(getAccountErrorString(data.code), true);
        } else if (data.code === 410) {
            //Invalid credentials
            showMessageNotefoxAccount(getAccountErrorString(data.code), true);
        } else {
            //Unknown
            showMessageNotefoxAccount(getAccountErrorString(data.code), true);
            spinner_loading.classList.add("hidden");
        }
        spinner_loading.classList.add("hidden");
    }
}

function changePasswordVerifyResponse(data) {
    let verify_submit_element = document.getElementById("change-password-verify-submit");
    let new_code_element = document.getElementById("change-password-new-code");
    let cancel_element = document.getElementById("change-password-cancel");
    let code_element = document.getElementById("change-password-code");
    let spinner_loading = document.getElementById("loading-change-password");

    verify_submit_element.disabled = false;
    new_code_element.disabled = false;
    cancel_element.disabled = false;
    code_element.disabled = false;
    disableAside = false;
    if (spinner_loading.classList.contains("hidden")) spinner_loading.classList.remove("hidden");

    if (data !== undefined && data.code !== undefined && data.status !== undefined) {
        if (data.code === 200) {
            //Success: the server returns a new session, the other devices are logged out
            let new_session = data["data"];

            chrome.storage.sync.get(["notefox-account"]).then((savedData) => {
                let account = savedData["notefox-account"] !== undefined && savedData["notefox-account"] !== null ? savedData["notefox-account"] : {};

                if (new_session !== undefined && new_session !== null) {
                    if (new_session["login-id"] !== undefined) account["login-id"] = new_session["login-id"];
                    if (new_session["token"] !== undefined) account["token"] = new_session["token"];
                    account["expiry"] = new_session["expiry"] !== undefined ? new_session["expiry"] : null;
                }

                chrome.storage.sync.set({"notefox-account": account});
            });

            showMessageNotefoxAccount(all_strings["notefox-account-button-settings-password-changed"]);

            //disable all textboxes and buttons: the change is done
            verify_submit_element.disabled = true;
            new_code_element.disabled = true;
            code_element.disabled = true;
            cancel_element.disabled = false;
        } else if (data.code === 400 || data.code === 401) {
            //Error
            showMessageNotefoxAccount(getAccountErrorString(data.code), true);
        } else if (data.code === 412 || data.code === 413 || data.code === 415 || data.code === 420) {
            //Code expired, invalid, never requested or too many wrong attempts
            showMessageNotefoxAccount(getAccountErrorString(data.code), true);
            code_element.classList.add("textbox-error");
        } else if (data.code === 410) {
            //Invalid credentials
            showMessageNotefoxAccount(getAccountErrorString(data.code), true);
        } else {
            //Unknown
            showMessageNotefoxAccount(getAccountErrorString(data.code), true);
            spinner_loading.classList.add("hidden");
        }
        spinner_loading.classList.add("hidden");
    }
}

function changePasswordNewCodeResponse(data) {
    let verify_submit_element = document.getElementById("change-password-verify-submit");
    let new_code_element = document.getElementById("change-password-new-code");
    let cancel_element = document.getElementById("change-password-cancel");
    let code_element = document.getElementById("change-password-code");
    let spinner_loading = document.getElementById("loading-change-password");

    verify_submit_element.disabled = false;
    new_code_element.disabled = false;
    cancel_element.disabled = false;
    code_element.disabled = false;
    disableAside = false;
    if (spinner_loading.classList.contains("hidden")) spinner_loading.classList.remove("hidden");

    if (data !== undefined && data.code !== undefined && data.status !== undefined) {
        if (data.code === 200) {
            //Success
            showMessageNotefoxAccount(all_strings["notefox-account-message-verification-code-sent"]);
        } else if (data.code === 400 || data.code === 401) {
            //Error
            showMessageNotefoxAccount(getAccountErrorString(data.code), true);
        } else if (data.code === 415) {
            //No password change has been requested
            showMessageNotefoxAccount(getAccountErrorString(data.code), true);
        } else {
            //Unknown
            showMessageNotefoxAccount(getAccountErrorString(data.code), true);
            spinner_loading.classList.add("hidden");
        }
        spinner_loading.classList.add("hidden");
    }
}

function otpEnableResponse(data) {
    let submit_element = document.getElementById("otp-submit");
    let cancel_element = document.getElementById("otp-cancel");
    let password_element = document.getElementById("otp-password");
    let spinner_loading = document.getElementById("loading-otp");

    submit_element.disabled = false;
    cancel_element.disabled = false;
    password_element.disabled = false;
    disableAside = false;
    if (spinner_loading.classList.contains("hidden")) spinner_loading.classList.remove("hidden");

    if (data !== undefined && data.code !== undefined && data.status !== undefined) {
        if (data.code === 200) {
            //Success: the two-factor authentication is enabled
            otp_enabled = true;
            showMessageNotefoxAccount(getString("notefox-account-message-otp-enabled"));

            submit_element.disabled = true;
            password_element.disabled = true;
            password_element.value = "";
        } else if (data.code === 431) {
            //Already enabled
            otp_enabled = true;
            showMessageNotefoxAccount(getAccountErrorString(data.code), true);
            submit_element.disabled = true;
            password_element.disabled = true;
        } else {
            //Error (410 invalid credentials, 503 incomplete schema, …)
            showMessageNotefoxAccount(getAccountErrorString(data.code), true);
            spinner_loading.classList.add("hidden");
        }
        spinner_loading.classList.add("hidden");
    }
}

function otpDisableResponse(data) {
    let submit_element = document.getElementById("otp-submit");
    let cancel_element = document.getElementById("otp-cancel");
    let password_element = document.getElementById("otp-password");
    let spinner_loading = document.getElementById("loading-otp");

    submit_element.disabled = false;
    cancel_element.disabled = false;
    password_element.disabled = false;
    disableAside = false;
    if (spinner_loading.classList.contains("hidden")) spinner_loading.classList.remove("hidden");

    if (data !== undefined && data.code !== undefined && data.status !== undefined) {
        if (data.code === 200) {
            //Success: nothing has been changed yet, a code has been emailed
            notefoxAccountLoginSignupManage("otp-disable-verify", {password: password_element.value});
        } else if (data.code === 431) {
            //Already disabled
            otp_enabled = false;
            showMessageNotefoxAccount(getAccountErrorString(data.code), true);
            submit_element.disabled = true;
            password_element.disabled = true;
        } else {
            //Error (410 invalid credentials, 503 incomplete schema, …)
            showMessageNotefoxAccount(getAccountErrorString(data.code), true);
            spinner_loading.classList.add("hidden");
        }
        spinner_loading.classList.add("hidden");
    }
}

function otpDisableVerifyResponse(data) {
    let verify_submit_element = document.getElementById("otp-verify-submit");
    let cancel_element = document.getElementById("otp-cancel");
    let code_element = document.getElementById("otp-code");
    let spinner_loading = document.getElementById("loading-otp");

    verify_submit_element.disabled = false;
    cancel_element.disabled = false;
    code_element.disabled = false;
    disableAside = false;
    if (spinner_loading.classList.contains("hidden")) spinner_loading.classList.remove("hidden");

    if (data !== undefined && data.code !== undefined && data.status !== undefined) {
        if (data.code === 200) {
            //Success: the two-factor authentication is disabled
            otp_enabled = false;
            showMessageNotefoxAccount(getString("notefox-account-message-otp-disabled"));

            verify_submit_element.disabled = true;
            code_element.disabled = true;
            code_element.value = "";
        } else if (data.code === 412 || data.code === 413 || data.code === 415 || data.code === 420) {
            //Code expired, invalid, never requested or too many wrong attempts
            showMessageNotefoxAccount(getAccountErrorString(data.code), true);
            code_element.classList.add("textbox-error");
        } else if (data.code === 431) {
            //Already disabled
            otp_enabled = false;
            showMessageNotefoxAccount(getAccountErrorString(data.code), true);
            verify_submit_element.disabled = true;
            code_element.disabled = true;
        } else {
            //Error (410 invalid credentials, 503 incomplete schema, …)
            showMessageNotefoxAccount(getAccountErrorString(data.code), true);
            spinner_loading.classList.add("hidden");
        }
        spinner_loading.classList.add("hidden");
    }
}

function deleteResponse(data) {
    let submit_element = document.getElementById("delete-submit");
    let cancel_element = document.getElementById("delete-cancel");
    let email_element = document.getElementById("delete-email");
    let password_element = document.getElementById("delete-password");
    let spinner_loading = document.getElementById("loading-delete");

    submit_element.disabled = false;
    cancel_element.disabled = false;
    email_element.disabled = false;
    password_element.disabled = false;
    disableAside = false;
    if (spinner_loading.classList.contains("hidden")) spinner_loading.classList.remove("hidden");

    if (data !== undefined && data.code !== undefined && data.status !== undefined) {
        if (data.code === 200) {
            //Success
            notefoxAccountLoginSignupManage("delete-verify", {
                email: email_element.value, password: password_element.value,
            });
        } else if (data.code === 400 || data.code === 401) {
            //Error
            showMessageNotefoxAccount(getAccountErrorString(data.code), true);
        } else if (data.code === 452) {
            //a deleting code has already been requested and is still valid
            showMessageNotefoxAccount(getAccountErrorString(data.code), true);
            notefoxAccountLoginSignupManage("delete-verify", {
                email: email_element.value, password: password_element.value,
            });
        } else {
            //Unknown
            showMessageNotefoxAccount(getAccountErrorString(data.code), true);
            spinner_loading.classList.add("hidden");
        }
        spinner_loading.classList.add("hidden");
    }
}

function deleteVerifyResponse(data) {
    let submit_element = document.getElementById("verify-delete-submit");
    let new_code_element = document.getElementById("verify-delete-new-code");
    let cancel_element = document.getElementById("delete-cancel");
    let code_element = document.getElementById("verify-delete-code");
    let spinner_loading = document.getElementById("loading-delete");

    submit_element.disabled = false;
    new_code_element.disabled = false;
    cancel_element.disabled = false;
    code_element.disabled = false;
    disableAside = false;
    if (spinner_loading.classList.contains("hidden")) spinner_loading.classList.remove("hidden");

    if (data !== undefined && data.code !== undefined && data.status !== undefined) {
        if (data.code === 200) {
            //Success

            browser.storage.sync.remove("notefox-account").then((result) => {
                removeAccountLocalData()
                    .then((result) => {
                        setNotefoxAccountLoginSignupManageButton();
                    });
            });

            setNotefoxAccountLoginSignupManageButton();

            showMessageNotefoxAccount(all_strings["notefox-account-button-settings-account-deleted"]);

            //disable all textboxes and buttons
            submit_element.disabled = true;
            new_code_element.disabled = true;
            code_element.disabled = true;
        } else if (data.code === 400 || data.code === 401) {
            //Error
            showMessageNotefoxAccount(getAccountErrorString(data.code), true);
        } else {
            //Unknown
            showMessageNotefoxAccount(getAccountErrorString(data.code), true);
            spinner_loading.classList.add("hidden");
        }
        spinner_loading.classList.add("hidden");
    }
}

function deleteVerifyNewCodeResponse(data) {
    let submit_element = document.getElementById("verify-delete-submit");
    let new_code_element = document.getElementById("verify-delete-new-code");
    let cancel_element = document.getElementById("delete-cancel");
    let code_element = document.getElementById("verify-delete-code");
    let spinner_loading = document.getElementById("loading-delete");

    submit_element.disabled = false;
    new_code_element.disabled = false;
    cancel_element.disabled = false;
    code_element.disabled = false;
    disableAside = false;
    if (spinner_loading.classList.contains("hidden")) spinner_loading.classList.remove("hidden");

    if (data !== undefined && data.code !== undefined && data.status !== undefined) {
        if (data.code === 200) {
            //Success
            showMessageNotefoxAccount(all_strings["notefox-account-message-verification-code-sent"]);
        } else if (data.code === 400 || data.code === 401) {
            //Error
            showMessageNotefoxAccount(getAccountErrorString(data.code), true);
        } else if (data.code === 412) {
            //Invalid login-id or already verified
            showMessageNotefoxAccount(getAccountErrorString(data.code), true);
        } else {
            //Unknown
            showMessageNotefoxAccount(getAccountErrorString(data.code), true);
            spinner_loading.classList.add("hidden");
        }
        spinner_loading.classList.add("hidden");
    }
}

function showBackgroundOpacity() {
    document.getElementById("background-opacity").style.display = "block";
    //if on mobile, scroll to the top of the document
    // if (window.innerWidth <= 1000) {
    //     document.body.scrollTop = 0; // For Safari
    //     document.documentElement.scrollTop = 0; // For Chrome, Firefox, IE and Opera
    // }
}

function hideBackgroundOpacity() {
    document.getElementById("background-opacity").style.display = "none";
}

/**
 * Check if the password is good (at least 8 characters, 1 uppercase, 1 lowercase, 1 number, 1 special character)
 * @param password the password to check
 */
function isStrongPassword(password) {
    let password_regex = /^(?=.*[a-z])(?=.*[A-Z])(?=.*\d)(?=.*[!@#$%^&*()_+\-=\[\]{};':"\\|,.<>\/?]).{8,}$/;
    return password_regex.test(password);
}

/**
 * Compare two versions (they have to be in this form: W.Z.Y.Z, it's ok also sub-parts of it: W, W.Z, W.Z.Y)
 * @param version1 the first version
 * @param version2 the second version
 * @returns {string} ">" the first version is major than the second one, "=" equals, "<" minor, "!" wrong version form
 */
function checkTwoVersions(version1, version2) {
    let valueToReturn = "";

    let v1 = version1.toString().split(".");
    let v2 = version2.toString().split(".");

    if (v1.length > 0 && v2.length > 0 && v1[0].length > 0 && v2[0].length > 0) {
        if (parseInt(v1[0]) > parseInt(v2[0])) {
            valueToReturn = ">";
        } else if (parseInt(v1[0]) < parseInt(v2[0])) {
            valueToReturn = "<";
        } else {
            let index = 1;
            while (index < 4 && valueToReturn === "") {
                if (v1.length > 0 && v2.length > 0) {
                    if (v1.length === index && v2.length === index) {
                        valueToReturn = "=";
                    } else if (v1.length > index && v2.length === index) {
                        if (v1[index] !== "0") valueToReturn = ">"; else valueToReturn = "=";
                    } else if (v1.length === index && v2.length > index) {
                        if (v2[index] !== "0") valueToReturn = "<"; else valueToReturn = "=";
                    } else {
                        if (parseInt(v1[index]) > parseInt(v2[index])) valueToReturn = ">"; else if (parseInt(v1[index]) < parseInt(v2[index])) valueToReturn = "<"; else {
                            if (!(v1.length > index + 1 || v2.length > index + 1)) valueToReturn = "=";
                        }
                    }
                } else {
                    valueToReturn = "!";
                }
                index++;
            }
        }
    } else {
        valueToReturn = "!";
    }

    return valueToReturn;
}

function setTheme(background, backgroundSection, primary, secondary, on_primary, on_secondary, textbox_background, textbox_color) {
    if (background !== undefined && backgroundSection !== undefined && primary !== undefined && secondary !== undefined && on_primary !== undefined && on_secondary !== undefined) {
        document.body.style.backgroundColor = background;
        document.body.color = primary;
        //document.getElementById("settings-dedication-section").style.backgroundColor = backgroundSection;
        //document.getElementById("all-notes-dedication-section").style.color = theme.colors.icons;
        document.getElementById("settings-dedication-section").style.color = primary;
        var save_svg = window.btoa(getIconSvgEncoded("save", on_primary));
        var translate_svg = window.btoa(getIconSvgEncoded("translate", on_primary));
        var github_svg = window.btoa(getIconSvgEncoded("github", on_primary));
        var email_svg = window.btoa(getIconSvgEncoded("email", on_primary));
        var firefox_svg = window.btoa(getIconSvgEncoded("firefox", on_primary));
        var telegram_svg = window.btoa(getIconSvgEncoded("telegram", on_primary));
        var all_notes_aside_svg = window.btoa(getIconSvgEncoded("all-notes", primary));
        var settings_aside_svg = window.btoa(getIconSvgEncoded("settings", on_primary));
        var help_aside_svg = window.btoa(getIconSvgEncoded("help", primary));
        var review_aside_svg = window.btoa(getIconSvgEncoded("review", primary));
        var website_aside_svg = window.btoa(getIconSvgEncoded("website", primary));
        var donate_aside_svg = window.btoa(getIconSvgEncoded("donate", primary));
        var translate_aside_svg = window.btoa(getIconSvgEncoded("translate", primary));
        let external_link_aside_svg = window.btoa(getIconSvgEncoded("external-link", primary));
        let arrow_select_svg = window.btoa(getIconSvgEncoded("arrow-select", on_primary));
        var import_svg = window.btoa(getIconSvgEncoded("import", on_primary));
        var export_svg = window.btoa(getIconSvgEncoded("export", on_primary));
        var download_svg = window.btoa(getIconSvgEncoded("download", on_primary));
        var delete_svg = window.btoa(getIconSvgEncoded("delete", on_primary));
        var delete2_svg = window.btoa(getIconSvgEncoded("delete2", on_primary));
        var copy_svg = window.btoa(getIconSvgEncoded("copy", on_primary));
        let show_content_svg = window.btoa(getIconSvgEncoded("show-content", on_primary));

        var login_svg = window.btoa(getIconSvgEncoded("login", on_primary));
        var logout_svg = window.btoa(getIconSvgEncoded("logout", on_primary));
        var signup_svg = window.btoa(getIconSvgEncoded("signup", on_primary));
        var account_svg = window.btoa(getIconSvgEncoded("account", on_primary));
        var sync_svg = window.btoa(getIconSvgEncoded("sync", on_primary));
        var sync_error_svg = window.btoa(getIconSvgEncoded("sync-error", on_primary));
        var syncing_svg = window.btoa(getIconSvgEncoded("syncing", on_primary));
        var synced_svg = window.btoa(getIconSvgEncoded("syncing", on_primary));
        var manage_svg = window.btoa(getIconSvgEncoded("account", on_primary));
        var edit_svg = window.btoa(getIconSvgEncoded("edit", on_primary));
        var warning_svg = window.btoa(getIconSvgEncoded("warning", on_primary));

        var account_label_svg = window.btoa(getIconSvgEncoded("account", textbox_color));
        var email_label_svg = window.btoa(getIconSvgEncoded("email", textbox_color));
        var password_label_svg = window.btoa(getIconSvgEncoded("password", textbox_color));
        var code_label_svg = window.btoa(getIconSvgEncoded("code", textbox_color));

        let primaryTransparent = primary;
        if (primaryTransparent.includes("rgb(")) {
            let rgb_temp = primaryTransparent.replace("rgb(", "");
            let rgb_temp_arr = rgb_temp.split(",");
            if (rgb_temp_arr.length >= 3) {
                let red = rgb_temp_arr[0].replace(" ", "");
                let green = rgb_temp_arr[1].replace(" ", "");
                let blue = rgb_temp_arr[2].replace(")", "").replace(" ", "");
                primaryTransparent = `rgba(${red}, ${green}, ${blue}, 0.8)`;
            }
        } else if (primaryTransparent.includes("#")) {
            primaryTransparent += "88";
        }
        let tertiary = backgroundSection;
        let tertiaryTransparent = primary;
        let tertiaryTransparent2 = primary;
        let tertiaryTransparent3 = primary;
        if (tertiaryTransparent.includes("rgb(")) {
            let rgb_temp = tertiaryTransparent.replace("rgb(", "");
            let rgb_temp_arr = rgb_temp.split(",");
            if (rgb_temp_arr.length >= 3) {
                let red = rgb_temp_arr[0].replace(" ", "");
                let green = rgb_temp_arr[1].replace(" ", "");
                let blue = rgb_temp_arr[2].replace(")", "").replace(" ", "");
                tertiaryTransparent = `rgba(${red}, ${green}, ${blue}, 0.2)`;
                tertiaryTransparent2 = `rgba(${red}, ${green}, ${blue}, 0.8)`;
            }
        } else if (tertiaryTransparent.includes("#")) {
            tertiaryTransparent += "22";
            tertiaryTransparent2 += "88";
            tertiaryTransparent3 += "BB";
        }
        //console.log(tertiaryTransparent);

        document.body.classList.toggle("dark-background", getWCAGTextColor(background) === "#ffffff");
        document.head.innerHTML += `
            <style>
                :root {
                    --primary-color: ${primary};
                    --primary-color-transparent: ${primaryTransparent};
                    --secondary-color: ${secondary};
                    --on-primary-color: ${on_primary};
                    --on-secondary-color: ${on_secondary};
                    --textbox-color: ${textbox_background};
                    --on-textbox-color: ${textbox_color};
                    --tertiary: ${tertiary};
                    --tertiary-transparent: ${tertiaryTransparent};
                    --tertiary-transparent-2: ${tertiaryTransparent2};
                    --tertiary-transparent-3: ${tertiaryTransparent3};
                    --background-color: ${background};
                    --background-section-color: ${backgroundSection};
                }
                .save-button {
                    background-image: url('data:image/svg+xml;base64,${save_svg}');
                }
                .translate-button {
                    background-image: url('data:image/svg+xml;base64,${translate_svg}');
                }
                .github-button {
                    background-image: url('data:image/svg+xml;base64,${github_svg}');
                }
                .email-button {
                    background-image: url('data:image/svg+xml;base64,${email_svg}');
                }
                .firefox-button {
                    background-image: url('data:image/svg+xml;base64,${firefox_svg}');
                }
                .telegram-button {
                    background-image: url('data:image/svg+xml;base64,${telegram_svg}');
                }
                .import-button {
                    background-image: url('data:image/svg+xml;base64,${import_svg}');
                }
                .export-button {
                    background-image: url('data:image/svg+xml;base64,${export_svg}');
                }
                .download-button {
                    background-image: url('data:image/svg+xml;base64,${download_svg}');
                }
                .clear-button {
                    background-image: url('data:image/svg+xml;base64,${delete_svg}');
                }
                .clear2-button {
                    background-image: url('data:image/svg+xml;base64,${delete2_svg}');
                }
                .show-content-button {
                    background-image: url('data:image/svg+xml;base64,${show_content_svg}');
                }
                #settings-aside {
                    background-image: url('data:image/svg+xml;base64,${settings_aside_svg}');
                }
                #all-notes-aside {
                    background-image: url('data:image/svg+xml;base64,${all_notes_aside_svg}');
                }
                #help-aside {
                    background-image: url('data:image/svg+xml;base64,${help_aside_svg}'), url('data:image/svg+xml;base64,${external_link_aside_svg}');
                }
                #review-aside {
                    background-image: url('data:image/svg+xml;base64,${review_aside_svg}'), url('data:image/svg+xml;base64,${external_link_aside_svg}');
                }
                #website-aside {
                    background-image: url('data:image/svg+xml;base64,${website_aside_svg}'), url('data:image/svg+xml;base64,${external_link_aside_svg}');
                }
                #donate-aside {
                    background-image: url('data:image/svg+xml;base64,${donate_aside_svg}'), url('data:image/svg+xml;base64,${external_link_aside_svg}');
                }
                #translate-aside {
                    background-image: url('data:image/svg+xml;base64,${translate_aside_svg}'), url('data:image/svg+xml;base64,${external_link_aside_svg}');
                }
                .cst-arrow {
                    background-image: url('data:image/svg+xml;base64,${arrow_select_svg}') !important;
                }
                .section-title-settings {
                    background-color: ${background};
                }
                .login-button {
                    background-image: url('data:image/svg+xml;base64,${login_svg}');
                }
                .logout-button {
                    background-image: url('data:image/svg+xml;base64,${logout_svg}');
                }
                .signup-button {
                    background-image: url('data:image/svg+xml;base64,${signup_svg}');
                }
                .account-button {
                    background-image: url('data:image/svg+xml;base64,${account_svg}');
                }
                .sync-button {
                    background-image: url('data:image/svg+xml;base64,${sync_svg}');
                }
                .sync-error-button {
                    background-image: url('data:image/svg+xml;base64,${sync_error_svg}');
                }
                .syncing-button {
                    background-image: url('data:image/svg+xml;base64,${syncing_svg}');
                }
                .synced-button {
                    background-image: url('data:image/svg+xml;base64,${synced_svg}');
                }
                .manage-account-button {
                    background-image: url('data:image/svg+xml;base64,${manage_svg}');
                }
                .password-label {
                    background-image: url('data:image/svg+xml;base64,${password_label_svg}');
                }
                .email-label {
                    background-image: url('data:image/svg+xml;base64,${email_label_svg}');
                }
                .account-label {
                    background-image: url('data:image/svg+xml;base64,${account_label_svg}');
                }
                .copy-button {
                    background-image: url('data:image/svg+xml;base64,${copy_svg}');
                }
                .code-label {
                    background-image: url('data:image/svg+xml;base64,${code_label_svg}');
                }
                .edit-button {
                    background-image: url('data:image/svg+xml;base64,${edit_svg}');
                }
                .warning-button {
                    background-image: url('data:image/svg+xml;base64,${warning_svg}');
                }
            </style>`;
    }
}

loaded();
