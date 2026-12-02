try {
    // same load order as the Firefox manifest background.scripts (5.1)
    importScripts("api/api-client.js", "api/api-endpoints.js", "note-identity.js", "attachments.js", "sync-service.js", "background.js", "attachments-background.js", "api-service.js");
} catch (e) {
    console.error("Error import service workers: ", e);
}
