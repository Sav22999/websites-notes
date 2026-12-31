/**
 * "Continue with SavAccount": to sign in, or to link a SavAccount to the account in use.
 *
 * SavAccount opens in a tab and comes back to a page of notefox.eu: the extension reads the address
 * of that tab (permission "tabs", already there), closes it and completes the operation with a
 * secret only this page has. No script of SavAccount is ever loaded inside the extension.
 */

/** @type {{tab: number, state: string, redirect: string, finish: function}|null} */
let savaccountTab = null;

/**
 * @param session {Object|null} - the session to link the SavAccount to, null to sign in
 * @param onwaiting {function} - the tab is open
 * @returns {Promise<{code: number, data: (Object|null), cancelled: boolean}>} - the answer of the API
 */
async function continueWithSavAccount({session = null, onwaiting = null} = {}) {
    abortSavAccount();
    if (!await requestSavAccountPermission()) return {code: 441, data: null, cancelled: true};
    const start = await callApi("savaccount-start", {lang: languageToUse, session: session});
    if (!start.ok) return {code: start.code, data: null, cancelled: false};
    const flow = start.data || {};
    if (!/^https?:\/\//.test(flow["url"]) || !/^https?:\/\//.test(flow["redirect-uri"])) return {code: 441, data: null, cancelled: false};

    const answer = await openSavAccountTab(flow, onwaiting);
    if (answer === null || answer.code === null) return {code: 441, data: null, cancelled: answer === null || answer.cancelled};

    const data = {flow: flow["flow"], state: flow["state"], code: answer.code, session: session};
    if (answer.iss !== null) data["iss"] = answer.iss;
    const result = await callApi("savaccount-finish", data);
    return {code: result.ok && !result.data ? 441 : result.code, data: result.ok ? result.data : null, cancelled: false};
}

/**
 * @returns {Promise<{code: (string|null), iss: (string|null), cancelled: boolean}|null>} - null when the tab has been closed
 */
function openSavAccountTab(flow, onwaiting) {
    return new Promise(async (resolve) => {
        const home = await browser.tabs.getCurrent().catch(() => null);
        const current = {tab: -1, state: flow["state"], redirect: flow["redirect-uri"]};
        current.finish = (answer, close = false) => {
            if (savaccountTab !== current) return;
            savaccountTab = null;
            browser.tabs.onUpdated.removeListener(onSavAccountTabUpdated);
            browser.tabs.onRemoved.removeListener(onSavAccountTabRemoved);
            if (close) browser.tabs.remove(current.tab).catch(() => {
                //already closed by the user
            });
            if (close && home) browser.tabs.update(home.id, {active: true}).catch(() => {
                //the operation goes on anyway
            });
            resolve(answer);
        };
        savaccountTab = current;
        //the listeners first: the answer of a person already signed in is immediate
        browser.tabs.onUpdated.addListener(onSavAccountTabUpdated);
        browser.tabs.onRemoved.addListener(onSavAccountTabRemoved);
        try {
            const tab = await browser.tabs.create({url: flow["url"]});
            if (current.tab === -1) current.tab = tab.id;
            if (savaccountTab === current && onwaiting) onwaiting();
        } catch (e) {
            console.error("[savaccount.js::openSavAccountTab]", e);
            onError("savaccount.js::openSavAccountTab", e.message);
            current.finish({code: null, iss: null, cancelled: false});
        }
    });
}

/**
 * Forget the operation in progress (if any)
 */
function abortSavAccount() {
    if (savaccountTab !== null) savaccountTab.finish(null);
}

function onSavAccountTabUpdated(tabId, change, tab) {
    if (savaccountTab === null || (savaccountTab.tab !== -1 && savaccountTab.tab !== tabId)) return;
    const address = change && change.url !== undefined ? change.url : (tab ? tab.url : undefined);
    const answer = readSavAccountAnswer(address, savaccountTab);
    if (answer === null) return;
    savaccountTab.tab = tabId;
    savaccountTab.finish(answer, true);
}

/**
 * Safari: the address comes from the page itself (safari/web/js/inject/savaccount-return.js)
 */
if (IS_SAFARI) {
    browser.runtime.onMessage.addListener((message, sender) => {
        if (message["savaccount-return"] === undefined || sender.tab === undefined) return;
        onSavAccountTabUpdated(sender.tab.id, {url: message["savaccount-return"]});
    });
}

function onSavAccountTabRemoved(tabId) {
    if (savaccountTab !== null && savaccountTab.tab === tabId) savaccountTab.finish(null);
}

/**
 * The answer of SavAccount in the address of a tab
 * @param address {string|undefined} - the address of the tab
 * @param flow {{redirect: string, state: string}} - the operation in progress
 * @returns {{code: (string|null), iss: (string|null), cancelled: boolean}|null} null when it is not the answer of this operation
 */
function readSavAccountAnswer(address, flow) {
    if (address === undefined || address === null || !address.startsWith(flow.redirect)) return null;
    let url = null;
    let expected = null;
    try {
        url = new URL(address);
        expected = new URL(flow.redirect);
    } catch (e) {
        return null;
    }
    if (url.origin !== expected.origin || url.pathname !== expected.pathname) return null;
    if (url.searchParams.get("state") !== flow.state) return null;

    const error = url.searchParams.get("error");
    const code = error === null ? url.searchParams.get("code") : null;
    return {code: code === "" ? null : code, iss: url.searchParams.get("iss"), cancelled: error === "access_denied"};
}
