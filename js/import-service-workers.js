try {
    // background.js is the last one: it starts at once, and Safari can run its answers before the scripts after it are loaded
    importScripts("platform.js", "languages.js", "error-logs.js", "api/api-client.js", "api/api-endpoints.js", "note-identity.js", "attachments.js", "sync-service.js", "sticky-notes-background.js", "attachments-background.js", "api-service.js", "background.js");
} catch (e) {
    console.error("Error import service workers: ", e);
}
