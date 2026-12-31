/**
 * Screenshots attached to the notes: the popup and the sidebar.
 *
 * The camera button opens the choice of what to take (visible page, area, element) with the
 * switch "Remember the place on the page" (on every time the popup opens). A click on a
 * thumbnail opens the viewer (show on the page, unlink, delete). The capture itself happens
 * in the background (js/attachments-background.js).
 */

let popupAttachmentsSignature = null;
let popupAnchorResults = {};
let popupAnchorsChecked = {};
let popupActiveTab = null;
let popupPageInjectable = true;
let popupLinkToPage = true;

function isPopupSidebar() {
    return document.documentElement.classList.contains("opened-as-sidebar");
}

/**
 * The url key and the note currently open in the editor
 */
function getPopupCurrentNote() {
    if (typeof currentUrl === "undefined" || !currentUrl[selected_tab]) return null;
    const note = getCurrentNote();
    if (!note) return null;
    return {url: getUrlWithSupportedProtocol(currentUrl[selected_tab], websites_json), note: note, index: current_note_index};
}

function getPopupActiveTab() {
    return browser.tabs.query({active: true, currentWindow: true}).then((tabs) => {
        popupActiveTab = tabs[0] || null;
        return popupActiveTab;
    });
}

function withoutHash(url) {
    return typeof url === "string" ? url.split("#")[0] : "";
}

/**
 * Called by updateActionButtonsLive() (js/script.js) whenever the editor changes
 */
function refreshPopupAttachments(editorVisible) {
    const strip = document.getElementById("attachments-strip");
    const current = editorVisible ? getPopupCurrentNote() : null;
    const attachments = current ? getNoteAttachments(current.note) : [];
    const signature = JSON.stringify([current ? [current.url, current.index] : "", attachments.map((item) => [item.id, !!item.anchor])]);
    if (signature === popupAttachmentsSignature) return;
    popupAttachmentsSignature = signature;
    strip.hidden = current === null;
    renderPopupAttachments(current, attachments);
}

let popupAttachmentsRenderId = 0;

/**
 * Asynchronous: several renders can start almost together (the answer of the
 * capture and the "attachment-added" message, or the editor changing state while
 * the popup opens). Only the newest one is allowed to touch the strip, and it
 * replaces the thumbnails in one go, so they can never appear twice.
 */
async function renderPopupAttachments(current, attachments) {
    const renderId = ++popupAttachmentsRenderId;
    const strip = document.getElementById("attachments-strip");
    if (current === null) {
        strip.replaceChildren();
        return;
    }
    const quota = attachments.length > 0 ? await browser.storage.local.get(ATTACHMENTS_QUOTA_FULL_KEY) : {};
    if (renderId !== popupAttachmentsRenderId) return;

    const items = [];
    const seen = new Set();
    attachments.filter((attachment) => {
        if (seen.has(attachment.id)) return false;
        seen.add(attachment.id);
        return true;
    }).forEach((attachment, index, all) => {
        const label = getString("open-screenshot-label").replace("{{index}}", index + 1);
        const img = uiEl("img", {alt: ""});
        const thumb = uiEl("button", {type: "button", class: "attachment-thumb", "aria-label": label, title: getAttachmentKindLabel(attachment), "data-attachment-id": attachment.id, onclick: () => openAttachmentViewer(current.url, all, index)}, img);
        items.push(thumb);
        loadAttachmentThumb(img, thumb, attachment.id);
    });
    items.push(uiIconButton("camera", getString("screenshot-button-title"), {filled: true, id: "screenshot-button", size: 19, onclick: openScreenshotDialog}));
    if (quota[ATTACHMENTS_QUOTA_FULL_KEY] === true) items.push(uiEl("span", {class: "attachments-notice", text: getString("screenshot-quota-full")}));
    strip.replaceChildren(...items);
    checkPopupAnchors(attachments);
}

async function loadAttachmentThumb(img, thumb, id) {
    const data = await getPopupAttachmentImage(id);
    if (data !== null) img.src = data;
    else {
        thumb.classList.add("attachment-thumb-missing");
        thumb.title = getString("screenshot-only-on-device");
    }
}

async function getPopupAttachmentImage(id) {
    const local = await getAttachmentImage(id);
    if (local !== null) return local;
    const answer = await browser.runtime.sendMessage({from: "attachments", type: "fetch", id: id}).catch(() => null);
    return answer && answer.ok ? answer.data : null;
}

function getAttachmentKindLabel(attachment) {
    return getString("screenshot-kind-" + (["area", "element"].includes(attachment.kind) ? attachment.kind : "visible"));
}

/**
 * Mark the linked elements which aren't on the current page anymore (only the
 * screenshots taken on this very page can be checked)
 */
async function checkPopupAnchors(attachments) {
    const tab = await getPopupActiveTab();
    if (!tab) return;
    const items = attachments.filter((item) => item.anchor && withoutHash(item.page) === withoutHash(tab.url) && popupAnchorsChecked[item.id] !== tab.url)
        .map((item) => ({id: item.id, anchor: item.anchor}));
    if (items.length === 0) {
        applyPopupAnchorResults();
        return;
    }
    const answer = await browser.runtime.sendMessage({from: "attachments", type: "check", tabId: tab.id, items: items}).catch(() => null);
    if (answer && answer.ok) {
        items.forEach((item, index) => {
            popupAnchorResults[item.id] = answer.results[index] === true;
            popupAnchorsChecked[item.id] = tab.url;
        });
    }
    applyPopupAnchorResults();
}

function applyPopupAnchorResults() {
    document.querySelectorAll("#attachments-strip .attachment-thumb").forEach((thumb) => {
        const missing = popupAnchorResults[thumb.dataset.attachmentId] === false;
        thumb.classList.toggle("attachment-thumb-element-missing", missing);
        if (missing) thumb.title = getString("screenshot-element-missing");
    });
}

/* What to take */

/**
 * On the pages of the browser and of the extensions no script can run: the area is then chosen
 * on the screenshot (in the popup), no element can be picked and nothing can be linked
 */
async function openScreenshotDialog() {
    if (getPopupCurrentNote() === null) return;
    const tab = await getPopupActiveTab();
    if (!tab) return;
    const answer = await browser.runtime.sendMessage({from: "attachments", type: "probe", tabId: tab.id}).catch(() => null);
    popupPageInjectable = !answer || answer.injectable !== false;
    showScreenshotDialog();
}

function showScreenshotDialog(message = null) {
    const row = (mode) => uiEl("button", {
        type: "button", class: "nf-row", disabled: mode === "element" && !popupPageInjectable, onclick: () => {
            const permission = askScreenshotPermission();
            dialog.close();
            startPopupScreenshot(mode, permission);
        }
    }, uiEl("span", {}, getString("screenshot-" + mode), uiEl("small", {text: getString("screenshot-" + mode + "-detail")})), uiIcon("next", 16));
    const link = uiToggle(getString("screenshot-link-toggle"), popupLinkToPage, (on) => popupLinkToPage = on);
    const dialog = uiDialog({
        title: getString("add-screenshot-title"), width: 440, body: [
            message,
            uiEl("div", {class: "nf-rows"}, ["visible", "area", "element"].map(row)),
            popupPageInjectable
                ? uiEl("div", {class: "nf-rows"}, uiEl("div", {class: "nf-row"}, uiEl("span", {}, getString("screenshot-link-toggle"), uiEl("small", {text: getString("screenshot-link-detail")})), link))
                : uiEl("p", {text: getString("screenshot-element-unavailable")})
        ].filter((item) => item !== null),
        actions: [{label: getString("cancel-button")}]
    });
    return dialog;
}

/**
 * From the sidebar there is no "activeTab": the access to the websites is needed. It must be asked
 * directly in the click.
 */
function askScreenshotPermission() {
    return isPopupSidebar() ? requestPagePermission(popupActiveTab ? popupActiveTab.url : undefined) : Promise.resolve(true);
}

function showScreenshotError(error) {
    const known = ["permission", "restricted", "too-many", "note-missing"].includes(error);
    showScreenshotDialog(uiNotice({
        kind: "danger", text: getString(known ? "screenshot-error-" + error : "screenshot-failed"),
        action: error === "permission" ? {label: getString("screenshot-grant-permission"), onclick: () => requestPagePermission(popupActiveTab ? popupActiveTab.url : undefined)} : null
    }));
}

/**
 * The note must have its id saved: the background finds it by id, also after
 * the notes have changed in the meantime
 */
async function ensurePopupNoteId(url, index) {
    const result = await sync_local.get("websites");
    const websites = result["websites"] || {};
    migrateWebsites(websites);
    const entry = websites[url];
    if (!entry || !Array.isArray(entry["all-notes"]) || !entry["all-notes"][index]) return null;
    if (!entry["all-notes"][index]["note-id"]) {
        ensureNoteIds({[url]: entry});
        await sync_local.set({"websites": websites});
    }
    websites_json = websites;
    return entry["all-notes"][index]["note-id"];
}

function getPickerStrings() {
    //on a touch screen the keys after the first " · " don't exist
    const forDevice = (text) => IS_SAFARI_TOUCH ? text.split(" · ")[0] : text;
    return {
        area: forDevice(getString("screenshot-picker-area")),
        element: forDevice(getString("screenshot-picker-element")),
        cancel: getString("cancel-button"),
        saved: getString("screenshot-saved"),
        failed: getString("screenshot-failed")
    };
}

async function startPopupScreenshot(mode, permission) {
    if (!(await permission)) {
        showScreenshotError("permission");
        return;
    }
    await saveQueue;
    const current = getPopupCurrentNote();
    const tab = await getPopupActiveTab();
    const noteId = current ? await ensurePopupNoteId(current.url, current.index) : null;
    if (!tab || !noteId) {
        showScreenshotError("note-missing");
        return;
    }
    if (mode === "area" && !popupPageInjectable) {
        await startPopupCrop(current.url, noteId, tab);
        return;
    }
    if (mode !== "visible") showPopupMessage("screenshot", {icon: "camera", text: getString("screenshot-select-on-page")});
    const link = popupLinkToPage && popupPageInjectable;
    const answer = await browser.runtime.sendMessage({
        from: "attachments", type: "capture", mode: mode, link: link, url: current.url, noteId: noteId,
        tabId: tab.id, windowId: tab.windowId, pageUrl: tab.url, strings: getPickerStrings()
    }).catch(() => null);
    if (mode === "visible" || !answer || !answer.ok) hidePopupMessage("screenshot");

    if (answer && !answer.ok && answer.error === "restricted" && mode !== "visible") {
        //the page doesn't accept scripts after all
        popupPageInjectable = false;
        if (mode === "area") await startPopupCrop(current.url, noteId, tab);
        else showScreenshotError("restricted");
        return;
    }
    if (!answer || !answer.ok) {
        showScreenshotError(answer ? answer.error : "internal");
        return;
    }
    sendTelemetry("screenshot-" + mode + (link ? "-linked" : ""), "popup-attachments.js");
    if (mode === "visible") await reloadPopupNotes();
    //the choice happens on the page: the popup would close anyway at the first click
    else if (!isPopupSidebar()) window.close();
}

async function reloadPopupNotes() {
    popupAttachmentsSignature = null;
    hidePopupMessage("screenshot");
    await refreshFromStorage();
}

/* Area chosen on the screenshot */

async function startPopupCrop(url, noteId, tab) {
    const shot = await browser.runtime.sendMessage({from: "attachments", type: "capture-raw", windowId: tab.windowId}).catch(() => null);
    if (!shot || !shot.ok) {
        showScreenshotError(shot ? shot.error : "internal");
        return;
    }
    let start = null;
    let chosen = null;
    const img = uiEl("img", {alt: "", src: shot.data, draggable: "false"});
    const box = uiEl("div", {class: "screenshot-crop-box", hidden: true});
    const point = (e) => {
        const r = img.getBoundingClientRect();
        return {x: Math.max(0, Math.min(r.width, e.clientX - r.left)), y: Math.max(0, Math.min(r.height, e.clientY - r.top))};
    };
    const draw = (a, b) => {
        const rect = {x: Math.min(a.x, b.x), y: Math.min(a.y, b.y), w: Math.abs(a.x - b.x), h: Math.abs(a.y - b.y)};
        box.style.left = rect.x + "px";
        box.style.top = rect.y + "px";
        box.style.width = rect.w + "px";
        box.style.height = rect.h + "px";
        box.hidden = false;
        return rect;
    };
    img.addEventListener("pointerdown", (e) => {
        e.preventDefault();
        img.setPointerCapture(e.pointerId);
        start = point(e);
        draw(start, start);
    });
    img.addEventListener("pointermove", (e) => {
        if (start) draw(start, point(e));
    });
    img.addEventListener("pointerup", (e) => {
        if (!start) return;
        const rect = draw(start, point(e));
        start = null;
        //from the size on the screen to the pixels of the image
        const ratio = img.naturalWidth / img.getBoundingClientRect().width;
        chosen = rect.w >= 4 && rect.h >= 4 ? {x: rect.x * ratio, y: rect.y * ratio, w: rect.w * ratio, h: rect.h * ratio} : null;
        box.hidden = chosen === null;
        dialog.buttons[1].disabled = chosen === null;
    });
    const dialog = uiDialog({
        title: getString("screenshot-area"), width: 520,
        body: [getString("screenshot-crop-hint"), uiEl("div", {class: "screenshot-crop-stage"}, img, box)],
        actions: [{label: getString("cancel-button")}, {label: getString("screenshot-crop-confirm"), kind: "", disabled: true, onclick: async (opened, button) => {
            button.disabled = true;
            const answer = await browser.runtime.sendMessage({
                from: "attachments", type: "attach-crop", url: url, noteId: noteId, pageUrl: tab.url,
                data: shot.data, rect: chosen, imageWidth: img.naturalWidth
            }).catch(() => null);
            opened.close();
            if (answer && answer.ok) {
                sendTelemetry("screenshot-area-on-screenshot", "popup-attachments.js");
                await reloadPopupNotes();
            } else showScreenshotError(answer ? answer.error : "internal");
        }}]
    });
}

/* Viewer */

function openAttachmentViewer(url, attachments, first) {
    let index = first;
    const root = uiEl("div", {class: "screenshot-viewer"});
    const dialog = uiDialog({title: "", width: 780, body: [root], back: () => dialog.close()});
    const title = dialog.element.querySelector("h2");
    const show = async () => {
        const attachment = attachments[index];
        title.textContent = getString("screenshot-count-text").replace("{{index}}", index + 1).replace("{{count}}", attachments.length);
        const info = [getAttachmentKindLabel(attachment)];
        if (attachment.created) info.push(datetimeToDisplay(attachment.created));
        const img = uiEl("img", {alt: info.join(", ")});
        const warning = uiEl("p", {hidden: true});
        const move = (step) => {
            index += step;
            show();
        };
        root.replaceChildren(
            uiEl("div", {class: "screenshot-viewer-head"}, uiEl("span", {text: info.join(", ")}),
                attachments.length > 1 ? uiIconButton("back", getString("previous-label"), {filled: true, disabled: index === 0, onclick: () => move(-1)}) : null,
                attachments.length > 1 ? uiIconButton("next", getString("next-label"), {filled: true, disabled: index === attachments.length - 1, onclick: () => move(1)}) : null),
            uiEl("div", {class: "screenshot-picture"}, img), warning,
            ...(attachment.anchor ? [uiButton(getString("screenshot-show-on-page"), {kind: "", icon: "eye", onclick: () => showPopupAttachmentOnPage(attachment)})] : []),
            uiEl("div", {class: "screenshot-actions"},
                attachment.anchor ? uiButton(getString("screenshot-unlink"), {icon: "link", onclick: () => changePopupAttachment(url, attachment.id, "unlink").then(() => dialog.close())}) : null,
                uiButton(getString("screenshot-delete"), {kind: "danger-soft", icon: "trash", onclick: () => deletePopupAttachment(url, attachment.id, dialog)})),
            ...(attachment.anchor ? [uiEl("small", {class: "ui-muted", text: getString("screenshot-unlink-detail")})] : []));
        const data = await getPopupAttachmentImage(attachment.id);
        if (attachments[index] !== attachment) return;
        if (data !== null) img.src = data;
        else img.hidden = true;
        warning.textContent = data === null ? getString("screenshot-only-on-device") : (popupAnchorResults[attachment.id] === false ? getString("screenshot-element-missing") : "");
        warning.hidden = warning.textContent === "";
    };
    show();
}

async function deletePopupAttachment(url, id, viewer) {
    if (!isSettingOn(settings_json, "disable-confirmation-popup", false)) {
        const answer = await uiConfirm({title: getString("screenshot-delete-confirmation"), body: getString("screenshot-delete-text"), confirm: getString("screenshot-delete"), danger: true});
        if (answer !== "confirm") return;
    }
    viewer.close();
    await changePopupAttachment(url, id, "delete");
}

async function showPopupAttachmentOnPage(attachment) {
    const samePage = popupActiveTab && withoutHash(popupActiveTab.url) === withoutHash(attachment.page);
    //on another page a new tab is opened: the access to the websites is needed to highlight there
    if (!samePage && !(await requestPagePermission(attachment.page))) return;
    const answer = await browser.runtime.sendMessage({
        from: "attachments", type: "show", id: attachment.id, anchor: attachment.anchor,
        tabId: samePage ? popupActiveTab.id : null, pageUrl: attachment.page,
        strings: {missing: getString("screenshot-element-missing")}
    }).catch(() => null);
    if (answer && answer.ok) {
        popupAnchorResults[attachment.id] = answer.found;
        applyPopupAnchorResults();
        if (!isPopupSidebar()) window.close();
    }
}

/**
 * Remove the screenshot from the note (and its image), or only its link to the page
 */
async function changePopupAttachment(url, attachmentId, action) {
    await queueSave(async () => {
        const websites = await readWebsites();
        const notes = websites[url] && Array.isArray(websites[url]["all-notes"]) ? websites[url]["all-notes"] : [];
        const target = notes.find((item) => getNoteAttachments(item).some((attachment) => attachment.id === attachmentId));
        if (!target) return;
        if (action === "delete") {
            target["attachments"] = getNoteAttachments(target).filter((attachment) => attachment.id !== attachmentId);
        } else {
            target["attachments"] = getNoteAttachments(target).map((attachment) => {
                if (attachment.id !== attachmentId) return attachment;
                const copy = Object.assign({}, attachment);
                delete copy.anchor;
                return copy;
            });
        }
        target["last-update"] = getDate();
        await writeWebsites(websites);
        if (action === "delete") await deleteAttachmentImages([attachmentId]);
        sendTelemetry("screenshot-" + action, "popup-attachments.js");
    });
    await reloadPopupNotes();
}

//a screenshot chosen on the page while the sidebar is open
browser.runtime.onMessage.addListener((message) => {
    if (message && message["attachment-added"]) reloadPopupNotes();
});
