/**
 * The two lists which wait on this device before they are sent: the errors ("error-logs") and the statistics
 * ("telemetry"). The background and the pages of the add-on use this same file.
 */

//different errors: the same one again only increases its number
const MAX_ERROR_LOGS = 200;
const MAX_TELEMETRY = 500;
//what the server accepts in a request: with one more it refuses all of them
const MAX_RECORDS_PER_REQUEST = 100;

//part of the normal use, they don't say anything about a defect: no network, and pages which can't be read
const EXPECTED_ERRORS = [
    /NetworkError when attempting to fetch|Failed to fetch|^Load failed$/,
    /Missing host permission|Cannot access contents of|must request permission to access|cannot be scripted/,
    /No tab with id|Invalid tab ID/,
    //the same ones, as Safari says them
    /does not have access to this tab|permissions for the current website are required|Tab not found/i
];

/**
 * A message to the pages of the add-on when none of them is open, or when the last one was closed before the answer
 */
function isNobodyListening(error) {
    return /Receiving end does not exist|message (port|channel)( is)? closed|went out of scope|destroyed before query/.test(String(error && error.message));
}

let recordsQueue = Promise.resolve();

/**
 * One change of the lists at a time, also between the background and the pages: otherwise two errors at the same
 * moment, or one during the sending, would overwrite each other
 */
function queueRecords(operation) {
    recordsQueue = recordsQueue.catch(() => {
    }).then(async () => {
        let started = false;
        const run = () => {
            started = true;
            return operation();
        };
        try {
            return await navigator.locks.request("notefox-records", run);
        } catch (e) {
            //without locks the queue of this page is what there is
            if (started) throw e;
            return await run();
        }
    });
    return recordsQueue;
}

/**
 * Only the website is recorded, and only when it is a real one: never the full address of a page,
 * which may say what somebody was reading.
 */
function sanitizeErrorUrl(url) {
    if (IS_SAFARI || typeof url !== "string" || !/^https?:\/\//.test(url) || url.startsWith("https://addons.mozilla.org")) return ""; //nothing at all in Safari
    try {
        return new URL(url).origin;
    } catch (e) {
        return "";
    }
}

function sanitizeErrorText(text) {
    return String(text).replace(/https?:\/\/[^\s"'<>]+/g, (url) => sanitizeErrorUrl(url) || "(address)");
}

/**
 * A date the server accepts: the ones in the future are refused, with everything which is sent together with them
 */
function getRecordDate(date) {
    const time = typeof date === "string" ? new Date(date.trim().replace(" ", "T")).getTime() : NaN;
    return time > 0 && time <= Date.now() ? date : getDate();
}

/**
 * An error as it's saved and sent, also when it comes from an older version. The server refuses an empty text
 */
function normalizeErrorLog(log) {
    const text = log["error"] !== undefined && log["error"] !== null ? log["error"] : log["text"];
    const version = log["notefox-version"] || (log["notefox"] && log["notefox"]["version"]);
    const result = {
        "datetime": getRecordDate(log["datetime"]),
        "context": String(log["context"] || "?").trim().slice(0, 200) || "?",
        "error": sanitizeErrorText(typeof text === "object" ? JSON.stringify(text) : text).trim().slice(0, 2000) || "?",
        "url": sanitizeErrorUrl(log["url"]),
        "notefox-version": String(version || "?").slice(0, 20),
        "count": Math.max(1, Math.floor(Number(log["count"])) || 1)
    };
    if (log["last-datetime"] !== undefined) result["last-datetime"] = getRecordDate(log["last-datetime"]);
    if (typeof log["anonymous-userid"] === "string") result["anonymous-userid"] = log["anonymous-userid"].slice(0, 50);
    return result;
}

/**
 * Until the 5.1 this one was saved every five minutes when no page of Notefox was open: it isn't an error
 */
function isUselessErrorLog(log) {
    return log["context"] === "background.js::syncUpdateFromServer" && log["error"] === "{}";
}

function getErrorLogKey(log) {
    return JSON.stringify([log["context"], log["error"], log["url"], log["notefox-version"]]);
}

/**
 * @returns {Array} - the same list with this error. The last one which happened is always at the end
 */
function addErrorLog(logs, log) {
    const key = getErrorLogKey(log);
    const known = logs.find((other) => getErrorLogKey(other) === key);
    if (known === undefined) return logs.concat([log]);
    return logs.filter((other) => other !== known).concat([Object.assign({}, known, {
        "count": known["count"] + log["count"], "last-datetime": log["last-datetime"] || log["datetime"]
    })]);
}

/**
 * An event of the statistics as the server accepts it, or null when something it needs isn't there
 */
function normalizeTelemetry(event) {
    const result = Object.assign({}, event, {"client-datetime": getRecordDate(event["client-datetime"]), "url": sanitizeErrorUrl(event["url"]) || null});
    const sizes = {"anonymous-userid": 50, "language": 20, "action": 500, "browser": 20, "notefox-version": 20, "context": 500, "browser-version": 20, "os": 20, "other": 2000};
    for (const field in sizes) if (typeof result[field] === "string") result[field] = result[field].slice(0, sizes[field]);
    return ["anonymous-userid", "language", "action", "browser", "notefox-version"].some((field) => typeof result[field] !== "string" || result[field].trim() === "") ? null : result;
}

/**
 * @param list {string} - "error-logs" or "telemetry"
 * @returns {Promise<Array>} - always in the form of this version
 */
async function readRecords(list) {
    const saved = (await browser.storage.local.get(list))[list];
    const records = (Array.isArray(saved) ? saved : []).filter((record) => record !== null && typeof record === "object");
    if (list === "telemetry") return records.map(normalizeTelemetry).filter((event) => event !== null);
    return records.filter((log) => !isUselessErrorLog(log)).map(normalizeErrorLog).reduce(addErrorLog, []);
}

function clearRecords(list) {
    return queueRecords(() => browser.storage.local.set({[list]: []}));
}

/**
 * The list of an older version, once: without the useless ones, and with the same ones together
 */
function updateErrorLogs() {
    return queueRecords(async () => {
        const saved = (await browser.storage.local.get("error-logs"))["error-logs"];
        if (!Array.isArray(saved) || saved.every((log) => log && log["count"] !== undefined)) return;
        await browser.storage.local.set({"error-logs": await readRecords("error-logs")});
    });
}

/**
 * What has been sent isn't there any more. What was added in the meantime is still there: also an error which
 * was already in the list and happened again
 */
function removeSentRecords(list, sent) {
    return queueRecords(async () => {
        const getKey = list === "telemetry" ? JSON.stringify : getErrorLogKey;
        const left = new Map();
        for (const record of sent) left.set(getKey(record), (left.get(getKey(record)) || 0) + (record["count"] || 1));
        const records = (await readRecords(list)).map((record) => {
            const known = left.get(getKey(record)) || 0;
            if (known === 0) return record;
            const count = record["count"] || 1;
            left.set(getKey(record), Math.max(0, known - count));
            if (count <= known) return null;
            const after = Object.assign({}, record, {"datetime": record["last-datetime"] || record["datetime"], "count": count - known});
            delete after["last-datetime"];
            return after;
        }).filter((record) => record !== null);
        await browser.storage.local.set({[list]: records});
    });
}

/**
 * Who sends, without saying who it is
 */
async function getAnonymousUserId() {
    const saved = (await browser.storage.sync.get("anonymous-userid"))["anonymous-userid"];
    if (saved !== undefined) return saved;
    const created = generateSecureUUID();
    await browser.storage.sync.set({"anonymous-userid": created});
    return created;
}

/**
 * Use this function to capture errors and save on the local storage (to be used as logs)
 * @param context {string} - context of the error (where it happened) || use format "file::function[::line]"
 * @param text {string} - text to be saved as error || it's automatically saved also the date and time
 * @param url {string} - url of the page where the error happened (if applicable)
 */
function onError(context, text, url = undefined) {
    try {
        if (EXPECTED_ERRORS.some((expected) => expected.test(String(text)))) return;
        const log = normalizeErrorLog({
            "datetime": getDate(), "context": context, "error": text, "url": url, "notefox-version": browser.runtime.getManifest().version
        });
        queueRecords(async () => {
            log["anonymous-userid"] = await getAnonymousUserId();
            await browser.storage.local.set({"error-logs": addErrorLog(await readRecords("error-logs"), log).slice(-MAX_ERROR_LOGS)});
        }).catch(() => {
        });
    } catch (e) {
        // never let error logging throw
    }
}

/**
 * An event of the statistics: only who has chosen to send them arrives here (see onTelemetry())
 */
function saveTelemetry(event) {
    return queueRecords(async () => {
        await browser.storage.local.set({"telemetry": (await readRecords("telemetry")).concat([event]).slice(-MAX_TELEMETRY)});
    });
}
