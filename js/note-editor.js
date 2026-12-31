/**
 * The editor of a note, the same one in the popup and in "All notes": the bar with the
 * formats, undo and redo, paste, links and keyboard shortcuts.
 * What the formats do to the text is in js/note-html.js
 */

const NOTE_EDITOR_HISTORY_MAX = 200;
//while typing, the changes made in this time are undone together
const NOTE_EDITOR_TYPING_TIME = 800;

function isSettingOn(settings, name, fallback) {
    const value = settings[name];
    if (value === undefined) return fallback;
    return value === true || value === "yes";
}

/**
 * @param element {HTMLElement} - the contenteditable element
 * @param options.bar {HTMLElement} - where the buttons go
 * @param options.settings {function(): Object}
 * @param options.onchange {function()} - called after every change of the text
 * @param options.onspellcheck {function(boolean)} - called when the spell checker is switched
 * @param options.telemetry {function(string)}
 * @param options.wide {boolean} - true to show links and lists in the bar and not in the menu
 */
function createNoteEditor(element, options) {
    let history = [];
    let position = 0;
    let lastTyping = 0;
    let composing = false;
    let buttons = {};
    const telemetry = options.telemetry || (() => {});
    const settings = () => options.settings() || {};

    /* ---------- History ---------- */

    const getCaret = () => {
        const range = getNoteSelectionRange(element);
        if (range === null) return null;
        const offset = (node, index) => {
            const before = document.createRange();
            before.selectNodeContents(element);
            before.setEnd(node, index);
            return before.toString().length;
        };
        return [offset(range.startContainer, range.startOffset), offset(range.endContainer, range.endOffset)];
    };

    const setCaret = (caret) => {
        element.focus();
        if (caret === null) return;
        const range = document.createRange();
        const walker = document.createTreeWalker(element, NodeFilter.SHOW_TEXT);
        let count = 0;
        let started = false;
        //when the text is shorter than the position, its end
        range.selectNodeContents(element);
        const end = [range.endContainer, range.endOffset];
        range.collapse(false);
        while (walker.nextNode()) {
            const text = walker.currentNode;
            if (!started && count + text.length >= caret[0]) {
                range.setStart(text, caret[0] - count);
                range.setEnd(...end);
                started = true;
            }
            if (started && count + text.length >= caret[1]) {
                range.setEnd(text, caret[1] - count);
                break;
            }
            count += text.length;
        }
        const selection = window.getSelection();
        selection.removeAllRanges();
        selection.addRange(range);
    };

    const resetHistory = () => {
        history = [{html: element.innerHTML, caret: null}];
        position = 0;
        lastTyping = 0;
    };

    const record = (typing = false) => {
        const html = element.innerHTML;
        if (history[position] !== undefined && history[position].html === html) return;
        const now = Date.now();
        const join = typing && position > 0 && position === history.length - 1 && now - lastTyping < NOTE_EDITOR_TYPING_TIME;
        history.length = position + 1;
        if (join) history[position] = {html: html, caret: getCaret()};
        else {
            history.push({html: html, caret: getCaret()});
            if (history.length > NOTE_EDITOR_HISTORY_MAX) history.shift();
            position = history.length - 1;
        }
        lastTyping = typing ? now : 0;
    };

    const changed = (typing = false) => {
        tidyNoteElement(element);
        record(typing);
        refresh();
        options.onchange();
    };

    const goTo = (index) => {
        if (history[index] === undefined) return;
        position = index;
        lastTyping = 0;
        element.innerHTML = cleanNoteHtml(history[position].html);
        //the same text written in another way isn't a new change
        history[position].html = element.innerHTML;
        setCaret(history[position].caret);
        refresh();
        options.onchange();
    };
    const undo = () => goTo(position - 1);
    const redo = () => goTo(position + 1);

    /* ---------- Formats ---------- */

    const command = (name) => {
        element.focus();
        document.execCommand("styleWithCSS", false, false);
        document.execCommand(name, false);
        changed();
    };
    const tag = (name) => {
        element.focus();
        if (toggleNoteTag(element, name)) changed();
        else refresh();
    };
    const colour = (name) => {
        element.focus();
        if (setNoteTextColour(element, name)) changed();
        else refresh();
    };
    const heading = (name) => {
        element.focus();
        toggleNoteHeading(element, name);
        changed();
    };

    const clearFormatting = () => {
        element.focus();
        const range = getNoteSelectionRange(element);
        if (range === null) return;
        if (range.collapsed) {
            //without a selection the whole paragraph is cleaned
            const block = getNoteTextElement(range.startContainer, element, (node) => /^(H[1-6]|LI|P|DIV|BLOCKQUOTE)$/.test(node.tagName));
            const link = getNoteTextElement(range.startContainer, element, (node) => node.tagName === "A");
            range.selectNodeContents(link || block || element);
        }
        const lines = window.getSelection().toString();
        document.execCommand("insertText", false, lines);
        changed();
    };

    const switchSpellcheck = () => {
        const on = !isSettingOn(settings(), "spellcheck-detection", false);
        setSpellcheck(on);
        if (options.onspellcheck) options.onspellcheck(on);
        element.focus();
    };
    const setSpellcheck = (on) => {
        element.spellcheck = on;
        //the browsers check again only what is in focus
        if (document.activeElement === element) {
            const caret = getCaret();
            element.blur();
            setCaret(caret);
        }
    };

    /* ---------- Links ---------- */

    const openLinkDialog = () => {
        const range = getNoteSelectionRange(element);
        const link = range === null ? null : getNoteTextElement(range.startContainer, element, (node) => node.tagName === "A");
        const selected = range === null ? "" : range.toString();
        const caret = getCaret();
        const text = uiField({label: getString("link-text-to-display-label"), value: link !== null ? link.textContent : selected});
        const address = uiField({
            label: getString("link-url-label"), placeholder: "https://", inputmode: "url",
            value: link !== null ? link.getAttribute("href") : (isValidURL(selected.trim()) ? selected.trim() : "")
        });
        const submit = (dialog) => {
            let href = address.input.value.trim();
            if (href === "") {
                address.setError(getString("link-empty-error"));
                address.input.focus();
                return;
            }
            if (!/^[a-z][a-z0-9+.-]*:/i.test(href)) href = "https://" + href;
            if (!isSafeNoteUrl(href, "href")) {
                address.setError(getString("link-not-valid-error"));
                return;
            }
            dialog.close();
            setCaret(caret);
            const label = text.input.value.trim() || href;
            if (link !== null) {
                link.setAttribute("href", href);
                if (link.textContent !== label) link.textContent = label;
            } else {
                const anchor = uiEl("a", {href: href, text: label});
                document.execCommand("insertHTML", false, anchor.outerHTML);
            }
            changed();
        };
        const remove = (dialog) => {
            dialog.close();
            link.replaceWith(...link.childNodes);
            changed();
        };
        const dialog = uiDialog({
            title: getString(link !== null ? "edit-link-title" : "insert-link-title"), width: 440, body: [text, address], focus: text.input.value === "" ? text.input : address.input,
            first: link !== null ? {label: getString("delete-link-button"), kind: "plain", onclick: remove} : null,
            actions: [{label: getString("cancel-button")}, {label: getString(link !== null ? "save-button" : "insert-link-button"), kind: "", onclick: submit}],
            onclose: () => element.focus()
        });
        dialog.element.addEventListener("keydown", (event) => {
            if (event.key === "Enter" && event.target.tagName === "INPUT") {
                event.preventDefault();
                submit(dialog);
            }
        });
    };

    /* ---------- The bar ---------- */

    const actions = {
        "undo": {label: "label-title-undo", icon: "undo", run: undo},
        "redo": {label: "label-title-redo", icon: "redo", run: redo},
        "bold": {label: "label-title-bold", icon: "bold", run: () => command("bold")},
        "italic": {label: "label-title-italic", icon: "italic", run: () => command("italic")},
        "underline": {label: "label-title-underline", icon: "underline", run: () => command("underline")},
        "strikethrough": {label: "label-title-strikethrough", icon: "strikethrough", run: () => command("strikethrough")},
        "highlighter": {label: "label-title-highlight", icon: "highlighter", run: () => tag("mark"), format: "mark"},
        "link": {label: "link-menu-label", icon: "link", run: openLinkDialog, format: "a"},
        "ul-list": {label: "label-title-ul-list", icon: "ul-list", run: () => command("insertUnorderedList"), format: "ul"},
        "ol-list": {label: "label-title-numbered-list", icon: "ol-list", run: () => command("insertOrderedList"), format: "ol"},
        "code-block": {label: "label-title-code-block", icon: "code-block", run: () => tag("code"), format: "code"},
        "subscript": {label: "label-title-subscript", icon: "subscript", run: () => command("subscript"), format: "sub"},
        "superscript": {label: "label-title-superscript", icon: "superscript", run: () => command("superscript"), format: "sup"},
        "small": {label: "label-title-small", icon: "small", run: () => tag("small"), format: "small"},
        "big": {label: "label-title-big", icon: "big", run: () => tag("big"), format: "big"},
        "clear-formatting": {label: "label-title-clear-formatting", icon: "clear-formatting", run: clearFormatting}
    };
    const run = (name) => {
        telemetry("button-format::" + name);
        actions[name].run();
    };

    const openColours = () => {
        const current = getNoteFormat(element).colour;
        const list = uiEl("div", {class: "nf-inks"}, ["", ...NOTE_TEXT_COLOURS].map((name) => uiEl("button", {
            type: "button", "aria-pressed": name === current ? "true" : "false", onclick: () => {
                uiClosePopover();
                telemetry("button-format::text-colour");
                colour(name);
            }
        }, uiEl("span", {"aria-hidden": "true", "data-text-color": name || null, text: "A"}), getString(name === "" ? "text-colour-normal" : name + "-colour"))));
        uiPopover(buttons["text-colour"], list, {title: getString("text-colour-label"), keepSelection: true});
    };

    const openHeadings = (anchor) => {
        const current = getNoteFormat(element).heading;
        uiMenu(anchor, ["h1", "h2", "h3", "h4", "h5", "h6"].map((name) => ({
            label: getString("label-title-header-" + name), icon: name, checked: current === name, onclick: () => {
                telemetry("button-format::" + name);
                heading(name);
            }
        })), {title: getString("heading-menu-label"), keepSelection: true});
    };

    const openMore = () => {
        const anchor = buttons["more"];
        const format = getNoteFormat(element);
        const item = (name) => ({label: getString(actions[name].label), icon: actions[name].icon, checked: actions[name].format ? format[actions[name].format] === true : undefined, onclick: () => run(name)});
        const items = [];
        if (!options.wide) {
            if (isSettingOn(settings(), "link", true)) items.push(item("link"));
            items.push(item("ul-list"));
        }
        items.push({label: getString("heading-menu-label"), icon: "h1", onclick: () => openHeadings(anchor)}, item("ol-list"), item("code-block"));
        if (isSettingOn(settings(), "spellcheck", true)) items.push({
            label: getString("label-title-spellcheck"), icon: "spellcheck", checked: element.spellcheck, onclick: () => {
                telemetry("button-format::spellcheck");
                switchSpellcheck();
            }
        });
        items.push(item("clear-formatting"));
        //only for who has switched them on in the settings
        const others = [];
        if (isSettingOn(settings(), "superscript-subscript", false)) others.push("subscript", "superscript");
        if (isSettingOn(settings(), "small-big", false)) others.push("small", "big");
        if (others.length > 0) items.push(null, ...others.map(item));
        uiMenu(anchor, items, {title: getString("other-formats-label"), keepSelection: true});
    };

    const renderBar = () => {
        const bar = options.bar;
        buttons = {};
        bar.classList.add("nf-format");
        bar.setAttribute("role", "toolbar");
        bar.setAttribute("aria-label", getString("formatting-label"));
        const button = (name, label, icon, onclick) => {
            buttons[name] = uiEl("button", {type: "button", "aria-label": label, title: label, onclick: onclick}, icon);
            return buttons[name];
        };
        const action = (name) => button(name, getString(actions[name].label), uiIcon(actions[name].icon, 18), () => run(name));
        const group = (...items) => items.length > 0 ? uiEl("div", {class: "nf-format__group"}, items) : null;
        const text = isSettingOn(settings(), "bold-italic-underline-strikethrough", true) ? ["bold", "italic", "underline", "strikethrough"].map(action) : [];
        const textColour = button("text-colour", getString("text-colour-label"), null, openColours);
        textColour.append("A", uiEl("i", {class: "nf-ink-bar"}));
        textColour.setAttribute("aria-expanded", "false");
        const more = button("more", getString("other-formats-label"), uiIcon("more", 18), openMore);
        more.setAttribute("aria-expanded", "false");
        const groups = [
            isSettingOn(settings(), "undo-redo", true) ? group(action("undo"), action("redo")) : null,
            group(...text, textColour),
            options.wide ? group(action("highlighter"), action("ul-list")) : group(action("highlighter")),
            options.wide && isSettingOn(settings(), "link", true) ? group(action("link")) : null,
            group(more)
        ].filter((item) => item !== null);
        bar.replaceChildren(...groups);
        refresh();
    };

    const refresh = () => {
        if (Object.keys(buttons).length === 0) return;
        const format = getNoteFormat(element);
        const press = (name, on) => {
            if (buttons[name]) buttons[name].setAttribute("aria-pressed", on ? "true" : "false");
        };
        ["bold", "italic", "underline", "strikethrough"].forEach((name) => press(name, document.activeElement === element ? document.queryCommandState(name) : format[name] === true));
        ["highlighter", "link", "ul-list"].forEach((name) => press(name, format[actions[name].format] === true));
        if (buttons["undo"]) buttons["undo"].disabled = position === 0;
        if (buttons["redo"]) buttons["redo"].disabled = position >= history.length - 1;
        const ink = buttons["text-colour"].querySelector(".nf-ink-bar");
        ink.style.setProperty("--ink", format.colour === "" ? "var(--text)" : `var(--ink-${format.colour})`);
    };

    /* ---------- Events ---------- */

    //the buttons must not take the focus: the selection of the text would be lost
    options.bar.addEventListener("mousedown", (event) => event.preventDefault());

    element.addEventListener("compositionstart", () => composing = true);
    element.addEventListener("compositionend", () => {
        composing = false;
        changed(true);
    });
    element.addEventListener("input", () => {
        if (!composing) changed(true);
        else options.onchange();
    });
    element.addEventListener("beforeinput", (event) => {
        if (event.inputType === "historyUndo" || event.inputType === "historyRedo") {
            event.preventDefault();
            if (event.inputType === "historyUndo") undo();
            else redo();
        }
    });
    element.addEventListener("note-format", refresh);
    document.addEventListener("selectionchange", () => {
        if (document.activeElement === element) refresh();
    });

    element.addEventListener("paste", (event) => {
        //with Shift the browser gives only the plain text
        const data = event.clipboardData;
        const html = data.getData("text/html");
        const text = data.getData("text/plain");
        if (html === "" && text === "") return;
        event.preventDefault();
        if (html !== "") document.execCommand("insertHTML", false, cleanNoteHtml(html));
        else document.execCommand("insertText", false, text);
        changed();
    });
    element.addEventListener("drop", (event) => {
        const html = event.dataTransfer.getData("text/html");
        if (html === "") return;
        event.preventDefault();
        const place = document.caretPositionFromPoint ? document.caretPositionFromPoint(event.clientX, event.clientY) : null;
        if (place && element.contains(place.offsetNode)) window.getSelection().collapse(place.offsetNode, place.offset);
        document.execCommand("insertHTML", false, cleanNoteHtml(html));
        changed();
    });

    element.addEventListener("keydown", (event) => {
        if (!(event.ctrlKey || event.metaKey) || event.altKey || event.isComposing) return;
        const key = event.key.toLowerCase();
        const shortcuts = {b: "bold", i: "italic", u: "underline", s: "strikethrough", l: "link", j: "highlighter", y: "redo", z: event.shiftKey ? "redo" : "undo"};
        if (shortcuts[key] === undefined || (event.shiftKey && key !== "z")) return;
        event.preventDefault();
        actions[shortcuts[key]].run();
    });

    listenNoteFormat(element);
    listenNoteLinks(element, settings, telemetry);

    return {
        renderBar: renderBar,
        refresh: refresh,
        undo: undo,
        redo: redo,
        setContent: (html) => {
            clearNotePendingFormat();
            element.innerHTML = safeNoteHtml(html);
            element.spellcheck = isSettingOn(settings(), "spellcheck-detection", false);
            resetHistory();
            refresh();
        },
        focusEnd: () => setCaret([Infinity, Infinity]),
        getCaret: getCaret,
        setCaret: setCaret
    };
}

/**
 * The links of a note open in a new tab next to the current one. By default only with Ctrl (or
 * Command), so a click can put the cursor in the text of the link
 */
function listenNoteLinks(element, settings, telemetry = () => {}) {
    const needsKey = () => element.isContentEditable && isSettingOn(settings(), "open-links-only-with-ctrl", true);
    element.addEventListener("click", (event) => {
        const link = event.target.closest("a[href]");
        if (link === null || !element.contains(link)) return;
        event.preventDefault();
        if (needsKey() && !event.ctrlKey && !event.metaKey) return;
        if (!isSafeNoteUrl(link.getAttribute("href"), "href")) return;
        browser.tabs.query({active: true, currentWindow: true}).then((tabs) => {
            browser.tabs.create({url: link.href, index: tabs[0] !== undefined ? tabs[0].index + 1 : undefined});
        });
        telemetry("click-link");
    });
    const keys = (event) => element.classList.toggle("ui-open-links", !needsKey() || event.ctrlKey || event.metaKey);
    element.addEventListener("mousemove", keys);
}
