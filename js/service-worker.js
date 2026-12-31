/**
 * The background of the add-on. Until the 5.1 this file had another name: with the same one, a
 * browser updated while it was closed could go on with the worker of the old version.
 */
try {
    // background.js is the last one: it starts at once, and it uses what the others define
    importScripts("platform.js", "languages.js", "error-logs.js", "api/api-client.js", "api/api-endpoints.js", "note-identity.js", "attachments.js", "sync-service.js", "sticky-notes-background.js", "attachments-background.js", "api-service.js", "background.js");
} catch (e) {
    console.error("Error import service workers: ", e);
}
