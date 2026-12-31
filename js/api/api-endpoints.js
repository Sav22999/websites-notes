/**
 * Sav Account API v2 - endpoints
 *
 * Declarative table of the v2 endpoints plus one thin wrapper each.
 * The "service" field is never sent: the API defaults to "notefox".
 */

const API_V2 = {
    status: {path: "/status/", method: "GET"},
    signup: {path: "/signup/"},
    signupVerify: {path: "/signup/verify/"},
    signupNewCode: {path: "/signup/verify/get-new-code/"},
    login: {path: "/login/"},
    loginVerify: {path: "/login/verify/"},
    loginNewCode: {path: "/login/verify/get-new-code/"},
    loginCheckId: {path: "/login/check-id/"},
    savAccountStatus: {path: "/savaccount/status/"},
    savAccountStart: {path: "/savaccount/start/"},
    savAccountFinish: {path: "/savaccount/finish/"},
    savAccountLink: {path: "/savaccount/link/"},
    savAccountSignup: {path: "/savaccount/signup/"},
    savAccountUnlink: {path: "/savaccount/unlink/"},
    logout: {path: "/logout/"},
    otpStatus: {path: "/otp/status/"},
    otpEnable: {path: "/otp/enable/"},
    otpDisable: {path: "/otp/disable/"},
    otpDisableVerify: {path: "/otp/disable/verify/"},
    dataGet: {path: "/data/get/"},
    dataInsert: {path: "/data/insert/"},
    dataLastUpdate: {path: "/data/get/last-update/"},
    dataHistory: {path: "/data/get/history/"},
    dataHistoryDownload: {path: "/data/get/history/download/"},
    dataServices: {path: "/data/services/"},
    attachmentUpload: {path: "/attachments/upload/"},
    attachmentGet: {path: "/attachments/get/"},
    attachmentDelete: {path: "/attachments/delete/"},
    attachmentUsage: {path: "/attachments/usage/"},
    passwordEdit: {path: "/password/edit/"},
    passwordEditVerify: {path: "/password/edit/verify/"},
    passwordEditNewCode: {path: "/password/edit/get-new-code/"},
    deleteAccount: {path: "/delete/"},
    deleteVerify: {path: "/delete/verify/"},
    deleteNewCode: {path: "/delete/verify/get-new-code/"},
    sessions: {path: "/sessions/"},
    sessionsRevoke: {path: "/sessions/revoke/"},
    errorLogs: {path: "/error-logs/insert/"},
    telemetry: {path: "/telemetry/insert/"},
    messages: {path: "/messages/", anonymous: true}
};

/**
 * Call an endpoint of the table
 * @param name {string} - the key of API_V2
 * @param body {object} - the request body
 * @returns {Promise<{ok: boolean, status: string, code: number, httpStatus: number, data: any, description: (string|undefined)}>}
 */
async function apiEndpoint(name, body = {}) {
    const endpoint = API_V2[name];
    if (endpoint === undefined) {
        console.error("[api-endpoints.js::apiEndpoint] Unknown endpoint (" + name + ")");
        onError("api-endpoints.js::apiEndpoint", "Unknown endpoint (" + name + ")");
        return apiResult(400, 0, null, "Unknown endpoint (" + name + ")");
    }
    return await apiCall(endpoint["path"], body, {method: endpoint["method"] !== undefined ? endpoint["method"] : "POST", anonymous: endpoint["anonymous"] === true});
}

/* Signup */

async function apiSignup(username, email, password) {
    return await apiEndpoint("signup", {"username": username, "email": email, "password": password});
}

async function apiSignupVerify(email, password, verification_code) {
    return await apiEndpoint("signupVerify", {
        "email": email, "password": password, "verification-code": verification_code
    });
}

async function apiSignupNewCode(email, password) {
    return await apiEndpoint("signupNewCode", {"email": email, "password": password});
}

/* SavAccount */

async function apiSavAccountStatus(login_id, token) {
    return await apiEndpoint("savAccountStatus", {"login-id": login_id, "token": token});
}

/**
 * @param session {{"login-id": string, token: string, email: (string|undefined), password: (string|undefined)}|null} - to
 * link a SavAccount to the account of this session, instead of signing in. The email and the password
 * are needed only when the two accounts have a different email.
 */
async function apiSavAccountStart(lang, session = null) {
    if (session === null) return await apiEndpoint("savAccountStart", {"mode": "login", "lang": lang});
    let body = {"mode": "connect", "lang": lang, "login-id": session["login-id"], "token": session["token"]};
    if (session["email"] && session["password"]) {
        body["email"] = session["email"];
        body["password"] = session["password"];
    }
    return await apiEndpoint("savAccountStart", body);
}

async function apiSavAccountFinish(flow, state, code, iss, session = null) {
    let body = {"flow": flow, "state": state, "code": code, "source": "addon"};
    if (iss !== undefined && iss !== null) body["iss"] = iss;
    if (session !== null) {
        body["login-id"] = session["login-id"];
        body["token"] = session["token"];
    }
    return await apiEndpoint("savAccountFinish", body);
}

async function apiSavAccountUnlink(login_id, token, email) {
    let body = {"login-id": login_id, "token": token};
    if (email) body["email"] = email;
    return await apiEndpoint("savAccountUnlink", body);
}

async function apiSavAccountLink(ticket, password) {
    return await apiEndpoint("savAccountLink", {"ticket": ticket, "password": password, "source": "addon"});
}

async function apiSavAccountSignup(ticket, username, password) {
    return await apiEndpoint("savAccountSignup", {
        "ticket": ticket, "username": username, "password": password, "source": "addon"
    });
}

/* Login */

async function apiLogin(email, password) {
    return await apiEndpoint("login", {"email": email, "password": password});
}

async function apiLoginVerify(login_id, email, password, verification_code) {
    return await apiEndpoint("loginVerify", {
        "login-id": login_id, "email": email, "password": password, "verification-code": verification_code
    });
}

async function apiLoginNewCode(login_id, email, password) {
    return await apiEndpoint("loginNewCode", {"login-id": login_id, "email": email, "password": password});
}

async function apiLoginCheckId(login_id, token) {
    return await apiEndpoint("loginCheckId", {"login-id": login_id, "token": token});
}

/**
 * Log out. The token is mandatory on v2.
 */
async function apiLogout(login_id, token, all_devices = false) {
    return await apiEndpoint("logout", {"login-id": login_id, "token": token, "all-devices": all_devices});
}

/* Two-factor authentication (login only) */

async function apiOtpStatus(login_id, token) {
    return await apiEndpoint("otpStatus", {"login-id": login_id, "token": token});
}

async function apiOtpEnable(login_id, token, password, email) {
    return await apiEndpoint("otpEnable", {
        "login-id": login_id, "token": token, "password": password, "email": email
    });
}

async function apiOtpDisable(login_id, token, password, email) {
    return await apiEndpoint("otpDisable", {
        "login-id": login_id, "token": token, "password": password, "email": email
    });
}

async function apiOtpDisableVerify(login_id, token, password, verification_code, email) {
    return await apiEndpoint("otpDisableVerify", {
        "login-id": login_id,
        "token": token,
        "password": password,
        "verification-code": verification_code,
        "email": email
    });
}

/* Sync */

async function apiDataGet(login_id, token) {
    return await apiEndpoint("dataGet", {"login-id": login_id, "token": token});
}

/**
 * Insert the snapshot. base_revision is omitted when no revision is known yet.
 */
async function apiDataInsert(login_id, token, updated_locally, data_value, base_revision = null) {
    let body = {
        "login-id": login_id, "token": token, "updated-locally": updated_locally, "data": data_value
    };
    if (base_revision !== null && base_revision !== undefined) body["base-revision"] = base_revision;
    return await apiEndpoint("dataInsert", body);
}

/**
 * Last update of the snapshot. The token is mandatory on v2.
 */
async function apiDataLastUpdate(login_id, token) {
    return await apiEndpoint("dataLastUpdate", {"login-id": login_id, "token": token});
}

async function apiDataHistory(login_id, token) {
    return await apiEndpoint("dataHistory", {"login-id": login_id, "token": token});
}

async function apiDataHistoryDownload(login_id, token, id) {
    return await apiEndpoint("dataHistoryDownload", {"login-id": login_id, "token": token, "id": id});
}

/**
 * Inventory of the services of the account: it also carries "history-enabled",
 * the sync history permission of the account (read-only).
 */
async function apiDataServices(login_id, token) {
    return await apiEndpoint("dataServices", {"login-id": login_id, "token": token});
}

/* Attachments (screenshots of the notes, see js/attachments-background.js) */

async function apiAttachmentUpload(login_id, token, id, data) {
    return await apiEndpoint("attachmentUpload", {"login-id": login_id, "token": token, "id": id, "data": data});
}

async function apiAttachmentGet(login_id, token, id) {
    return await apiEndpoint("attachmentGet", {"login-id": login_id, "token": token, "id": id});
}

async function apiAttachmentDelete(login_id, token, ids) {
    return await apiEndpoint("attachmentDelete", {"login-id": login_id, "token": token, "ids": ids});
}

async function apiAttachmentUsage(login_id, token) {
    return await apiEndpoint("attachmentUsage", {"login-id": login_id, "token": token});
}

/* Account */

async function apiPasswordEdit(login_id, token, password, new_password, email) {
    let body = {"login-id": login_id, "token": token, "password": password, "email": email};
    if (new_password !== undefined && new_password !== null && new_password !== "") body["new-password"] = new_password;
    return await apiEndpoint("passwordEdit", body);
}

async function apiPasswordEditVerify(login_id, token, password, new_password, verification_code, email) {
    return await apiEndpoint("passwordEditVerify", {
        "login-id": login_id,
        "token": token,
        "password": password,
        "new-password": new_password,
        "verification-code": verification_code,
        "email": email
    });
}

async function apiPasswordEditNewCode(login_id, token, password, email) {
    return await apiEndpoint("passwordEditNewCode", {
        "login-id": login_id, "token": token, "password": password, "email": email
    });
}

/**
 * Delete the account: v2 takes only the email and the password.
 */
async function apiDeleteAccount(email, password) {
    return await apiEndpoint("deleteAccount", {"email": email, "password": password});
}

async function apiDeleteVerify(email, password, deleting_code) {
    return await apiEndpoint("deleteVerify", {
        "email": email, "password": password, "deleting-code": deleting_code
    });
}

async function apiDeleteNewCode(email, password) {
    return await apiEndpoint("deleteNewCode", {"email": email, "password": password});
}

/* Sessions */

async function apiSessions(login_id, token) {
    return await apiEndpoint("sessions", {"login-id": login_id, "token": token});
}

async function apiSessionsRevoke(login_id, token, target) {
    return await apiEndpoint("sessionsRevoke", {"login-id": login_id, "token": token, "target": target});
}

/* Diagnostics */

async function apiErrorLogs(error_logs) {
    return await apiEndpoint("errorLogs", {"error-logs": error_logs});
}

async function apiTelemetry(telemetry_logs) {
    return await apiEndpoint("telemetry", {"telemetry": telemetry_logs});
}
