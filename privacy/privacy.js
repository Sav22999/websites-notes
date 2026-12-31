/**
 * The first page: what to share with the developer. Everything is off until somebody chooses it.
 */

const linkFirstLaunch = "https://notefox.eu/help/first-run";

let settings_json = {};
let sync_local = browser.storage.local;

setPageLanguage(getString("welcome-title"));
checkTheme();
renderWelcome();

async function renderWelcome() {
    const [saved, privacy, granted] = await Promise.all([browser.storage.local.get("settings"), browser.storage.sync.get("privacy"), hasServerPermission()]);
    settings_json = saved["settings"] || {};
    const isOn = (name) => granted && (settings_json[name] === true || settings_json[name] === "yes");
    const accepted = privacy["privacy"] !== undefined;
    //Safari doesn't let an extension remove itself: only the links stay
    const canUninstall = browser.management !== undefined;
    const foot = getString("welcome-links");
    const uninstall = uiEl("button", {type: "button", class: "welcome-link", text: getString("uninstall-link"), onclick: uninstallNotefox});
    document.getElementById("welcome").replaceChildren(
        uiEl("img", {class: "welcome-logo", src: "../img/logo-orange.svg", alt: "Notefox"}),
        uiEl("h1", {text: getString("welcome-title")}),
        uiEl("p", {text: getString("welcome-text")}),
        createChoice("send-telemetry", isOn("send-telemetry")),
        createChoice("sending-error-logs-automatically", isOn("sending-error-logs-automatically")),
        uiEl("p", {class: "welcome-messages", text: getString("welcome-messages-text")}),
        uiButton(getString(accepted ? "close-button" : "welcome-start-button"), {kind: "", class: "welcome-start", onclick: startNotefox}),
        uiEl("p", {class: "welcome-foot"}, uiRichText((canUninstall ? foot : foot.substring(0, foot.lastIndexOf("</a>") + 4) + ".").replace("{{terms}}", links.terms).replace("{{privacy}}", links.privacy)), " ", canUninstall ? uninstall : null));
}

function createChoice(name, checked) {
    const key = name === "send-telemetry" ? "welcome-telemetry" : "welcome-errors";
    return uiEl("div", {class: "welcome-choice"},
        uiEl("div", {},
            uiEl("strong", {}, getString(key + "-title"), uiEl("small", {text: getString("optional-label")})),
            uiEl("span", {text: getString(key + "-text")}),
            uiEl("button", {type: "button", class: "welcome-link", text: getString("what-is-sent-link"), onclick: () => uiAlert({title: getString(key + "-title"), body: [getString(key + "-list"), getString("what-is-sent-text")]})})),
        uiToggle(getString(key + "-title"), checked, (value, toggle) => {
            if (!value) {
                saveChoice(name, false);
                return;
            }
            //directly inside the click: Firefox refuses the request of the permission otherwise
            requestServerPermission().then((granted) => {
                if (granted) {
                    saveChoice(name, true);
                    return;
                }
                toggle.setAttribute("aria-checked", "false");
                uiToast({kind: "warning", title: getString("permission-needed-title"), text: getString("permission-server-text")});
            });
        }));
}

async function saveChoice(name, value) {
    const saved = await browser.storage.local.get("settings");
    settings_json = Object.assign({}, saved["settings"], {[name]: value});
    await browser.storage.local.set({"settings": settings_json});
}

async function uninstallNotefox() {
    const answer = await uiConfirm({title: getString("uninstall-title"), body: getString("uninstall-text"), confirm: getString("uninstall-button"), danger: true});
    if (answer === "confirm") browser.management.uninstallSelf();
}

async function startNotefox() {
    const saved = await browser.storage.sync.get(["privacy", "installation"]);
    const now = {date: getDate(), version: browser.runtime.getManifest().version};
    if (saved["privacy"] === undefined) {
        await browser.storage.sync.set({"privacy": now});
        if (saved["installation"] === undefined) {
            await browser.storage.sync.set({"installation": now});
            //in Safari the guide is in the app which has the extension
            if (!IS_SAFARI) await browser.tabs.create({url: linkFirstLaunch});
        }
    }
    const tab = await browser.tabs.getCurrent();
    if (tab) browser.tabs.remove(tab.id);
    else window.close();
}
