/**
 * The screenshots of a note, shown in the same way in the popup and in "All notes": the
 * thumbnails and the viewer (show on the page, unlink, delete).
 */

function getAttachmentKindLabel(attachment) {
    return getString("screenshot-kind-" + (["area", "element"].includes(attachment.kind) ? attachment.kind : "visible"));
}

/**
 * The image is on this device or, if it comes from another one, on the server
 */
async function getAttachmentPicture(id) {
    const local = await getAttachmentImage(id);
    if (local !== null) return local;
    const answer = await browser.runtime.sendMessage({from: "attachments", type: "fetch", id: id}).catch(() => null);
    return answer && answer.ok ? answer.data : null;
}

/**
 * @param onopen {function(Object[], number)} - the screenshots and the one to open
 */
function createAttachmentThumbs(attachments, onopen) {
    const seen = new Set();
    return attachments.filter((attachment) => {
        if (seen.has(attachment.id)) return false;
        seen.add(attachment.id);
        return true;
    }).map((attachment, index, all) => {
        const img = uiEl("img", {alt: ""});
        const thumb = uiEl("button", {
            type: "button", class: "attachment-thumb", "aria-label": getString("open-screenshot-label").replace("{{index}}", index + 1),
            title: getAttachmentKindLabel(attachment), "data-attachment-id": attachment.id, onclick: () => onopen(all, index)
        }, img, attachment.anchor ? uiEl("span", {class: "attachment-thumb-linked"}, uiIcon("link", 10)) : null);
        getAttachmentPicture(attachment.id).then((data) => {
            if (data !== null) {
                img.src = data;
                return;
            }
            thumb.classList.add("attachment-thumb-missing");
            thumb.title = getString("screenshot-only-on-device");
        });
        return thumb;
    });
}

/**
 * @param options.onshow {function(Object)} - show the place of the screenshot on the page
 * @param options.onchange {function(string, string)} - the id of the screenshot, "unlink" or "delete"
 * @param options.isMissing {function(string): boolean} - its element isn't on the page any more
 * @param options.confirmDelete {boolean}
 */
function openAttachmentViewer(attachments, first, options) {
    let index = first;
    const root = uiEl("div", {class: "screenshot-viewer"});
    const dialog = uiDialog({title: "", width: 780, body: [root]});
    const title = dialog.element.querySelector("h2");
    const remove = async (id) => {
        if (options.confirmDelete) {
            const answer = await uiConfirm({title: getString("screenshot-delete-confirmation"), body: getString("screenshot-delete-text"), confirm: getString("screenshot-delete"), danger: true});
            if (answer !== "confirm") return;
        }
        dialog.close();
        options.onchange(id, "delete");
    };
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
            uiEl("div", {class: "screenshot-actions"},
                attachment.anchor ? uiButton(getString("screenshot-show-on-page"), {kind: "", icon: "eye", class: "screenshot-show", onclick: () => options.onshow(attachment)}) : null,
                attachment.anchor ? uiButton(getString("screenshot-unlink"), {icon: "link", onclick: () => {
                    dialog.close();
                    options.onchange(attachment.id, "unlink");
                }}) : null,
                uiButton(getString("screenshot-delete"), {kind: "danger-soft", icon: "trash", onclick: () => remove(attachment.id)})),
            ...(attachment.anchor ? [uiEl("small", {class: "ui-muted", text: getString("screenshot-unlink-detail")})] : []));
        const data = await getAttachmentPicture(attachment.id);
        if (attachments[index] !== attachment) return;
        if (data !== null) img.src = data;
        else img.hidden = true;
        const missing = options.isMissing && options.isMissing(attachment.id);
        warning.textContent = data === null ? getString("screenshot-only-on-device") : (missing ? getString("screenshot-element-missing") : "");
        warning.hidden = warning.textContent === "";
    };
    show();
}

/**
 * Remove the screenshot from the note (and its image), or only its link to the page
 * @param action {string} - "delete" or "unlink"
 */
async function changeNoteAttachment(store, item, attachmentId, action) {
    await changeNotes(store, [item], (note) => {
        note["attachments"] = getNoteAttachments(note).filter((attachment) => action !== "delete" || attachment.id !== attachmentId).map((attachment) => {
            if (attachment.id !== attachmentId) return attachment;
            const copy = Object.assign({}, attachment);
            delete copy.anchor;
            return copy;
        });
    });
    if (action === "delete") await deleteAttachmentImages([attachmentId]);
}
