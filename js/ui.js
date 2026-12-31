/**
 * Interface shared by the pages of the add-on (popup, all notes, settings, privacy).
 *
 * The look comes from css/common (same files for every Notefox product), here there
 * is the behaviour: themes, dialogs, menus and messages. The dialogs replace
 * alert(), confirm() and prompt() of the browser.
 */

/**
 * @param kind {string} - "" (main), "secondary", "plain", "danger", "danger-soft"
 */
function uiButton(label, {kind = "secondary", icon = null, onclick = null, ...attributes} = {}) {
    const className = "nf-button" + (kind ? " nf-button--" + kind : "") + (attributes.class ? " " + attributes.class : "");
    return uiEl("button", Object.assign({type: "button"}, attributes, {class: className, onclick: onclick}), icon ? uiIcon(icon) : null, label);
}

function uiIconButton(icon, label, {filled = false, onclick = null, size = 18, ...attributes} = {}) {
    const className = "nf-icon-button" + (filled ? " nf-icon-button--filled" : "") + (attributes.class ? " " + attributes.class : "");
    return uiEl("button", Object.assign({type: "button", "aria-label": label, title: label}, attributes, {class: className, onclick: onclick}), uiIcon(icon, size));
}

/**
 * Text of a string of the catalogue which can contain <b>, <br> and links: nothing
 * else is kept, and the links only if they are web addresses
 */
function uiRichText(html) {
    const fragment = document.createDocumentFragment();
    const copy = (from, to) => {
        from.childNodes.forEach((node) => {
            if (node.nodeType === Node.TEXT_NODE) {
                to.append(node.textContent);
                return;
            }
            if (node.nodeType !== Node.ELEMENT_NODE) return;
            const tag = node.tagName.toLowerCase();
            let element = to;
            if (["b", "strong", "br", "mark", "i", "em"].includes(tag)) element = document.createElement(tag);
            else if (tag === "a" && /^(https?:|mailto:)/i.test(node.getAttribute("href") || "")) {
                element = uiEl("a", {href: node.getAttribute("href"), target: "_blank", rel: "noopener"});
            }
            if (element !== to) to.append(element);
            copy(node, element);
        });
    };
    copy(new DOMParser().parseFromString(html, "text/html").body, fragment);
    return fragment;
}

/* ---------- Themes ---------- */

function uiParseColour(colour) {
    const probe = document.createElement("span");
    probe.style.color = colour;
    probe.style.display = "none";
    (document.body || document.documentElement).append(probe);
    const values = getComputedStyle(probe).color.match(/[\d.]+/g) || [0, 0, 0];
    const isUnit = getComputedStyle(probe).color.startsWith("color(");
    probe.remove();
    return values.slice(0, 3).map((value) => Math.round(Number(value) * (isUnit ? 255 : 1)));
}

function uiLuminance(rgb) {
    const [r, g, b] = rgb.map((value) => {
        value /= 255;
        return value <= 0.03928 ? value / 12.92 : Math.pow((value + 0.055) / 1.055, 2.4);
    });
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function uiContrast(a, b) {
    const [light, dark] = [uiLuminance(a), uiLuminance(b)].sort((x, y) => y - x);
    return (light + 0.05) / (dark + 0.05);
}

function uiMix(a, b, amount) {
    return a.map((value, index) => Math.round(value * amount + b[index] * (1 - amount)));
}

/**
 * The colour itself, or the nearest one (darker or lighter) which can be read on all the surfaces
 */
function uiReadable(colour, surfaces, ratio) {
    const surfaceLight = uiLuminance(surfaces[0]) > 0.18;
    const target = surfaceLight ? [0, 0, 0] : [255, 255, 255];
    for (let step = 0; step <= 20; step++) {
        const candidate = uiMix(target, colour, step / 20);
        if (surfaces.every((surface) => uiContrast(candidate, surface) >= ratio)) return candidate;
    }
    return target;
}

/**
 * Values of the shared tokens for a theme of the add-on. "Light" and "Dark" are the
 * ones of css/common/tokens.css, all the others are computed from their colours.
 */
function uiThemeTokens(theme) {
    const background = uiParseColour(theme.background);
    const section = uiParseColour(theme.section);
    const primary = uiParseColour(theme.primary);
    const dark = uiLuminance(section) < 0.18;
    const white = [255, 255, 255];
    const popover = dark ? section : background;
    const tint = uiMix(primary, popover, dark ? 0.16 : 0.1);
    const selected = uiMix(primary, popover, dark ? 0.26 : 0.2);
    const text = uiReadable(uiMix(primary, dark ? white : [20, 20, 20], 0.12), [section, background, selected], 7);
    let current = uiMix(primary, popover, dark ? 0.4 : 0.45);
    for (let amount = 0.4; uiContrast(current, text) < 4.5 && amount > 0; amount -= 0.05) current = uiMix(primary, popover, amount);
    const surfaces = [background, section, tint];
    let onPrimary = uiParseColour(theme.onPrimary);
    if (uiContrast(onPrimary, primary) < 3) onPrimary = uiContrast(background, primary) >= uiContrast(white, primary) ? background : white;
    const tokens = {
        "background": background,
        "section": section,
        "popover": popover,
        "side": tint,
        "tint": tint,
        "selected": selected,
        "nav-current": current,
        "highlight": current,
        "text": text,
        "text-muted": uiReadable(uiMix(text, popover, 0.75), surfaces, 4.5),
        "title": uiReadable(primary, [background, section], 3),
        "accent": uiReadable(primary, surfaces.concat([selected]), 4.5),
        "icon-accent": uiReadable(primary, surfaces, 3),
        "primary": primary,
        "on-primary": onPrimary,
        "pressed": uiReadable(primary, [onPrimary], 4.5),
        "border": uiMix(text, section, 0.2),
        "off": uiReadable(uiMix(text, section, 0.5), [section], 3),
        "knob": dark ? section : white,
        "track": uiMix(text, section, 0.18)
    };
    const css = {};
    for (const name in tokens) css["--" + name] = `rgb(${tokens[name].join(", ")})`;
    return {dark: dark, css: css};
}

let uiAppliedTokens = [];

/**
 * Apply the colours of a theme to the page
 */
function uiApplyTheme(theme) {
    const root = document.documentElement;
    uiAppliedTokens.forEach((name) => root.style.removeProperty(name));
    uiAppliedTokens = [];
    if (theme.name === "light" || theme.name === "dark") {
        root.dataset.theme = theme.name;
    } else {
        const tokens = uiThemeTokens(theme);
        root.dataset.theme = tokens.dark ? "dark" : "light";
        for (const name in tokens.css) {
            root.style.setProperty(name, tokens.css[name]);
            uiAppliedTokens.push(name);
        }
    }
    root.style.colorScheme = root.dataset.theme;
    document.dispatchEvent(new CustomEvent("ui-theme", {detail: {dark: root.dataset.theme === "dark"}}));
}

/* ---------- Dialogs ---------- */

const uiOpenDialogs = [];

function uiFocusable(root) {
    return Array.from(root.querySelectorAll("button, a[href], input, select:not(.nf-select-source), textarea, summary, [tabindex='0'], [contenteditable='true']"))
        .filter((element) => !element.disabled && element.offsetParent !== null);
}

document.addEventListener("keydown", (event) => {
    if (uiOpenPopover !== null) {
        if (event.key === "Escape") {
            event.preventDefault();
            event.stopPropagation();
            uiClosePopover(true);
        }
        return;
    }
    const dialog = uiOpenDialogs[uiOpenDialogs.length - 1];
    if (dialog === undefined) return;
    if (event.key === "Escape") {
        //an open list closes by itself, and the dialog stays
        if (event.target instanceof Element && event.target.matches(".nf-select[aria-expanded='true']")) return;
        event.preventDefault();
        event.stopPropagation();
        if (dialog.closable) dialog.close(null);
        return;
    }
    if (event.key === "Tab") {
        const items = uiFocusable(dialog.element);
        if (items.length === 0) return;
        const index = items.indexOf(document.activeElement);
        if (event.shiftKey && index <= 0) {
            event.preventDefault();
            items[items.length - 1].focus();
        } else if (!event.shiftKey && (index === -1 || index === items.length - 1)) {
            event.preventDefault();
            items[0].focus();
        }
    }
}, true);

/**
 * An element of the page as large as the window. It stays where it is in the document, so the text
 * which is being written, its cursor and its history don't change; the rest of the page can't be reached.
 *
 * @param close {function()} - called by Esc, when nothing else is open above
 * @returns {function()} to go back to the page as it was
 */
function uiFullscreen(element, close) {
    uiClosePopover();
    const others = [];
    for (let node = element; node !== document.body; node = node.parentElement) {
        Array.from(node.parentElement.children).forEach((other) => {
            if (other === node || other.inert || other.matches("script, .ui-layer, .ui-toast, .ui-announcement")) return;
            other.inert = true;
            others.push(other);
        });
    }
    //its place in the page stays as high as it was
    const room = uiEl("div", {"aria-hidden": "true"});
    room.style.height = element.offsetHeight + "px";
    element.before(room);
    const role = element.getAttribute("role");
    element.classList.add("ui-fullscreen");
    element.setAttribute("role", "dialog");
    element.setAttribute("aria-modal", "true");
    const dialog = {element: element, closable: true, close: close};
    uiOpenDialogs.push(dialog);
    document.documentElement.classList.add("ui-has-dialog");
    //on phones and tablets the keyboard covers the page, and can move it: the note stays in the part which is seen
    const listening = new AbortController();
    const fit = () => {
        const view = window.visualViewport;
        const same = view && Math.abs(view.scale - 1) <= 0.01;
        //from the start of the window, where what is fixed is placed: uiVisiblePart() can be measured from elsewhere
        element.style.setProperty("--covered", (same ? Math.max(0, window.innerHeight - Math.round(view.offsetTop + view.height)) : 0) + "px");
        element.style.setProperty("--above", (same ? Math.round(view.offsetTop) : 0) + "px");
    };
    if (window.visualViewport) ["resize", "scroll"].forEach((name) => window.visualViewport.addEventListener(name, fit, {signal: listening.signal}));
    fit();
    return () => {
        const index = uiOpenDialogs.indexOf(dialog);
        if (index === -1) return;
        listening.abort();
        ["--covered", "--above"].forEach((name) => element.style.removeProperty(name));
        uiClosePopover();
        uiOpenDialogs.splice(index, 1);
        if (uiOpenDialogs.length === 0) document.documentElement.classList.remove("ui-has-dialog");
        others.forEach((other) => other.inert = false);
        element.classList.remove("ui-fullscreen");
        element.removeAttribute("aria-modal");
        if (role === null) element.removeAttribute("role");
        else element.setAttribute("role", role);
        room.remove();
    };
}

/**
 * Something which has changed on the page, for who doesn't see it
 */
function uiAnnounce(text) {
    let region = document.querySelector(".ui-announcement");
    if (region === null) {
        region = uiEl("div", {class: "ui-hidden-text ui-announcement", role: "status"});
        document.body.append(region);
    }
    //the same words again are a new message
    region.textContent = "";
    setTimeout(() => region.textContent = text, 50);
}

/**
 * The only shape of dialog of the add-on.
 *
 * @param options.title {string}
 * @param options.body {(Node|string)[]} - strings become paragraphs
 * @param options.width {number} - 440, 520 or 780
 * @param options.actions {object[]} - from left to right: {label, kind, icon, value, onclick}. Without
 *        "onclick" the button closes the dialog with its value. The last one is the main action.
 * @param options.first {object} - the secondary action, on the left
 * @param options.back {function} - adds the arrow (dialogs with more steps)
 * @param options.closable {boolean} - false only while something can't be interrupted
 * @param options.onclose {function} - called with the value of the chosen button, null with Esc or X
 * @param options.focus {Element} - the element to focus, otherwise the first field or the main action
 * @returns {{element: HTMLElement, close: function, buttons: HTMLElement[]}}
 */
function uiDialog(options) {
    uiClosePopover();
    const opener = document.activeElement;
    const titleId = "ui-dialog-title-" + Date.now().toString(36) + uiOpenDialogs.length;
    const dialog = {closable: options.closable !== false, buttons: []};

    const button = (action, extraClass = "") => {
        const element = uiButton(action.label, {
            kind: action.kind === undefined ? "secondary" : action.kind,
            icon: action.icon || null,
            class: extraClass,
            disabled: action.disabled === true
        });
        element.addEventListener("click", () => {
            if (action.onclick) action.onclick(dialog, element);
            else dialog.close(action.value === undefined ? null : action.value);
        });
        dialog.buttons.push(element);
        return element;
    };

    const head = uiEl("header", {class: "nf-dialog__head"},
        options.back ? uiIconButton("back", getString("back-to-list-button", "Back"), {filled: true, onclick: () => options.back(dialog)}) : null,
        options.icon ? uiIcon(options.icon, 24) : null,
        uiEl("h2", {id: titleId, text: options.title}),
        dialog.closable ? uiIconButton("close", getString("close-button", "Close"), {onclick: () => dialog.close(null), class: "ui-dialog-close"}) : null);
    const body = uiEl("div", {class: "ui-dialog-body"}, (options.body || []).map((item) => typeof item === "string" ? uiEl("p", {}, uiRichText(item)) : item));
    const actions = (options.actions || []).map((action) => button(action));
    const foot = options.first || actions.length > 0
        ? uiEl("footer", {class: "nf-dialog__actions"}, options.first ? (options.first instanceof Node ? uiEl("div", {class: "ui-dialog-first"}, options.first) : button(options.first, "nf-first")) : null, actions)
        : null;
    dialog.element = uiEl("section", {
        class: "nf-dialog", role: "dialog", "aria-modal": "true", "aria-labelledby": titleId, tabindex: "-1",
        "--ui-dialog-width": (options.width || 520) + "px"
    }, head, body, foot);
    dialog.body = body;
    dialog.submit = actions[actions.length - 1] || null;
    dialog.first = foot === null ? null : foot.querySelector(":scope > .nf-first");
    const backdrop = uiEl("div", {class: "nf ui-backdrop"}, dialog.element);

    dialog.close = (value = null) => {
        const index = uiOpenDialogs.indexOf(dialog);
        if (index === -1) return;
        uiOpenDialogs.splice(index, 1);
        uiClosePopover();
        backdrop.remove();
        if (uiOpenDialogs.length === 0) document.documentElement.classList.remove("ui-has-dialog");
        if (opener && opener.isConnected && typeof opener.focus === "function") opener.focus({preventScroll: true});
        if (options.onclose) options.onclose(value);
    };

    document.body.append(backdrop);
    document.documentElement.classList.add("ui-has-dialog");
    uiOpenDialogs.push(dialog);
    uiKeepRoom(dialog.element);
    const field = body.querySelector("input:not([type='radio']):not([type='checkbox']):not([type='file']), textarea:not([readonly])");
    //Enter doesn't have to delete anything by mistake
    const last = options.actions && options.actions.length > 0 && options.actions[options.actions.length - 1].kind === "danger" ? actions[0] : actions[actions.length - 1];
    //on the iPhone a field which gets the focus by itself has no keyboard, and the first tap on it takes the focus away
    const target = IS_SAFARI_TOUCH ? dialog.element : options.focus || field || last || dialog.element;
    target.focus({preventScroll: true});
    return dialog;
}

/**
 * The popup of the browser is as high as its content, and a dialog isn't part of it: a short
 * popup has to become higher
 */
function uiKeepRoom(element) {
    if (typeof ResizeObserver === "undefined") return;
    const root = document.documentElement;
    const observer = new ResizeObserver(() => {
        if (!element.isConnected) {
            observer.disconnect();
            if (uiOpenDialogs.length === 0) root.style.removeProperty("--ui-dialog-height");
            return;
        }
        const content = Array.from(element.children).reduce((total, child) => total + child.scrollHeight, 0);
        root.style.setProperty("--ui-dialog-height", (content + 32 + 12 * (element.children.length - 1) + 24) + "px");
    });
    observer.observe(element);
    Array.from(element.children).forEach((child) => observer.observe(child));
}

/**
 * A question with a main answer and, if needed, an alternative on the left
 * @returns {Promise<string|null>} "confirm", "other" or null
 */
function uiConfirm({title, body = [], confirm, danger = false, other = null, cancel = getString("cancel-button", "Cancel"), icon = null}) {
    return new Promise((resolve) => {
        uiDialog({
            title: title,
            body: [].concat(body),
            width: 440,
            first: other ? {label: other, kind: "plain", value: "other"} : null,
            actions: [{label: cancel, value: null}, {label: confirm, kind: danger ? "danger" : "", icon: icon, value: "confirm"}],
            onclose: resolve
        });
    });
}

/**
 * A message with only one button
 */
function uiAlert({title, body = [], button = getString("close-button", "Close")}) {
    return new Promise((resolve) => {
        uiDialog({title: title, body: [].concat(body), width: 440, actions: [{label: button, kind: "", value: true}], onclose: resolve});
    });
}

/**
 * A question with a field
 * @returns {Promise<string|null>} null when it's been cancelled
 */
function uiPrompt({title, body = [], label, value = "", placeholder = "", type = "text", confirm, validate = null, describe = null}) {
    return new Promise((resolve) => {
        const field = uiField({label: label, value: value, placeholder: placeholder, type: type});
        //what would happen with the text which is there now
        const about = uiEl("div", {class: "ui-prompt-about", role: "status"});
        const show = () => about.replaceChildren(...(describe ? describe(field.input.value.trim()) : []).map((text) => uiEl("p", {text: text})));
        field.input.addEventListener("input", show);
        show();
        const submit = (dialog) => {
            const text = field.input.value.trim();
            const error = validate ? validate(text) : null;
            if (error) {
                field.setError(error);
                field.input.focus();
                return;
            }
            dialog.close(text);
        };
        const dialog = uiDialog({
            title: title, width: 440, body: [].concat(body, [field], describe ? [about] : []),
            actions: [{label: getString("cancel-button", "Cancel"), value: null}, {label: confirm, kind: "", onclick: submit}],
            onclose: resolve
        });
        field.input.addEventListener("keydown", (event) => {
            if (event.key === "Enter" && !event.isComposing) {
                event.preventDefault();
                submit(dialog);
            }
        });
    });
}

/* ---------- Fields and rows ---------- */

/**
 * A field with its name, the help and the error under it. The returned label has
 * "input", setError(text) and setHint(text)
 */
function uiField({label, value = "", type = "text", placeholder = "", hint = "", name = null, autocomplete = null, readonly = false, maxlength = null, inputmode = null}) {
    const input = uiEl("input", {
        type: type, placeholder: placeholder, name: name, autocomplete: autocomplete, readonly: readonly, maxlength: maxlength, inputmode: inputmode,
        spellcheck: type === "text" ? "false" : null
    });
    input.value = value;
    const note = uiEl("small", {hidden: true});
    const field = uiEl("label", {class: "nf-field"}, uiEl("span", {text: label}), input, note);
    field.input = input;
    const show = (text, error) => {
        field.classList.toggle("nf-field--error", error);
        note.replaceChildren();
        if (text) {
            if (error) note.append(uiIcon("warning", 15));
            note.append(text);
        }
        note.hidden = !text;
        if (error) input.setAttribute("aria-invalid", "true");
        else input.removeAttribute("aria-invalid");
    };
    field.setHint = (text) => show(text, false);
    field.setError = (text) => text ? show(text, true) : show(hint, false);
    input.addEventListener("input", () => {
        if (field.classList.contains("nf-field--error")) field.setError(null);
    });
    if (hint) field.setHint(hint);
    return field;
}

/**
 * Choice between some possibilities, each one with its explanation
 * @param options.items {object[]} - {value, title, text, extra, disabled}
 */
function uiChoices({name, items, value, title = null, onchange = null}) {
    const root = uiEl("div", {class: "nf-choices", role: "radiogroup", "aria-label": title}, title ? uiEl("strong", {class: "ui-choices-title", text: title}) : null);
    root.value = value;
    items.forEach((item) => {
        const input = uiEl("input", {type: "radio", name: name, value: item.value, disabled: item.disabled === true});
        input.checked = item.value === value;
        input.addEventListener("change", () => {
            root.value = item.value;
            if (onchange) onchange(item.value);
        });
        root.append(uiEl("label", {class: "nf-choice" + (item.disabled ? " ui-disabled" : "")}, input,
            uiEl("span", {class: "ui-grow"}, uiEl("strong", {text: item.title}), item.text ? uiEl("span", {text: item.text}) : null), item.extra || null));
    });
    return root;
}

/**
 * A choice in a list, drawn by Notefox: js/ui-select.js
 * @param select {HTMLSelectElement} - the one to read and to listen to, as always
 * @returns {HTMLElement} - what goes in the page. Call its "refresh" after changing the select from the code
 */
function uiSelect(select) {
    const root = uiEl("div", {class: "ui-select"}, select);
    root.refresh = notefoxSelect(select, (name, size) => uiIcon(name === "down" ? "chevron" : name, size)).refresh;
    return root;
}

function uiToggle(label, checked, onchange) {
    const toggle = uiEl("button", {type: "button", class: "nf-toggle", role: "switch", "aria-checked": checked ? "true" : "false", "aria-label": label});
    toggle.addEventListener("click", () => {
        const value = toggle.getAttribute("aria-checked") !== "true";
        toggle.setAttribute("aria-checked", value ? "true" : "false");
        onchange(value, toggle);
    });
    return toggle;
}

function uiCheckbox(label, checked = false, onchange = null) {
    const input = uiEl("input", {type: "checkbox"});
    input.checked = checked;
    if (onchange) input.addEventListener("change", () => onchange(input.checked));
    const root = uiEl("label", {class: "ui-check"}, input, uiEl("span", {text: label}));
    root.input = input;
    return root;
}

/* ---------- Messages ---------- */

/**
 * @param options.kind {string} - "info", "success", "warning" or "danger"
 * @param options.action {{label: string, onclick: function}}
 */
function uiNotice({kind = "info", title = "", text = "", action = null, icon = null, onclose = null, closeLabel = null}) {
    const icons = {info: "cloud", success: "check", warning: "warning", danger: "warning"};
    return uiEl("div", {class: "nf-notice" + (kind === "info" ? "" : " nf-notice--" + kind), role: kind === "danger" ? "alert" : "status"},
        uiIcon(icon || icons[kind], 20),
        uiEl("div", {}, title ? uiEl("strong", {text: title}) : null, text ? (text instanceof Node ? text : uiRichText(text)) : null),
        action ? uiButton(action.label, {onclick: action.onclick}) : null,
        onclose ? uiIconButton("close", closeLabel || getString("close-button", "Close"), {size: 16, onclick: onclose}) : null);
}

let uiToastTimer = null;

/**
 * A message at the bottom of the page, which goes away by itself (not while the
 * mouse or the keyboard are on it)
 */
function uiToast(options, duration = 8000) {
    uiHideToast();
    const root = uiEl("div", {class: "nf ui-toast"});
    const action = options.action ? {label: options.action.label, onclick: () => {
        uiHideToast();
        options.action.onclick();
    }} : null;
    root.append(uiNotice(Object.assign({}, options, {action: action})));
    document.body.append(root);
    const start = () => {
        clearTimeout(uiToastTimer);
        uiToastTimer = setTimeout(uiHideToast, duration);
    };
    root.addEventListener("pointerenter", () => clearTimeout(uiToastTimer));
    root.addEventListener("pointerleave", start);
    root.addEventListener("focusin", () => clearTimeout(uiToastTimer));
    root.addEventListener("focusout", start);
    start();
    return root;
}

function uiHideToast() {
    clearTimeout(uiToastTimer);
    document.querySelectorAll(".ui-toast").forEach((toast) => toast.remove());
}

/* ---------- Popovers and menus ---------- */

let uiOpenPopover = null;

function uiClosePopover(focusAnchor = false) {
    if (uiOpenPopover === null) return;
    const {layer, anchor, onclose} = uiOpenPopover;
    uiOpenPopover = null;
    layer.remove();
    anchor.setAttribute("aria-expanded", "false");
    if (focusAnchor && anchor.isConnected) anchor.focus({preventScroll: true});
    if (onclose) onclose();
}

/**
 * The part of the page which can really be seen, in the measures of getBoundingClientRect(): on phones and tablets the
 * keyboard covers the page without making the window lower, and a popup of Safari can be lower than its window
 */
function uiVisiblePart() {
    const view = window.visualViewport;
    //enlarged with two fingers, the visible part says nothing about the keyboard
    if (!view || Math.abs(view.scale - 1) > 0.01) return {top: 0, bottom: window.innerHeight};
    const top = Math.max(0, Math.round(view.pageTop - window.scrollY));
    return {top: top, bottom: Math.min(window.innerHeight, Math.round(top + view.height))};
}

function uiPlacePopover() {
    if (uiOpenPopover === null) return;
    const {element, anchor} = uiOpenPopover;
    if (!anchor.isConnected) {
        uiClosePopover();
        return;
    }
    const margin = 8;
    const gap = 6;
    //while somebody writes in the panel the button can be hidden, to leave room to the keyboard: it stays where it was
    const place = anchor.getClientRects().length === 0 && uiOpenPopover.place ? uiOpenPopover.place : anchor.getBoundingClientRect();
    uiOpenPopover.place = place;
    const scrolled = element.scrollTop;
    element.style.maxHeight = "none";
    const width = element.offsetWidth;
    //under the button or above it, where there is more room, and there it scrolls: the button stays in sight
    const {top: start, bottom} = uiVisiblePart();
    const below = bottom - place.bottom - gap - margin;
    const above = Math.min(place.top - gap, bottom - margin) - start - margin;
    const up = element.offsetHeight > below && above > below;
    const room = up ? above : below;
    const height = Math.min(element.offsetHeight, room >= 120 ? room : bottom - start - margin * 2);
    element.style.maxHeight = height + "px";
    const right = document.documentElement.dir === "rtl" ? place.right - width : place.left;
    element.style.left = Math.max(margin, Math.min(right, window.innerWidth - width - margin)) + "px";
    const top = up ? place.top - gap - height : place.bottom + gap;
    //with the keyboard open Safari on the iPhone measures from what is seen, but places from the start of the window
    element.style.top = "0px";
    const origin = element.getBoundingClientRect().top;
    element.style.top = Math.max(start + margin, Math.min(top, bottom - margin - height)) - origin + "px";
    element.scrollTop = scrolled;
}

/**
 * A small panel next to the button which opens it. A second click on the button closes it.
 * @param options.keepSelection {boolean} - true to not take the focus from the text of the note
 */
function uiPopover(anchor, content, {title = null, role = "dialog", className = "", keepSelection = false, onclose = null} = {}) {
    if (uiOpenPopover !== null && uiOpenPopover.anchor === anchor) {
        uiClosePopover(true);
        return null;
    }
    uiClosePopover();
    const element = uiEl("div", {class: "nf-popover " + className, role: role, "aria-label": title}, title ? uiEl("strong", {text: title}) : null, content);
    const layer = uiEl("div", {class: "nf ui-layer"}, element);
    document.body.append(layer);
    if (keepSelection) element.addEventListener("mousedown", (event) => {
        if (!["INPUT", "TEXTAREA"].includes(event.target.tagName)) event.preventDefault();
    });
    anchor.setAttribute("aria-expanded", "true");
    uiOpenPopover = {element: element, layer: layer, anchor: anchor, onclose: onclose};
    uiPlacePopover();
    if (!keepSelection) {
        const items = uiFocusable(element);
        const current = element.querySelector("[aria-checked='true'], [aria-pressed='true']");
        const target = element.querySelector("input:not([type='checkbox'])") || current || items[0];
        if (target) target.focus({preventScroll: true});
        if (current) current.scrollIntoView({block: "nearest"});
    }
    return element;
}

document.addEventListener("pointerdown", (event) => {
    if (uiOpenPopover === null) return;
    if (uiOpenPopover.element.contains(event.target) || uiOpenPopover.anchor.contains(event.target)) return;
    uiClosePopover();
}, true);
window.addEventListener("resize", () => uiPlacePopover());
if (window.visualViewport) ["resize", "scroll"].forEach((type) => window.visualViewport.addEventListener(type, () => uiPlacePopover()));
window.addEventListener("scroll", (event) => {
    if (uiOpenPopover !== null && event.target instanceof Node && !uiOpenPopover.element.contains(event.target)) uiPlacePopover();
}, true);

/**
 * A list of commands or of values
 * @param items {object[]} - {label, icon, onclick, checked, danger, disabled, colour} or null for a line
 */
function uiMenu(anchor, items, {title = null, keepSelection = false, onclose = null} = {}) {
    const list = uiEl("div", {class: "ui-menu"});
    items.forEach((item) => {
        if (item === null) {
            list.append(uiEl("hr"));
            return;
        }
        const choice = item.checked !== undefined;
        list.append(uiEl("button", {
            type: "button",
            role: choice ? "menuitemradio" : "menuitem",
            "aria-checked": choice ? (item.checked ? "true" : "false") : null,
            disabled: item.disabled === true,
            class: item.danger ? "ui-danger" : "",
            onclick: () => {
                uiClosePopover(!keepSelection);
                item.onclick();
            }
        }, uiEl("i", {}, item.colour !== undefined ? uiSwatch(item.colour) : (item.icon ? uiIcon(item.icon) : null)), uiEl("span", {text: item.label}), choice && item.checked ? uiIcon("check", 16) : null));
    });
    list.addEventListener("keydown", (event) => {
        if (!["ArrowDown", "ArrowUp", "Home", "End"].includes(event.key)) return;
        event.preventDefault();
        const buttons = Array.from(list.querySelectorAll("button:not(:disabled)"));
        const index = buttons.indexOf(document.activeElement);
        const next = {ArrowDown: index + 1, ArrowUp: index - 1, Home: 0, End: buttons.length - 1}[event.key];
        buttons[(next + buttons.length) % buttons.length].focus();
    });
    return uiPopover(anchor, list, {title: title, role: "menu", keepSelection: keepSelection, onclose: onclose, className: "ui-menu-popover"});
}

/**
 * The dot with a colour of the notes
 */
function uiSwatch(colour) {
    const none = !colour || colour === "none";
    return uiEl("span", {class: "nf-swatch" + (none ? " ui-swatch-none" : ""), "aria-hidden": "true", "--note": none ? null : colour});
}
