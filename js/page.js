/**
 * What the pages of the add-on have in common around the notes: the messages at the top, the
 * request to sign in again, the donation and the menu of "All notes" and of the settings.
 */

function setPageLanguage(title = null) {
    document.documentElement.lang = languageToUse;
    if (languageToUse === "ar") document.documentElement.dir = "rtl";
    if (title !== null) document.title = title;
}

/**
 * Without the acceptance of the privacy policy nothing can be used
 */
function checkPrivacy() {
    browser.storage.sync.get("privacy").then((result) => {
        if (result.privacy !== undefined) return;
        browser.runtime.sendMessage({"open-privacy": true});
        window.close();
    });
}

/* ---------- Messages ---------- */

const pageMessageTimers = {};

/**
 * A message in "#page-messages", which is at the top of the page
 * @param name {string} - a message replaces the one with the same name
 */
function showPageMessage(name, options, duration = 0) {
    hidePageMessage(name);
    const message = uiNotice(options);
    message.dataset.message = name;
    document.getElementById("page-messages").append(message);
    if (duration > 0) pageMessageTimers[name] = setTimeout(() => hidePageMessage(name), duration);
}

function hidePageMessage(name) {
    clearTimeout(pageMessageTimers[name]);
    document.getElementById("page-messages").querySelectorAll(`[data-message="${name}"]`).forEach((message) => message.remove());
}

let loginExpiredShown = false;

/**
 * The answers of the background to "check-user"
 * @param signIn {function} - opens the sign in
 */
function listenAccountProblems(signIn) {
    browser.runtime.onMessage.addListener((message) => {
        if (message["check-user--expired"] && !loginExpiredShown) {
            loginExpiredShown = true;
            uiConfirm({
                title: getString("sign-in-again-title"), body: getString("sign-in-again-text"),
                confirm: getString("sign-in-button"), cancel: getString("later-button")
            }).then((answer) => {
                if (answer === "confirm") signIn();
            });
        }
        if (message["check-user--exception"]) {
            //who has closed it doesn't see it again until the server has answered, see js/api/api-client.js
            browser.storage.local.get("notefox-server-error-shown").then((result) => {
                if (result["notefox-server-error-shown"] === true) return;
                showPageMessage("server", {
                    kind: "warning", title: getString("server-unreachable-title"), text: getString("server-unreachable-text"),
                    action: {label: getString("retry-button"), onclick: () => {
                        hidePageMessage("server");
                        checkUser();
                    }},
                    onclose: () => {
                        hidePageMessage("server");
                        browser.storage.local.set({"notefox-server-error-shown": true});
                    }
                });
            });
        }
    });
}

function checkUser() {
    browser.runtime.sendMessage({"check-user": true}).catch(() => {
    });
}

function checkDonationAlert(times) {
    //the App Store doesn't allow links to donations
    if (times < 1000 || IS_SAFARI) return;
    browser.storage.local.get(["donation-popup-choice", "donation-popup-remind-date"]).then((result) => {
        const choice = result["donation-popup-choice"];
        if (choice !== undefined && !(choice === "remind" && Date.now() > result["donation-popup-remind-date"])) return;
        const number = new Intl.NumberFormat(languageToUse).format(times);
        const donate = uiButton(getString("donate-button"), {kind: "", icon: "donate", class: "nf-button--wide", onclick: () => {
            browser.storage.local.set({"donation-popup-choice": "never"});
            browser.tabs.create({url: links["donate"]});
            dialog.close();
        }});
        const dialog = uiDialog({
            title: getString("donation-title"), width: 440, body: [getString("donation-text").replace("{{times}}", number), donate], focus: donate,
            first: {label: getString("dont-show-again-button"), kind: "plain", onclick: (opened) => {
                browser.storage.local.set({"donation-popup-choice": "never"});
                opened.close();
            }},
            actions: [{label: getString("in-a-month-button"), onclick: (opened) => {
                browser.storage.local.set({"donation-popup-choice": "remind", "donation-popup-remind-date": Date.now() + (30 * 24 * 60 * 60 * 1000)});
                opened.close();
            }}]
        });
    });
}

/* ---------- Menu ---------- */

/**
 * The menu of "All notes" and of the settings: on the left, or at the bottom of a small screen
 * @param current {string} - "all", "sites", "folders" or "settings"
 * @param counts {Object} - how many notes, sites and folders
 * @param onselect {function(string, Event)|null} - to change the section without opening the page again
 */
function renderPageMenu(current, counts = {}, onselect = null) {
    const sections = [
        ["all", "all-notes", getString("all-notes-title"), "../all-notes/index.html"],
        ["sites", "site", getString("sites-title"), "../all-notes/index.html#sites"],
        ["folders", "folder", getString("folders-title"), "../all-notes/index.html#folders"],
        ["settings", "settings", getString("settings-button"), "../settings/index.html"]
    ];
    const link = ([name, icon, label, url], small) => uiEl("a", {
        href: url, "aria-current": name === current ? "page" : null, "data-section": name, onclick: (event) => {
            if (onselect !== null && name !== "settings" && !event.ctrlKey && !event.metaKey && !event.shiftKey) {
                event.preventDefault();
                onselect(name);
            }
        }
    }, uiIcon(icon, small ? 22 : 19), uiEl("span", {text: label}), !small && counts[name] ? uiEl("small", {text: String(counts[name])}) : null);
    const external = [
        ["help", "help-aside", links_aside_bar["help"]], ["donate", "donate-aside", links["donate"]],
        ["translate", "translate-aside", links["translate"]], ["globe", "website-aside", links_aside_bar["website"]]
    ].filter(([icon]) => icon !== "donate" || !IS_SAFARI);
    document.getElementById("page-menu").replaceChildren(
        uiEl("nav", {class: "nf-sidebar", "aria-label": getString("sections-label")},
            sections.map((section) => link(section, false)),
            uiEl("span", {class: "ui-grow"}),
            external.map(([icon, key, url]) => uiEl("a", {class: "page-menu-external", href: url, target: "_blank", rel: "noopener"}, uiIcon(icon, 16), uiEl("span", {text: getString(key)}), uiIcon("external", 12))),
            uiEl("small", {class: "page-menu-version", text: "Notefox " + browser.runtime.getManifest().version})),
        uiEl("nav", {class: "nf-tabs", "aria-label": getString("sections-label")}, sections.map((section) => link(section, true))));
}
