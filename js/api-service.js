/**
 * Bridge between the UI (settings, popup) and the API v2 layer.
 *
 * The listener *returns* the answer, so the caller can simply await it
 * (see callApi() in js/settings.js). The transport lives in
 * js/api/api-client.js and the endpoints in js/api/api-endpoints.js.
 */

try {
    loadAPI();
} catch (error) {
    console.error("[api-service.js] Error loading API service:", error);
    onError("api-service.js::loadAPI", "Error loading API service: " + error.message);
}

// onError is defined once in background.js and shared in the background context
// (api-service.js is loaded into the same service worker / background scope).

/**
 * Load the API service. The listener must be registered synchronously: when it is the message
 * of a page that wakes the service worker, a listener added later would never see it.
 */
function loadAPI() {
    // Listen for messages: the promise returned is the answer of the API
    (typeof browser !== 'undefined' ? browser : chrome).runtime.onMessage.addListener((message) => {
        if (message["api"] !== undefined && message["api"]) {
            return api_request(message);
        }
    });
    getCorrectAPIUrl();
}

/**
 * Resolve a message type to its endpoint and return the answer of the API
 * @param message - the request message ({api: true, type: "...", data: {...}})
 * @returns {Promise<{ok: boolean, status: string, code: number, httpStatus: number, data: any, description: (string|undefined)}>}
 */
async function api_request(message) {
    const data = message["data"] !== undefined && message["data"] !== null ? message["data"] : {};

    switch (message["type"]) {
        case "api-status":
            return await getStatus(data["force"] === true);
        case "login":
            return await apiLogin(data["email"], data["password"]);
        case "login-new-code":
            return await apiLoginNewCode(data["login-id"], data["email"], data["password"]);
        case "login-verify":
            return await apiLoginVerify(data["login-id"], data["email"], data["password"], data["verification-code"]);
        case "savaccount-status":
            return await apiSavAccountStatus(data["login-id"], data["token"]);
        case "savaccount-start":
            return await apiSavAccountStart(data["lang"], data["session"] || null);
        case "savaccount-finish":
            return await apiSavAccountFinish(data["flow"], data["state"], data["code"], data["iss"], data["session"] || null);
        case "savaccount-unlink":
            return await apiSavAccountUnlink(data["login-id"], data["token"], data["email"]);
        case "savaccount-link":
            return await apiSavAccountLink(data["ticket"], data["password"]);
        case "savaccount-signup":
            return await apiSavAccountSignup(data["ticket"], data["username"], data["password"]);
        case "signup":
            return await apiSignup(data["username"], data["email"], data["password"]);
        case "signup-new-code":
            return await apiSignupNewCode(data["email"], data["password"]);
        case "signup-verify":
            return await apiSignupVerify(data["email"], data["password"], data["verification-code"]);
        case "logout":
            return await apiLogout(data["login-id"], data["token"], false);
        case "logout-all":
            return await apiLogout(data["login-id"], data["token"], true);
        case "otp-status":
            return await apiOtpStatus(data["login-id"], data["token"]);
        case "otp-enable":
            return await apiOtpEnable(data["login-id"], data["token"], data["password"], data["email"]);
        case "otp-disable":
            return await apiOtpDisable(data["login-id"], data["token"], data["password"], data["email"]);
        case "otp-disable-verify":
            return await apiOtpDisableVerify(data["login-id"], data["token"], data["password"], data["verification-code"], data["email"]);
        case "get-data":
            return await apiDataGet(data["login-id"], data["token"]);
        case "send-data":
            return await apiDataInsert(data["login-id"], data["token"], data["updated-locally"], data["data"], data["base-revision"]);
        case "get-data-last-update":
            return await apiDataLastUpdate(data["login-id"], data["token"]);
        case "get-history":
            return await apiDataHistory(data["login-id"], data["token"]);
        case "get-history-download":
            return await apiDataHistoryDownload(data["login-id"], data["token"], data["id"]);
        case "get-services":
            return await apiDataServices(data["login-id"], data["token"]);
        case "check-user":
            return await check_user(data["login-id"], data["token"]);
        case "change-password":
            return await apiPasswordEdit(data["login-id"], data["token"], data["password"], data["new-password"], data["email"]);
        case "change-password-verify":
            return await apiPasswordEditVerify(data["login-id"], data["token"], data["password"], data["new-password"], data["verification-code"], data["email"]);
        case "change-password-new-code":
            return await apiPasswordEditNewCode(data["login-id"], data["token"], data["password"], data["email"]);
        case "delete-account":
            return await apiDeleteAccount(data["email"], data["password"]);
        case "delete-account-verify":
            return await apiDeleteVerify(data["email"], data["password"], data["deleting-code"]);
        case "delete-account-new-code":
            return await apiDeleteNewCode(data["email"], data["password"]);
        case "get-sessions":
            return await apiSessions(data["login-id"], data["token"]);
        case "revoke-session":
            return await apiSessionsRevoke(data["login-id"], data["token"], data["target"]);
        case "send-error-logs":
            return await apiErrorLogs(data["error-logs"]);
        case "send-telemetry":
            return await apiTelemetry(data["telemetry"]);
        case "server-messages":
            return await refreshServerMessages();
        case "sync-pull":
            return await syncPull();
        case "sync-push":
            return await syncPush();
        case "sync-restore":
            return await syncRestoreSnapshot(parseSnapshot(data["snapshot"]));
        default:
            console.error("Unknown API request type (" + message["type"] + ")");
            onError("api-service.js::api_request", "Unknown API request type (" + message["type"] + ")");
            return apiResult(400, 0, null, "Unknown API request type (" + message["type"] + ")");
    }
}

const SERVER_MESSAGES_INTERVAL = 6 * 60 * 60 * 1000;
//the request didn't reach the server: it can be tried again before
const SERVER_MESSAGES_OFFLINE_INTERVAL = 10 * 60 * 1000;
let serverMessagesRequest = null;

/**
 * The list of the messages for who uses Notefox, the same for everybody: see js/server-messages.js.
 * Only a page which somebody has opened asks for it, never the background by itself, and at most every six hours.
 * It's done here because the popup can be closed before the answer. Without an answer the last list is still good
 * @returns {Promise<boolean>}
 */
function refreshServerMessages() {
    if (serverMessagesRequest === null) {
        serverMessagesRequest = updateServerMessages().catch(() => false).finally(() => serverMessagesRequest = null);
    }
    return serverMessagesRequest;
}

async function updateServerMessages() {
    const saved = (await browser.storage.local.get("server-messages"))["server-messages"] || {};
    const now = Date.now();
    //with the clock moved back the next time could be years away
    if (saved["next"] > now && saved["next"] - now <= SERVER_MESSAGES_INTERVAL) return false;
    const result = await apiEndpoint("messages");
    const list = result.ok && result.data !== null && Array.isArray(result.data["messages"]) ? result.data["messages"].slice(0, 20) : null;
    await browser.storage.local.set({"server-messages": {
        "next": now + (result.code === API_CODE_NETWORK_ERROR ? SERVER_MESSAGES_OFFLINE_INTERVAL : SERVER_MESSAGES_INTERVAL),
        "messages": list !== null ? list : Array.isArray(saved["messages"]) ? saved["messages"] : []
    }});
    return list !== null;
}

/**
 * Send a message to the other parts of the extension (fire and forget)
 * @param message - the message (JSON object)
 * @returns {Promise<void>} - returns nothing (void)
 */
async function sendMessage(message) {
    // Used '(typeof browser !== 'undefined' ? browser : chrome)' instead 'browser' so it's compatible both with Firefox and Chrome
    if (message !== undefined) {
        try {
            await (typeof browser !== 'undefined' ? browser : chrome).runtime.sendMessage(message);
        } catch (e) {
            //nobody is listening: it's not an error
        }
    }
}

/**
 * Check the validity of the current session
 * @param login_id - the login-id
 * @param token - the token
 * @returns {Promise<{ok: boolean, status: string, code: number, httpStatus: number, data: any, description: (string|undefined)}>}
 */
async function check_user(login_id, token) {
    const result = await apiLoginCheckId(login_id, token);

    if (result.code === 200) {
        //console.log("User is valid");
    } else if (isNetworkFailure(result.code)) {
        //the server is unreachable: the session is not invalid, just unverifiable
        console.error("[api-service.js::check_user] Server unreachable", result);
    } else if (isAuthError(result.code) || result.code === 403) {
        console.error("[api-service.js::check_user] User is not valid: " + result.code);
        onError("api-service.js::check_user", "User is not valid: " + result.code);
        await sendMessage({"check-user--expired": true});
        chrome.storage.sync.remove("notefox-account");
    } else {
        console.error("[api-service.js::check_user::exception] User is not valid", result);
        onError("api-service.js::check_user::exception", "User is not valid: " + (result && result.code));
        await sendMessage({"check-user--exception": true});
    }

    return result;
}
