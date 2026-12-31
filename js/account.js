/**
 * The Notefox account in the settings: sign in, sign up, synchronisation, devices, password,
 * history. The server is reached through the background (js/api-service.js).
 */

let currentAccount = null;
let syncState = {};
//what the server says about the account: undefined until it answers, null when it isn't available
let accountDetails = {};
let serverStatus = undefined;
let syncRequested = 0;

const SYNC_STATE = ["sync-status", "sync-last-error", "sync-last-attempt", "sync-last-success", "sync-last-update", "last-update", ATTACHMENTS_INDEX_KEY, ATTACHMENTS_QUOTA_FULL_KEY];
const accountListeners = new Set();

//everything the account leaves on this device
const ACCOUNT_LOCAL_DATA_KEYS = [
    "last-sync", "last-update", "opened-by-shortcut", "settings", "sticky-notes", "websites", "websites-archive", "labels-registry", DELETED_NOTES_KEY,
    "sticky-notes-coords", "sticky-notes-sizes", "sticky-notes-opacity"
];
const SYNC_LOCAL_KEYS = ["sync-revision", "sync-base", "sync-status", "sync-last-error", "sync-last-attempt", "sync-last-success", "sync-last-update"];

/**
 * @returns {Promise<Object|null>} - the session, null without an account
 */
async function readAccount() {
    const account = (await browser.storage.sync.get("notefox-account"))["notefox-account"];
    if (!account || account["login-id"] === undefined || account["token"] === undefined) return null;
    if (account["expiry"] && noteDateToTime(account["expiry"]) > 0 && noteDateToTime(account["expiry"]) < Date.now()) return null;
    return account;
}

/**
 * @returns {Promise<{ok: boolean, code: number, data: (Object|null)}>}
 */
async function callApi(type, data = {}) {
    try {
        const result = await browser.runtime.sendMessage({api: true, type: type, data: data});
        if (result && result.code !== undefined) return {ok: result.code === 200, code: result.code, data: result.data === undefined ? null : result.data};
    } catch (e) {
        console.error("[account.js::callApi] " + type, e);
        onError("account.js::callApi", type + ": " + e.message);
    }
    return {ok: false, code: 499, data: null};
}

function getSession(extra = {}) {
    return Object.assign({"login-id": currentAccount["login-id"], "token": currentAccount["token"]}, extra);
}

/* ---------- State ---------- */

async function refreshAccount() {
    const [account, state] = await Promise.all([readAccount(), browser.storage.local.get(SYNC_STATE)]);
    if (account === null || currentAccount === null || account["login-id"] !== currentAccount["login-id"]) accountDetails = {};
    currentAccount = account;
    syncState = state;
}

const accountReady = refreshAccount();

function listenAccount() {
    browser.storage.onChanged.addListener(async (changes, area) => {
        const names = Object.keys(changes);
        const session = area === "sync" && names.includes("notefox-account");
        if (!session && !(area === "local" && names.some((name) => SYNC_STATE.includes(name)))) return;
        if (area === "local" && changes["sync-status"] !== undefined) syncRequested = 0;
        await refreshAccount();
        accountListeners.forEach((listener) => listener());
        if (session && currentSection === "account" && searchText === "") renderSection();
        else renderSyncState();
    });
    accountReady.then(() => {
        if (currentSection === "account") renderSection();
    });
}

/**
 * Changes of this device the server doesn't have yet
 * @returns {boolean}
 */
function hasUnsentChanges() {
    if (["failed", "conflict", "needs-login", "syncing"].includes(syncState["sync-status"])) return true;
    const index = syncState[ATTACHMENTS_INDEX_KEY] || {};
    if (Object.keys(index).some((id) => index[id]["uploaded"] === false && index[id]["orphan-since"] === undefined)) return true;
    return syncState["sync-last-update"] === undefined || (syncState["sync-last-update"] || "") !== (syncState["last-update"] || "");
}

function syncNow() {
    syncRequested = Date.now();
    browser.runtime.sendMessage({"sync-now": true}).catch(() => {
    });
    renderSyncState();
    accountListeners.forEach((listener) => listener());
    //another synchronisation was already running, or there was nothing to say
    setTimeout(() => {
        if (syncRequested === 0 || Date.now() - syncRequested < 5900) return;
        syncRequested = 0;
        renderSyncState();
        accountListeners.forEach((listener) => listener());
    }, 6000);
}

function isSyncing() {
    return syncRequested > 0 || syncState["sync-status"] === "syncing";
}

function getSyncTime(name) {
    return syncState[name] ? datetimeToDisplay(syncState[name], "auto") : "";
}

/**
 * What really happened, and not that the button has been pressed
 */
function createSyncNotice() {
    const status = syncState["sync-status"];
    const button = (label) => ({label: getString(label), onclick: syncNow});
    if (isSyncing()) return uiNotice({kind: "info", icon: "sync", title: getString("sync-running-title")});
    if (syncState[ATTACHMENTS_QUOTA_FULL_KEY] === true) {
        return uiNotice({kind: "warning", title: getString("screenshots-full-title"), text: getString("screenshots-full-text"), action: button("sync-now-button")});
    }
    if (status === "failed" || status === "conflict" || status === "needs-login") {
        const code = syncState["sync-last-error"];
        return uiNotice({
            kind: "danger", title: getString("sync-failed-title").replace("{{date}}", getSyncTime("sync-last-attempt")).replace(/, $/, ""),
            text: code === null || code === undefined || code === 499 ? getString("sync-failed-text") : getAccountErrorString(code), action: button("retry-button")
        });
    }
    if (status !== "synced") return uiNotice({kind: "info", icon: "sync", title: getString("sync-never-title"), text: getString("sync-never-text"), action: button("sync-now-button")});
    if (syncState["sync-last-update"] !== undefined && hasUnsentChanges()) {
        return uiNotice({kind: "info", icon: "sync", title: getString("sync-pending-title"), text: getString("sync-pending-text"), action: button("sync-now-button")});
    }
    const time = getSyncTime("sync-last-success");
    return uiNotice({
        kind: "success", title: time === "" ? getString("notefox-account-button-settings-synced") : getString("synced-title").replace("{{date}}", time),
        text: syncState.details || "", action: button("sync-now-button")
    });
}

function renderSyncState() {
    const place = document.getElementById("account-sync");
    if (place === null) return;
    place.replaceChildren(createSyncNotice());
    if (syncState.details !== undefined) return;
    const state = syncState;
    sync_local.get(["websites", "websites-archive"]).then((result) => {
        const stores = [migrateWebsites(result["websites"] || {}), migrateWebsites(result["websites-archive"] || {})];
        const screenshots = collectAttachmentIds(...stores).size;
        const archived = countNotes(stores[1]);
        state.details = getPlural("notes", countNotes(stores[0])) + (archived > 0 ? ", " + getPlural("archived-notes", archived) : "") + (screenshots > 0 ? ", " + getPlural("screenshots", screenshots) : "") + ".";
        if (state === syncState) renderSyncState();
    });
}

/* ---------- The section of the settings ---------- */

function getAccountGroups() {
    const warnings = [];
    if (serverStatus === undefined) {
        serverStatus = null;
        callApi("api-status").then((result) => {
            serverStatus = result.data || {};
            if (currentSection === "account") renderSection();
        });
    } else if (serverStatus !== null) {
        const areas = ["database", "schema", "mailer"].filter((area) => serverStatus[area] === false).map((area) => getString("notefox-account-server-status-area-" + area));
        if (areas.length > 0) warnings.push({node: uiNotice({kind: "warning", title: getString("server-unreachable-title"), text: getString("notefox-account-server-status-warning").replace("{{areas}}", areas.join(", "))})});
    }
    if (currentAccount === null) return warnings.concat(getSignedOutGroups());
    if (!serverPermission) {
        warnings.push({node: uiNotice({
            kind: "warning", title: getString("permission-needed-title"), text: getString("permission-server-text"),
            action: {label: getString("allow-button"), onclick: () => requestServerPermission().then(async (granted) => {
                if (!granted) return;
                await refreshSettings();
                syncNow();
            })}
        })});
    }
    readAccountDetails();
    return warnings.concat(getSignedInGroups());
}

function getSignedOutGroups() {
    return [
        {node: uiEl("section", {class: "account-welcome"}, uiEl("h2", {text: getString("account-welcome-title")}), uiEl("p", {text: getString("account-welcome-text")}),
            uiEl("div", {}, uiButton(getString("sign-in-button"), {kind: "", icon: "login", onclick: () => openLogin()}), uiButton(getString("create-account-button"), {onclick: () => openSignup()})))},
        {node: uiNotice({kind: "info", text: getString("account-encrypted-text")})}
    ];
}

function getSignedInGroups() {
    const value = (title, text) => createRow({title: title, control: uiEl("em", {text: text || "–"})});
    const groups = [{title: null, rows: [
        value("username-label", currentAccount["username"]),
        value("email-label", currentAccount["email"]),
        createSavAccountRow()
    ]}];
    groups.push({node: uiEl("div", {id: "account-sync"}, createSyncNotice())});
    requestAnimationFrame(renderSyncState);
    groups.push({title: null, rows: [
        createButtonRow({title: "password-label", text: "password-row-text", button: "change-dots-button", onclick: openChangePassword}),
        createTwoStepsRow()
    ]});
    const sessions = accountDetails.sessions;
    const devices = createButtonRow({title: "devices-title", text: "devices-row-text", button: "see-button", onclick: openDevices});
    if (Array.isArray(sessions)) devices.querySelector("small").textContent = getPlural("devices", sessions.length);
    groups.push({title: null, rows: [
        devices,
        createButtonRow({title: "history-title", text: "history-row-text", button: "open-button", onclick: openHistory})
    ]});
    groups.push({title: null, rows: [
        createButtonRow({title: "sign-out-row-title", text: "sign-out-row-text", button: "sign-out-dots-button", onclick: openSignOut}),
        createButtonRow({title: "delete-account-title", text: "delete-account-row-text", button: "delete-dots-button", kind: "danger-soft", onclick: openDeleteAccount})
    ]});
    return groups;
}

/**
 * What only the server knows: the rows appear when it answers
 */
function readAccountDetails() {
    if (accountDetails.requested || !serverPermission) return;
    accountDetails.requested = true;
    const details = accountDetails;
    const keep = (name, type, read) => callApi(type, getSession()).then((result) => details[name] = result.ok && result.data !== null ? read(result.data) : null);
    Promise.all([
        keep("twoSteps", "otp-status", (data) => data["otp-enabled"] === true),
        keep("history", "get-services", (data) => data["history-enabled"] === true),
        keep("sessions", "get-sessions", (data) => Array.isArray(data["sessions"]) ? data["sessions"] : null),
        keep("savaccount", "savaccount-status", (data) => data["enabled"] === true ? {linked: data["linked"] === true, date: data["linked-date"]} : null)
    ]).then(() => {
        if (details === accountDetails && currentSection === "account" && searchText === "" && currentAccount !== null) renderSection();
    });
}

function forgetAccountDetails() {
    accountDetails = {};
    if (currentSection === "account") renderSection();
}

function createTwoStepsRow() {
    if (typeof accountDetails.twoSteps !== "boolean") return null;
    return createToggleRow({name: "otp", title: "two-steps-title", text: "two-steps-text", value: accountDetails.twoSteps, onchange: (checked, toggle) => {
        //it changes only when the server has changed it
        toggle.setAttribute("aria-checked", checked ? "false" : "true");
        openTwoSteps(checked);
    }});
}

function createSavAccountRow() {
    const savaccount = accountDetails.savaccount;
    if (!savaccount) return null;
    if (savaccount.linked) {
        const row = createButtonRow({title: "savaccount-title", text: "savaccount-linked-text", button: "unlink-button", onclick: unlinkSavAccount});
        if (savaccount.date) row.querySelector("small").textContent = getString("savaccount-linked-date-text").replace("{{date}}", datetimeToDisplay(savaccount.date, "auto", false));
        return row;
    }
    return createButtonRow({title: "savaccount-title", text: "savaccount-link-row-text", button: "link-button", onclick: () => linkSavAccount()});
}

/* ---------- Steps ---------- */

/**
 * A dialog with fields to send to the server: Enter sends them, the errors stay in the dialog
 * @param options.run {async function(step)} - returns true when the dialog has to be closed
 */
function openAccountStep({title, body, submit, kind = "", icon = null, first = null, back = null, cancel = false, run, onclose = null, width = 440}) {
    const message = uiEl("div", {class: "account-message", hidden: true});
    const step = {
        setMessage: (options) => {
            message.replaceChildren(...(options === null ? [] : [uiNotice(options)]));
            message.hidden = options === null;
        },
        setBusy: (busy) => {
            step.busy = busy;
            step.dialog.buttons.forEach((button) => button.disabled = busy);
            step.dialog.element.setAttribute("aria-busy", busy ? "true" : "false");
        },
        close: () => step.dialog.close(null),
        busy: false
    };
    const go = async () => {
        if (step.busy) return;
        step.setBusy(true);
        const done = await run(step).catch((e) => {
            console.error("[account.js::openAccountStep]", e);
            onError("account.js::openAccountStep", e.message);
            step.setMessage(getAccountError(500));
            return false;
        });
        if (done === true) step.close();
        else step.setBusy(false);
    };
    const actions = [];
    if (cancel) actions.push({label: getString("cancel-button")});
    actions.push({label: submit, kind: kind, icon: icon, onclick: go});
    step.dialog = uiDialog({title: title, width: width, body: [message, ...body], first: first, actions: actions, onclose: onclose, back: back === null ? null : () => {
        step.close();
        back();
    }});
    step.dialog.body.addEventListener("keydown", (event) => {
        if (event.key !== "Enter" || event.isComposing || !event.target.matches("input:not([type='checkbox']):not([type='radio'])")) return;
        event.preventDefault();
        const inputs = Array.from(step.dialog.body.querySelectorAll("input:not([type='checkbox']):not([type='radio'])"));
        const empty = inputs.slice(inputs.indexOf(event.target) + 1).find((input) => input.value === "");
        if (event.target.value !== "" && empty !== undefined) empty.focus();
        else go();
    });
    return step;
}

/**
 * @returns {Object} - for uiNotice()
 */
function getAccountError(code) {
    const error = (kind, title, text) => ({kind: kind, title: getString(title), text: text ? getString(text) : ""});
    if (code === 410) return error("danger", "error-credentials-title", "error-credentials-text");
    if (code === 429) return error("warning", "error-many-title", "error-many-text");
    if (code === 499) return error("danger", "error-network-title", "error-network-text");
    if ([401, 500, 503].includes(code)) return error("danger", "error-server-title", "error-server-text");
    if ([402, 403, 404, 405].includes(code)) return error("warning", "sign-in-again-title", "sign-in-again-text");
    return {kind: "danger", title: getAccountErrorString(code)};
}

/**
 * All the fields must be filled
 */
function checkFields(...fields) {
    const empty = fields.filter((field) => field.input.value.trim() === "");
    empty.forEach((field) => field.setError(getString("field-empty-text")));
    if (empty.length > 0) empty[0].input.focus();
    return empty.length === 0;
}

const PASSWORD_RULES = [["password-rule-length", /.{8,}/], ["password-rule-upper", /[A-Z]/], ["password-rule-lower", /[a-z]/], ["password-rule-number", /\d/], ["password-rule-symbol", /[!@#$%^&*()_+\-=\[\]{};':"\\|,.<>\/?]/]];

/**
 * A new password, what it needs (ticked while it is written) and its repetition
 */
function createNewPassword(label, repeatLabel) {
    const password = uiField({label: getString(label), type: "password", autocomplete: "new-password"});
    const repeat = uiField({label: getString(repeatLabel), type: "password", autocomplete: "new-password"});
    const rules = uiEl("ul", {class: "account-rules"});
    const show = () => rules.replaceChildren(...PASSWORD_RULES.map(([text, rule]) => {
        const done = rule.test(password.input.value);
        return uiEl("li", {class: done ? "done" : ""}, done ? uiIcon("check", 15) : uiEl("i", {}), uiEl("span", {text: getString(text)}));
    }));
    password.input.addEventListener("input", show);
    show();
    return {
        nodes: [password, rules, repeat],
        input: password.input,
        check: () => {
            if (!checkFields(password)) return false;
            if (!PASSWORD_RULES.every(([, rule]) => rule.test(password.input.value))) {
                password.setError(getString("password-weak-text"));
                password.input.focus();
                return false;
            }
            if (repeat.input.value !== password.input.value) {
                repeat.setError(getString("password-different-text"));
                repeat.input.focus();
                return false;
            }
            return true;
        }
    };
}

/**
 * The code sent by email
 * @param options.verify {async function(string)} - sends the code, returns the answer of the API
 * @param options.resend {async function()} - asks for another one, returns the answer of the API
 * @param options.done {async function(Object)} - with the data of the answer
 */
function openCodeStep({title, email, text = "", submit, kind = "", back = null, verify, resend, done, messages = {}, notice = null}) {
    const code = uiField({label: getString("code-label"), autocomplete: "one-time-code", maxlength: 6});
    code.classList.add("account-code");
    code.input.addEventListener("input", () => {
        const clean = code.input.value.toUpperCase().replace(/[^A-Z0-9]/g, "");
        if (clean !== code.input.value) code.input.value = clean;
    });
    const again = uiEl("p", {class: "account-again"}, getString("code-missing-text") + " ", uiEl("button", {type: "button", class: "account-link", text: getString("code-again-button"), onclick: () => ask()}));
    let lastRequest = 0;
    const ask = async () => {
        if (step.busy) return;
        //the server accepts three requests in fifteen minutes: an impatient double click must not waste them
        if (Date.now() - lastRequest < 10000) return;
        lastRequest = Date.now();
        step.setBusy(true);
        const result = await resend();
        step.setBusy(false);
        code.hidden = false;
        again.hidden = false;
        code.input.value = "";
        code.setError(null);
        step.setMessage(result.ok ? {kind: "success", title: getString("code-sent-title"), text: getString("code-sent-text")} : getAccountError(result.code));
        code.input.focus();
    };
    const step = openAccountStep({
        title: title, submit: submit, kind: kind, back: back,
        body: [getString("code-text").replace("{{email}}", email) + (text ? " " + text : ""), code, again],
        run: async () => {
            //the old code isn't valid any more: the button asks for another one
            if (code.hidden) {
                step.setBusy(false);
                step.dialog.submit.lastChild.textContent = submit;
                lastRequest = 0;
                await ask();
                return false;
            }
            if (!checkFields(code)) return false;
            const result = await verify(code.input.value.trim());
            if (result.ok) {
                await done(result.data || {});
                return true;
            }
            step.setMessage(null);
            if (messages[result.code] !== undefined) step.setMessage(messages[result.code]);
            else if (result.code === 413 || result.code === 417) {
                code.setError(getString("code-wrong-text"));
                code.input.select();
            } else if ([412, 415, 418, 420].includes(result.code)) {
                step.setMessage({kind: "danger", title: getString(result.code === 420 ? "code-attempts-title" : "code-expired-title"), text: getString("code-expired-text")});
                code.hidden = true;
                again.hidden = true;
                step.dialog.submit.lastChild.textContent = getString("code-new-button");
            } else step.setMessage(getAccountError(result.code));
            return false;
        }
    });
    if (notice !== null) step.setMessage(notice);
    return step;
}

/* ---------- Sign in ---------- */

/**
 * @param data {Object} - the answer of the API with the new session
 */
async function saveSession(data, email) {
    const account = {};
    ["login-id", "token", "expiry", "username", "email", "encryption-ready", "permissions"].forEach((name) => {
        if (data[name] !== undefined) account[name] = data[name];
    });
    if (account["email"] === undefined) account["email"] = email;
    //the first synchronisation compares everything: the revision could be the one of another account
    await browser.storage.local.remove(SYNC_LOCAL_KEYS);
    const owner = (account["username"] + "\n" + account["email"]).toLowerCase();
    const result = await browser.storage.local.get("sync-account");
    if (result["sync-account"] !== owner) await markScreenshotsToUpload();
    await browser.storage.local.set({"sync-account": owner});
    await browser.storage.sync.set({"notefox-account": account});
    await refreshAccount();
    hidePageMessage("server");
    loginExpiredShown = false;
    renderSection();
    syncNow();
    uiToast({kind: "success", title: getString("signed-in-title"), text: getString("signed-in-text")});
}

/**
 * Another account doesn't have the screenshots of this device
 */
function markScreenshotsToUpload() {
    return changeAttachmentsIndex(async (index) => {
        Object.keys(index).forEach((id) => {
            if (index[id]["uploaded"] === true) index[id]["uploaded"] = false;
        });
    });
}

/**
 * The permission is asked directly inside the click: Firefox refuses the request otherwise
 */
async function askServer(step) {
    const granted = await requestServerPermission();
    serverPermission = granted;
    if (!granted) step.setMessage({kind: "warning", title: getString("permission-needed-title"), text: getString("permission-server-text")});
    return granted;
}

function createSavAccountButton(getStep, create = false) {
    const button = uiEl("button", {type: "button", class: "account-savaccount"}, uiEl("span", {}, uiEl("img", {src: "../img/savaccount.svg", alt: "", width: "22", height: "22"})), getString("notefox-account-savaccount-button"));
    button.addEventListener("click", async () => {
        const step = getStep();
        if (step.busy || !await askServer(step)) return;
        button.disabled = true;
        const result = await continueWithSavAccount({onwaiting: () => step.setMessage({kind: "info", icon: "external", title: getString("notefox-account-savaccount-waiting")})});
        button.disabled = false;
        if (!step.dialog.element.isConnected) return;
        if (result.data === null) {
            step.setMessage(result.cancelled ? {kind: "info", title: getString("notefox-account-savaccount-cancelled")} : getSavAccountError(result.code));
            return;
        }
        step.close();
        if (result.data["result"] === "session") await saveSession(result.data, result.data["email"]);
        else if (result.data["result"] === "signup-required") openSavAccountSignup(result.data);
        else openSavAccountPassword(result.data);
    });
    return button;
}

function getSavAccountError(code) {
    const keys = {440: "failed", 441: "failed", 442: "expired", 443: "in-use"};
    return keys[code] !== undefined ? {kind: "danger", title: getString("notefox-account-savaccount-" + keys[code])} : getAccountError(code);
}

function createAccountQuestion(question, button, onclick) {
    return uiEl("div", {class: "account-question"}, uiEl("span", {text: getString(question)}), uiEl("button", {type: "button", class: "account-link", text: getString(button), onclick: onclick}));
}

function createAccountDivider() {
    return uiEl("div", {class: "account-or"}, uiEl("span", {text: getString("account-or-text")}));
}

function openLogin({expired = false, email = "", notice = null} = {}) {
    const mail = uiField({label: getString("email-label"), type: "email", autocomplete: "username", placeholder: getString("email-placeholder"), value: email});
    const password = uiField({label: getString("password-label"), type: "password", autocomplete: "current-password"});
    const merge = uiEl("p", {class: "account-note", text: getString("sign-in-merge-text"), hidden: true});
    sync_local.get(["websites", "websites-archive"]).then((result) => merge.hidden = countNotes(migrateWebsites(result["websites"] || {}), migrateWebsites(result["websites-archive"] || {})) === 0);
    const step = openAccountStep({
        title: getString("sign-in-title"), submit: getString("sign-in-button"), icon: "login",
        body: [createSavAccountButton(() => step), createAccountDivider(), mail, password, merge],
        first: createAccountQuestion("no-account-text", "sign-up-button", () => {
            step.close();
            openSignup({email: mail.input.value.trim()});
        }),
        onclose: abortSavAccount,
        run: async () => {
            if (!checkFields(mail, password) || !await askServer(step)) return false;
            return await signIn(mail.input.value.trim(), password.input.value, step);
        }
    });
    if (notice !== null) step.setMessage(notice);
    else if (expired) step.setMessage({kind: "warning", title: getString("session-expired-title"), text: getString("session-expired-text")});
    if (email !== "") password.input.focus();
    sendTelemetry("login-open", "account.js::openLogin");
}

/**
 * @returns {Promise<boolean>} - true when the dialog of the password isn't needed any more
 */
async function signIn(email, password, step, notice = null) {
    const result = await callApi("login", {email: email, password: password});
    if (result.code === 411) {
        //signed up without ever writing the code of the first email
        const code = await callApi("signup-new-code", {email: email, password: password});
        if (!code.ok) {
            step.setMessage(getAccountError(code.code));
            return false;
        }
        openSignupCode(email, password);
        return true;
    }
    if (!result.ok) {
        step.setMessage(getAccountError(result.code));
        return false;
    }
    if (result.data["otp-required"] === false) {
        await saveSession(result.data, email);
        return true;
    }
    let loginId = result.data["login-id"];
    openCodeStep({
        title: getString("code-title"), email: email, submit: getString("sign-in-button"), back: () => openLogin({email: email}), notice: notice,
        verify: (code) => callApi("login-verify", {"login-id": loginId, "email": email, "password": password, "verification-code": code}),
        resend: async () => {
            const answer = await callApi("login-new-code", {"login-id": loginId, "email": email, "password": password});
            if (answer.ok && answer.data && answer.data["login-id"] !== undefined) loginId = answer.data["login-id"];
            return answer;
        },
        done: (data) => saveSession(data, email)
    });
    return true;
}

/* ---------- Sign up ---------- */

function openSignup({email = ""} = {}) {
    const name = uiField({label: getString("username-label"), autocomplete: "username"});
    const mail = uiField({label: getString("email-label"), type: "email", autocomplete: "email", placeholder: getString("email-placeholder"), value: email, hint: getString("sign-up-email-hint")});
    const password = createNewPassword("password-label", "password-repeat-label");
    const terms = uiEl("p", {class: "account-note"}, uiRichText(getString("sign-up-terms").replace("{{terms}}", links["terms"]).replace("{{privacy}}", links["privacy"])));
    const step = openAccountStep({
        title: getString("sign-up-title"), submit: getString("sign-up-button"),
        body: [createSavAccountButton(() => step), createAccountDivider(), name, mail, ...password.nodes, uiNotice({kind: "warning", title: getString("keep-password-title"), text: getString("keep-password-text")}), terms],
        first: createAccountQuestion("have-account-text", "sign-in-button", () => {
            step.close();
            openLogin({email: mail.input.value.trim()});
        }),
        onclose: abortSavAccount,
        run: async () => {
            if (!checkFields(name, mail)) return false;
            if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(mail.input.value.trim())) {
                mail.setError(getString("email-invalid-text"));
                mail.input.focus();
                return false;
            }
            if (!password.check() || !await askServer(step)) return false;
            const address = mail.input.value.trim();
            const result = await callApi("signup", {username: name.input.value.trim(), email: address, password: password.input.value});
            if (!result.ok && result.code !== 419) {
                step.setMessage(getAccountError(result.code));
                return false;
            }
            openSignupCode(address, password.input.value);
            return true;
        }
    });
    sendTelemetry("signup-open", "account.js::openSignup");
}

function openSignupCode(email, password) {
    openCodeStep({
        title: getString("confirm-email-title"), email: email, submit: getString("confirm-button"), back: () => openLogin({email: email}),
        verify: (code) => callApi("signup-verify", {"email": email, "password": password, "verification-code": code}),
        resend: () => callApi("signup-new-code", {email: email, password: password}),
        messages: {410: {kind: "danger", title: getString("sign-up-used-title"), text: getString("sign-up-used-text")}, 414: {kind: "info", title: getString("sign-up-done-title"), text: getString("sign-up-done-text")}},
        done: async () => {
            const notice = {kind: "success", title: getString("email-confirmed-title"), text: getString("email-confirmed-text")};
            const answer = {error: null};
            const done = await signIn(email, password, {setMessage: (options) => answer.error = options}, notice);
            if (!done) openLogin({email: email, notice: {kind: "success", title: getString("email-confirmed-title"), text: getString("email-confirmed-sign-in")}});
        }
    });
}

/* ---------- SavAccount ---------- */

/**
 * There is already an account with this email, or its password has changed
 */
function openSavAccountPassword(data) {
    const changed = data["result"] === "password-required";
    const password = uiField({label: getString("account-password-label"), type: "password", autocomplete: "current-password"});
    const step = openAccountStep({
        title: getString("savaccount-link-title"), submit: getString(changed ? "sign-in-button" : "notefox-account-savaccount-link-button"), back: () => openLogin(),
        body: [getString("notefox-account-savaccount-" + (changed ? "changed-text" : "link-text")).replace("{{email}}", `<b>${escapeText(data["email"] || "")}</b>`), password],
        run: async () => {
            if (!checkFields(password)) return false;
            return finishSavAccount(step, await callApi("savaccount-link", {ticket: data["ticket"], password: password.input.value}), password);
        }
    });
}

function openSavAccountSignup(data) {
    const name = uiField({label: getString("username-label"), autocomplete: "username", value: data["name"] || ""});
    const password = createNewPassword("password-label", "password-repeat-label");
    const step = openAccountStep({
        title: getString("savaccount-password-title"), submit: getString("create-account-button"), back: () => openLogin(),
        body: [getString("savaccount-password-text").replace("{{email}}", escapeText(data["email"] || "")), name, ...password.nodes, uiNotice({kind: "warning", title: getString("keep-password-title"), text: getString("keep-password-text")})],
        run: async () => {
            if (!checkFields(name) || !password.check()) return false;
            return finishSavAccount(step, await callApi("savaccount-signup", {ticket: data["ticket"], username: name.input.value.trim(), password: password.input.value}), null);
        }
    });
}

async function finishSavAccount(step, result, password) {
    if (result.ok && result.data !== null) {
        await saveSession(result.data, result.data["email"]);
        return true;
    }
    if (result.code === 410 && password !== null) {
        password.setError(getString("password-wrong-text"));
        password.input.select();
        return false;
    }
    if (result.code === 429 || result.code === 499) {
        //it can be tried again with the same ticket
        step.setMessage(getAccountError(result.code));
        return false;
    }
    openLogin({notice: getSavAccountError(result.code)});
    return true;
}

/**
 * Add SavAccount to the account in use
 * @param secret {{email: string, password: string}|null} - when the two emails are different
 */
async function linkSavAccount(secret = null) {
    const granted = await requestServerPermission();
    if (!granted) return;
    uiToast({kind: "info", icon: "external", title: getString("notefox-account-savaccount-waiting")}, 15 * 60 * 1000);
    const result = await continueWithSavAccount({session: getSession(secret || {})});
    uiHideToast();
    if (result.code === 445 && secret === null) {
        const email = createEmailField();
        const password = uiField({label: getString("account-password-label"), type: "password", autocomplete: "current-password"});
        openAccountStep({
            title: getString("savaccount-link-title"), submit: getString("continue-button"), cancel: true, body: [getString("savaccount-other-email-text"), email, password].filter(Boolean),
            run: async () => {
                if (!checkFields(...[email, password].filter(Boolean))) return false;
                linkSavAccount({email: email === null ? currentAccount["email"] : email.input.value.trim(), password: password.input.value});
                return true;
            }
        });
        return;
    }
    if (result.data !== null && result.data["result"] === "connected") uiToast({kind: "success", title: getString("savaccount-linked-title")});
    else if (result.cancelled) uiToast({kind: "info", title: getString("notefox-account-savaccount-cancelled")});
    else uiToast(getSavAccountError(result.code));
    forgetAccountDetails();
}

async function unlinkSavAccount() {
    const answer = await uiConfirm({title: getString("savaccount-unlink-title"), body: getString("savaccount-unlink-text"), confirm: getString("unlink-button")});
    if (answer !== "confirm") return;
    const result = await callApi("savaccount-unlink", getSession({email: currentAccount["email"]}));
    uiToast(result.ok ? {kind: "success", title: getString("savaccount-unlinked-title")} : getAccountError(result.code));
    forgetAccountDetails();
}

function escapeText(text) {
    return text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}

/* ---------- Password and two steps ---------- */

/**
 * The oldest sessions don't have the email, which the server never says
 * @returns {HTMLElement|null}
 */
function createEmailField() {
    return currentAccount["email"] ? null : uiField({label: getString("email-label"), type: "email", autocomplete: "username", placeholder: getString("email-placeholder")});
}

async function keepEmail(field) {
    if (field === null) return currentAccount["email"];
    return field.input.value.trim();
}

async function changeSession(changes) {
    const account = Object.assign({}, currentAccount, changes);
    await browser.storage.sync.set({"notefox-account": account});
    currentAccount = account;
}

function openChangePassword() {
    const email = createEmailField();
    const current = uiField({label: getString("current-password-label"), type: "password", autocomplete: "current-password"});
    const password = createNewPassword("new-password-label", "new-password-repeat-label");
    const step = openAccountStep({
        title: getString("change-password-title"), submit: getString("continue-button"), cancel: true,
        body: [email, current, ...password.nodes, uiEl("p", {class: "account-note", text: getString("change-password-text")})].filter(Boolean),
        run: async () => {
            if (!checkFields(...[email, current].filter(Boolean)) || !password.check()) return false;
            if (password.input.value === current.input.value) {
                step.setMessage({kind: "warning", title: getString("password-same-text")});
                return false;
            }
            const data = getSession({"email": await keepEmail(email), "password": current.input.value, "new-password": password.input.value});
            const result = await callApi("change-password", data);
            if (result.code === 410) current.setError(getString("password-wrong-text"));
            else if (!result.ok) step.setMessage(getAccountError(result.code));
            if (!result.ok) return false;
            openCodeStep({
                title: getString("change-password-title"), email: data["email"], submit: getString("change-password-button"), text: getString("change-password-code-text"),
                verify: (code) => callApi("change-password-verify", Object.assign({"verification-code": code}, data)),
                resend: () => callApi("change-password-new-code", data),
                done: async (answer) => {
                    //the server has closed all the sessions and opened a new one for this browser
                    const session = {"email": data["email"]};
                    ["login-id", "token", "expiry"].forEach((name) => {
                        if (answer[name] !== undefined) session[name] = answer[name];
                    });
                    await changeSession(session);
                    forgetAccountDetails();
                    uiToast({kind: "success", title: getString("password-changed-title"), text: getString("password-changed-text")});
                }
            });
            return true;
        }
    });
}

function openTwoSteps(enable) {
    const email = createEmailField();
    const password = uiField({label: getString("password-label"), type: "password", autocomplete: "current-password", hint: enable ? "" : getString("two-steps-code-hint")});
    const finish = async (address, enabled) => {
        await changeSession({"email": address});
        accountDetails.twoSteps = enabled;
        renderSection();
        uiToast({kind: "success", title: getString(enabled ? "two-steps-on-title" : "two-steps-off-title")});
    };
    const step = openAccountStep({
        title: getString(enable ? "two-steps-enable-title" : "two-steps-disable-title"), submit: getString(enable ? "enable-button" : "continue-button"), cancel: true,
        body: [getString(enable ? "two-steps-enable-text" : "two-steps-disable-text"), email, password].filter(Boolean),
        run: async () => {
            if (!checkFields(...[email, password].filter(Boolean))) return false;
            const data = getSession({"email": await keepEmail(email), "password": password.input.value});
            const result = await callApi(enable ? "otp-enable" : "otp-disable", data);
            if (result.code === 431 || (result.ok && enable)) {
                await finish(data["email"], enable);
                return true;
            }
            if (result.code === 410) password.setError(getString("password-wrong-text"));
            else if (!result.ok) step.setMessage(getAccountError(result.code));
            if (!result.ok) return false;
            openCodeStep({
                title: getString("two-steps-disable-title"), email: data["email"], submit: getString("disable-button"),
                verify: (code) => callApi("otp-disable-verify", Object.assign({"verification-code": code}, data)),
                resend: () => callApi("otp-disable", data),
                done: () => finish(data["email"], false)
            });
            return true;
        }
    });
}

/* ---------- Devices ---------- */

async function openDevices() {
    const list = uiEl("div", {class: "nf-rows account-devices"}, uiEl("div", {class: "nf-row"}, uiEl("span", {text: getString("loading-notes-text")})));
    let sessions = [];
    const describe = (session) => [session["verified"] ? datetimeToDisplay(session["verified"], "auto") : "", session["ip-address"] ? "IP " + session["ip-address"] : ""].filter(Boolean).join(", ");
    const render = () => {
        const others = sessions.filter((session) => !session["current"]);
        list.replaceChildren(...sessions.slice().sort((a, b) => (b["current"] === true) - (a["current"] === true)).map((session) => uiEl("div", {class: "nf-row"},
            uiIcon(session["current"] ? "device" : "clock", 20),
            uiEl("span", {}, getString(session["current"] ? "device-this-label" : "device-other-label"), uiEl("small", {text: describe(session)})),
            session["current"] ? uiEl("em", {class: "nf-now", text: getString("device-in-use-text")}) : uiButton(getString("notefox-account-button-settings-logout"), {onclick: () => disconnect([session])}))));
        dialog.first.hidden = others.length < 2;
    };
    const load = async () => {
        const result = await callApi("get-sessions", getSession());
        if (!dialog.element.isConnected) return;
        if (!result.ok || !Array.isArray(result.data["sessions"])) {
            list.replaceWith(uiNotice(getAccountError(result.code)));
            return;
        }
        sessions = result.data["sessions"];
        accountDetails.sessions = sessions;
        render();
    };
    const disconnect = async (chosen) => {
        const answer = await uiConfirm({title: getString(chosen.length === 1 ? "device-disconnect-title" : "devices-disconnect-title"), body: getString("device-disconnect-text"), confirm: getString("notefox-account-button-settings-logout")});
        if (answer !== "confirm") return;
        let error = null;
        for (const session of chosen) {
            const result = await callApi("revoke-session", getSession({"target": session["login-id"]}));
            if (!result.ok && result.code !== 201 && result.code !== 451) error = result;
        }
        await load();
        uiToast(error !== null ? getAccountError(error.code) : {kind: "success", title: getString(chosen.length === 1 ? "device-disconnected-title" : "devices-disconnected-title")});
    };
    const dialog = uiDialog({
        title: getString("devices-title"), width: 520, body: [getString("devices-text"), list],
        first: {label: getString("devices-disconnect-button"), kind: "danger-soft", onclick: () => disconnect(sessions.filter((session) => !session["current"]))},
        actions: [{label: getString("done-button"), kind: ""}],
        onclose: () => {
            if (currentSection === "account") renderSection();
        }
    });
    dialog.first.hidden = true;
    await load();
}

/* ---------- History ---------- */

async function openHistory() {
    if (accountDetails.history === false) {
        uiDialog({
            title: getString("history-title"), body: [getString("history-off-text")],
            first: {label: getString("history-help-button"), kind: "plain", icon: "external", onclick: () => browser.tabs.create({url: links["history_sync_help"]})},
            actions: [{label: getString("done-button"), kind: ""}]
        });
        return;
    }
    const list = uiEl("div", {class: "nf-choices", role: "radiogroup", "aria-label": getString("history-title")}, uiEl("p", {text: getString("loading-notes-text")}));
    const details = uiEl("div", {class: "account-version", hidden: true, "aria-live": "polite"});
    let chosen = null;
    const dialog = uiDialog({
        title: getString("history-title"), width: 520, body: [getString("history-text"), list, details],
        first: {label: getString("download-button"), kind: "plain", icon: "download", disabled: true, onclick: () => saveTextFile(JSON.stringify(chosen.snapshot), "notefox-" + chosen.date.substring(0, 10) + ".json")},
        actions: [{label: getString("close-button")}, {label: getString("history-restore-button"), kind: "", disabled: true, onclick: () => restore()}]
    });
    const [download, submit] = [dialog.first, dialog.submit];
    const result = await callApi("get-history", getSession());
    const entries = result.ok && result.data && Array.isArray(result.data["entries"]) ? result.data["entries"] : [];
    if (entries.length === 0) {
        const code = result.code;
        list.replaceWith(uiNotice(result.ok || code === 201 ? {kind: "info", title: getString("history-empty-title")} : code === 432 || code === 433 ? {kind: "info", title: getString("history-off-text")} : getAccountError(code)));
        return;
    }
    list.replaceChildren(...entries.map((entry, index) => {
        const input = uiEl("input", {type: "radio", name: "history", value: String(entry["id"])});
        input.addEventListener("change", () => choose(entry, index === 0));
        return uiEl("label", {class: "nf-choice"}, input, uiEl("span", {class: "ui-grow"}, uiEl("strong", {text: datetimeToDisplay(entry["inserted-date"], "auto")})), index === 0 ? uiEl("small", {class: "ui-muted", text: getString("history-current-text")}) : null);
    }));

    const choose = async (entry, isCurrent) => {
        chosen = null;
        download.disabled = true;
        submit.disabled = true;
        details.hidden = false;
        details.replaceChildren(getString("loading-notes-text"));
        const answer = await callApi("get-history-download", getSession({"id": entry["id"]}));
        const input = list.querySelector("input:checked");
        if (input === null || input.value !== String(entry["id"])) return;
        let snapshot = null;
        try {
            snapshot = answer.ok && answer.data ? (typeof answer.data["data"] === "string" ? JSON.parse(answer.data["data"]) : answer.data["data"]) : null;
        } catch (e) {
            onError("account.js::openHistory", e.message);
        }
        if (snapshot === null || typeof snapshot !== "object") {
            details.replaceChildren(uiEl("strong", {text: answer.ok ? getString("history-unreadable-text") : answer.code === 201 ? getString("notefox-account-history-entry-not-found") : getAccountError(answer.code).title}));
            return;
        }
        const difference = await compareWithSnapshot(snapshot);
        chosen = {snapshot: snapshot, date: entry["inserted-date"]};
        download.disabled = false;
        submit.disabled = isCurrent || difference.total === 0;
        details.replaceChildren(uiEl("strong", {text: datetimeToDisplay(entry["inserted-date"], "auto")}), uiEl("p", {text: getPlural("history-contains", difference.count)}),
            difference.total === 0 ? uiEl("p", {text: getString("history-same-text")}) : uiEl("ul", {}, difference.lines.map((line) => uiEl("li", {text: line}))),
            isCurrent || difference.total === 0 ? "" : uiEl("p", {text: getString("history-restore-text")}));
    };
    const restore = async () => {
        submit.disabled = true;
        dialog.closable = false;
        const answer = await callApi("sync-restore", {snapshot: chosen.snapshot});
        dialog.closable = true;
        dialog.close();
        await refreshAccount();
        renderSection();
        renderMenu();
        uiToast(answer.ok ? {kind: "success", title: getString("history-restored-title")} : {kind: "warning", title: getString("history-restored-here-title"), text: getAccountError(answer.code).title});
    };
}

/**
 * What would change on this device by going back to a snapshot
 */
async function compareWithSnapshot(snapshot) {
    const result = await sync_local.get(["websites", "websites-archive"]);
    const read = (data) => {
        const notes = new Map();
        ["websites", "websites-archive"].forEach((store) => {
            const websites = migrateWebsites(cloneNoteData(data[store] || {}));
            ensureNoteIds(websites);
            Object.keys(websites).forEach((url) => (websites[url]["all-notes"] || []).forEach((note) => notes.set(url + "\n" + note["note-id"], {store: store, note: note})));
        });
        return notes;
    };
    const now = read(result);
    const then = read(snapshot);
    const name = (note) => getNoteName(note);
    const back = [], changed = [], gone = [];
    then.forEach((item, key) => {
        if (!now.has(key)) back.push(name(item.note));
        else if (now.get(key).store !== item.store || !areNotesEqual(now.get(key).note, item.note)) changed.push(name(item.note));
    });
    now.forEach((item, key) => {
        if (!then.has(key)) gone.push(name(item.note));
    });
    const line = (key, names) => names.length === 0 ? null : getPlural(key, names.length) + ": " + names.slice(0, 3).map((text) => text.length > 40 ? text.substring(0, 40) + "…" : text).join(", ") + (names.length > 3 ? "…" : "");
    return {count: then.size, total: back.length + changed.length + gone.length, lines: [line("history-back", back), line("history-changed", changed), line("history-gone", gone)].filter((text) => text !== null)};
}

/* ---------- Sign out and delete ---------- */

/**
 * The notes are never taken away without asking, and never when the server doesn't have them
 */
function openSignOut() {
    const notice = uiEl("div", {});
    const choicesPlace = uiEl("div", {});
    let choice = "keep";
    const render = () => {
        const unsent = hasUnsentChanges();
        if (unsent) choice = "keep";
        const sync = {label: getString("sync-now-button"), onclick: syncNow};
        const time = getSyncTime("sync-last-success");
        notice.replaceChildren(isSyncing() ? uiNotice({kind: "info", icon: "sync", title: getString("sync-running-title")})
            : unsent ? uiNotice({kind: "warning", title: getUnsentText(), text: getString("unsent-text"), action: sync})
                : uiNotice({kind: "success", title: getString("all-synced-title"), text: time === "" ? "" : getString("last-time-text").replace("{{date}}", time)}));
        choicesPlace.replaceChildren(uiChoices({
            name: "sign-out-notes", title: getString("sign-out-notes-title"), value: choice, onchange: (value) => choice = value,
            items: [{value: "keep", title: getString("sign-out-keep-title"), text: getString("sign-out-keep-text")},
                {value: "remove", title: getString("sign-out-remove-title"), text: getString(unsent ? "sign-out-remove-later-text" : "sign-out-remove-text"), disabled: unsent}]
        }));
    };
    let force = false;
    const step = openAccountStep({
        title: getString("sign-out-title"), submit: getString("notefox-account-button-settings-logout"), cancel: true, width: 520, body: [notice, choicesPlace],
        onclose: () => accountListeners.delete(render),
        run: async () => {
            await refreshAccount();
            if (currentAccount === null) return true;
            if (choice === "remove" && hasUnsentChanges()) {
                render();
                return false;
            }
            if (!force) {
                const result = await callApi("logout", getSession());
                //402, 404, 405, 451: the server had already closed this session
                if (!result.ok && ![402, 403, 404, 405, 451].includes(result.code)) {
                    force = true;
                    step.setMessage({kind: "warning", title: getString("sign-out-offline-title"), text: getString("sign-out-offline-text")});
                    step.dialog.submit.lastChild.textContent = getString("sign-out-anyway-button");
                    return false;
                }
            }
            await endSession(choice === "remove");
            uiToast({kind: "success", title: getString("signed-out-title"), text: getString(choice === "remove" ? "signed-out-removed-text" : "signed-out-kept-text")});
            return true;
        }
    });
    accountListeners.add(render);
    render();
}

function getUnsentText() {
    const last = noteDateToTime(syncState["sync-last-success"]);
    if (last === 0 || unsentNotes === null) return getString("unsent-title");
    return unsentNotes === 0 ? getString("unsent-title") : getPlural("unsent-notes", unsentNotes);
}

let unsentNotes = null;

accountListeners.add(countUnsentNotes);

async function countUnsentNotes() {
    const last = noteDateToTime(syncState["sync-last-success"]);
    if (last === 0) return;
    const result = await sync_local.get(["websites", "websites-archive"]);
    unsentNotes = countNotes(...["websites", "websites-archive"].map((store) => filterNoteStore(migrateWebsites(result[store] || {}), (url, note) => noteDateToTime(note["last-update"]) > last)));
}

/**
 * @param removeNotes {boolean} - also what is stored on this browser, otherwise only the session
 */
async function endSession(removeNotes) {
    await browser.storage.sync.remove("notefox-account");
    //a synchronisation still running would write the notes again
    for (let i = 0; i < 20 && (await browser.storage.local.get("sync-status"))["sync-status"] === "syncing"; i++) await new Promise((resolve) => setTimeout(resolve, 500));
    await browser.storage.local.remove(SYNC_LOCAL_KEYS.concat(["last-sync", "sync-account"]));
    if (removeNotes) await browser.storage.local.remove(ACCOUNT_LOCAL_DATA_KEYS.concat(await getAttachmentStorageKeys()));
    else await markScreenshotsToUpload();
    sendMessageUpdateToBackground();
    await refreshAccount();
    await refreshSettings();
    renderMenu();
    checkTheme();
}

function openDeleteAccount() {
    const email = createEmailField();
    const password = uiField({label: getString("password-label"), type: "password", autocomplete: "current-password", hint: getString("two-steps-code-hint")});
    let choice = "keep";
    const choices = uiChoices({
        name: "delete-account-notes", value: choice, onchange: (value) => choice = value,
        items: [{value: "keep", title: getString("delete-account-keep-title")}, {value: "remove", title: getString("delete-account-remove-title")}]
    });
    const step = openAccountStep({
        title: getString("delete-account-question"), submit: getString("delete-account-button"), kind: "danger", cancel: true, width: 520,
        body: [
            uiNotice({kind: "danger", title: getString("delete-account-forever"), text: getString("delete-account-text").replace("{{email}}", escapeText(currentAccount["email"] || currentAccount["username"] || ""))}),
            uiEl("div", {class: "settings-line"}, uiEl("span", {class: "ui-grow", text: getString("keep-copy-text")}), uiButton(getString("export-first-button"), {onclick: () => openExportDialog({telemetry: sendTelemetry})})),
            choices, email, password
        ].filter(Boolean),
        run: async () => {
            if (!checkFields(...[email, password].filter(Boolean))) return false;
            const data = {"email": await keepEmail(email), "password": password.input.value};
            const result = await callApi("delete-account", data);
            if (result.code === 410) password.setError(getString("password-wrong-text"));
            else if (!result.ok && result.code !== 452) step.setMessage(getAccountError(result.code));
            if (!result.ok && result.code !== 452) return false;
            openCodeStep({
                title: getString("delete-account-question"), email: data["email"], submit: getString("delete-account-button"), kind: "danger", text: getString("delete-account-code-text"),
                notice: result.code === 452 ? {kind: "info", title: getString("notefox-account-message-error-452")} : null,
                verify: (code) => callApi("delete-account-verify", Object.assign({"deleting-code": code}, data)),
                resend: () => callApi("delete-account-new-code", data),
                done: async () => {
                    await endSession(choice === "remove");
                    uiToast({kind: "success", title: getString("account-deleted-title"), text: getString(choice === "remove" ? "signed-out-removed-text" : "signed-out-kept-text")});
                }
            });
            return true;
        }
    });
}
