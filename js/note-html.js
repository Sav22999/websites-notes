/**
 * The text of the notes: cleaning, formatting and colour of the text.
 *
 * Loaded in the pages of the add-on and injected in the websites before
 * sticky-notes.js. It can be injected more than once in the same page, so here
 * there are only "var" and functions (a second "const" would be an error).
 */

/** Names saved in the note, the shade depends on the theme */
var NOTE_TEXT_COLOURS = ["red", "orange", "green", "blue", "purple"];
var NOTE_TEXT_COLOUR_ATTRIBUTE = "data-text-color";

var NOTE_ALLOWED_TAGS = ["b", "i", "u", "a", "strike", "code", "span", "div", "img", "br", "h1", "h2", "h3", "h4", "h5", "h6", "p", "small", "big", "em", "strong", "s", "sub", "sup", "blockquote", "q", "mark", "ul", "ol", "li"];
var NOTE_ALLOWED_ATTRIBUTES = ["src", "alt", "title", "cite", "href"];
//removed with their content, the other ones are only unwrapped
var NOTE_REMOVED_TAGS = ["script", "style", "iframe", "object", "embed", "template", "noscript", "svg", "math", "link", "meta", "base", "title"];

function isSafeNoteUrl(value, attribute) {
    //browsers ignore spaces and control characters inside the scheme
    const url = value.replace(/[\u0000-\u0020]/g, "").toLowerCase();
    if (/^(javascript|vbscript):/.test(url)) return false;
    if (url.startsWith("data:")) return attribute === "src" && /^data:image\/(png|jpeg|gif|webp);/.test(url);
    return true;
}

/**
 * Only what a note can contain. Used for what is pasted, for undo and redo and for the
 * imported notes.
 */
function cleanNoteHtml(html) {
    if (!html) return "";
    //a document made by DOMParser runs no script and loads no image
    const page = new DOMParser().parseFromString("<body>" + html, "text/html");
    const clean = (parent) => {
        Array.from(parent.childNodes).forEach((node) => {
            if (node.nodeType === 3) return;
            if (node.nodeType !== 1 || NOTE_REMOVED_TAGS.includes(node.tagName.toLowerCase())) {
                node.remove();
                return;
            }
            clean(node);
            const tag = node.tagName.toLowerCase();
            if (!NOTE_ALLOWED_TAGS.includes(tag)) {
                const span = page.createElement("span");
                span.append(...node.childNodes);
                node.replaceWith(span);
                return;
            }
            Array.from(node.attributes).forEach((attribute) => {
                const name = attribute.name.toLowerCase();
                const isColour = tag === "span" && name === NOTE_TEXT_COLOUR_ATTRIBUTE && NOTE_TEXT_COLOURS.includes(attribute.value);
                const isAllowed = NOTE_ALLOWED_ATTRIBUTES.includes(name) && (!["src", "href", "cite"].includes(name) || isSafeNoteUrl(attribute.value, name));
                if (!isColour && !isAllowed) node.removeAttribute(attribute.name);
            });
        });
    };
    clean(page.body);
    return page.body.innerHTML;
}

/**
 * The text of a saved note, ready to be shown: only what could run code is removed, all the
 * rest stays exactly as it was saved
 */
function safeNoteHtml(html) {
    if (!html) return "";
    const page = new DOMParser().parseFromString("<body>" + html, "text/html");
    let changed = false;
    page.body.querySelectorAll("*").forEach((node) => {
        if (NOTE_REMOVED_TAGS.includes(node.tagName.toLowerCase()) || node.tagName.toLowerCase() === "form") {
            node.remove();
            changed = true;
            return;
        }
        Array.from(node.attributes).forEach((attribute) => {
            const name = attribute.name.toLowerCase();
            if (name.startsWith("on") || name === "srcdoc" || name === "formaction" || (["src", "href", "cite"].includes(name) && !isSafeNoteUrl(attribute.value, name))) {
                node.removeAttribute(attribute.name);
                changed = true;
            }
        });
    });
    return changed ? page.body.innerHTML : html;
}

/**
 * While somebody writes, the browsers add their own styles to the text ("font-size", "font"):
 * they are taken away here, without touching the text and the cursor
 */
function tidyNoteElement(root) {
    root.querySelectorAll("font, [style], [class], [color], [face], [size]").forEach((element) => {
        ["style", "class", "color", "face", "size"].forEach((name) => element.removeAttribute(name));
        if (!["FONT", "SPAN"].includes(element.tagName) || element.attributes.length > 0) return;
        const selection = root.ownerDocument.getSelection();
        const range = selection && selection.rangeCount > 0 ? selection.getRangeAt(0) : null;
        const keep = range !== null && element.contains(range.startContainer) && range.startContainer !== element && range.endContainer !== element
            ? [range.startContainer, range.startOffset, range.endContainer, range.endOffset] : null;
        element.replaceWith(...element.childNodes);
        if (keep !== null) selection.setBaseAndExtent(...keep);
    });
}

/**
 * Plain text of a note, for the previews and the search
 */
function noteHtmlToText(html) {
    if (!html) return "";
    const page = new DOMParser().parseFromString("<body>" + html, "text/html");
    page.querySelectorAll("script, style").forEach((node) => node.remove());
    page.querySelectorAll("br").forEach((node) => node.replaceWith("\n"));
    //a block starts on its own line, also after some text
    page.querySelectorAll("div, p, ul, ol, li, h1, h2, h3, h4, h5, h6, blockquote").forEach((node) => {
        node.before("\n");
        node.append("\n");
    });
    return page.body.textContent.replace(/[^\S\n]+/g, " ").replace(/ ?\n[ \n]*/g, "\n").trim();
}

/* ---------- Formatting which the browser has no command for ---------- */

/** What the next typed character has to have, when nothing is selected */
var notePendingFormat = null;

function getNoteSelectionRange(root) {
    const selection = root.ownerDocument.getSelection();
    if (!selection || selection.rangeCount === 0) return null;
    const range = selection.getRangeAt(0);
    return root.contains(range.commonAncestorContainer) ? range : null;
}

/**
 * The text nodes of the selection. The ones selected only in part are split.
 */
function getSelectedNoteTexts(root, range) {
    let start = range.startContainer;
    let startOffset = range.startOffset;
    let end = range.endContainer;
    let endOffset = range.endOffset;
    const texts = [];
    const walker = root.ownerDocument.createTreeWalker(root, 4);
    while (walker.nextNode()) if (range.intersectsNode(walker.currentNode)) texts.push(walker.currentNode);
    return texts.map((text) => {
        const from = text === start ? startOffset : 0;
        const to = text === end ? endOffset : text.length;
        if (to <= from) return null;
        if (to < text.length) text.splitText(to);
        return from > 0 ? text.splitText(from) : text;
    }).filter((text) => text !== null);
}

function selectNoteTexts(root, texts) {
    if (texts.length === 0) return;
    const range = root.ownerDocument.createRange();
    range.setStart(texts[0], 0);
    range.setEnd(texts[texts.length - 1], texts[texts.length - 1].length);
    const selection = root.ownerDocument.getSelection();
    selection.removeAllRanges();
    selection.addRange(range);
}

/**
 * Take a node out of one of its ancestors: the rest of the ancestor stays on the two sides
 */
function isolateFromNoteElement(node, ancestor) {
    let current = node;
    while (current.parentNode !== ancestor) {
        //split every level between the node and the ancestor
        const parent = current.parentNode;
        [["previousSibling", "before"], ["nextSibling", "after"]].forEach(([sibling, position]) => {
            if (current[sibling] === null) return;
            const copy = parent.cloneNode(false);
            while (current[sibling] !== null) {
                if (sibling === "previousSibling") copy.prepend(current.previousSibling);
                else copy.append(current.nextSibling);
            }
            parent[position](copy);
        });
        current = parent;
    }
    const before = ancestor.cloneNode(false);
    while (current.previousSibling !== null) before.prepend(current.previousSibling);
    if (before.hasChildNodes()) ancestor.before(before);
    const after = ancestor.cloneNode(false);
    while (current.nextSibling !== null) after.append(current.nextSibling);
    if (after.hasChildNodes()) ancestor.after(after);
    ancestor.replaceWith(current);
}

function getNoteTextElement(node, root, matches) {
    let element = node.nodeType === 1 ? node : node.parentNode;
    while (element && element !== root) {
        if (matches(element)) return element;
        element = element.parentNode;
    }
    return null;
}

function isNoteColourElement(element) {
    return element.tagName === "SPAN" && element.hasAttribute(NOTE_TEXT_COLOUR_ATTRIBUTE);
}

/**
 * Join the elements next to each other which have the same format
 */
function joinNoteElements(root, matches) {
    Array.from(root.querySelectorAll("*")).filter(matches).forEach((element) => {
        if (!element.isConnected) return;
        if (!element.hasChildNodes()) {
            element.remove();
            return;
        }
        while (element.nextSibling && element.nextSibling.nodeType === 1 && matches(element.nextSibling) && element.nextSibling.tagName === element.tagName
        && element.nextSibling.getAttribute(NOTE_TEXT_COLOUR_ATTRIBUTE) === element.getAttribute(NOTE_TEXT_COLOUR_ATTRIBUTE)) {
            const next = element.nextSibling;
            element.append(...next.childNodes);
            next.remove();
        }
    });
}

function createNoteColourElement(root, colour) {
    const span = root.ownerDocument.createElement("span");
    span.setAttribute(NOTE_TEXT_COLOUR_ATTRIBUTE, colour);
    return span;
}

/**
 * Colour of the selected text, or of the text which is going to be typed
 * @param colour {string} - one of NOTE_TEXT_COLOURS, "" for the normal colour
 * @returns {boolean} - true if the note has been changed
 */
function setNoteTextColour(root, colour) {
    if (colour !== "" && !NOTE_TEXT_COLOURS.includes(colour)) return false;
    const range = getNoteSelectionRange(root);
    if (range === null) return false;
    if (range.collapsed) {
        setNotePendingFormat(root, {colour: colour});
        return false;
    }
    root.normalize();
    const texts = getSelectedNoteTexts(root, range);
    texts.forEach((text) => {
        let element = getNoteTextElement(text, root, isNoteColourElement);
        while (element !== null) {
            isolateFromNoteElement(text, element);
            element = getNoteTextElement(text, root, isNoteColourElement);
        }
        if (colour !== "" && text.data.trim() !== "") {
            const span = createNoteColourElement(root, colour);
            text.replaceWith(span);
            span.append(text);
        }
    });
    joinNoteElements(root, isNoteColourElement);
    selectNoteTexts(root, texts);
    return true;
}

/**
 * Add or remove "mark", "code", "small", "big" on the selected text, keeping all its other formats
 * @returns {boolean} - true if the note has been changed
 */
function toggleNoteTag(root, tag) {
    const range = getNoteSelectionRange(root);
    if (range === null) return false;
    const matches = (element) => element.tagName === tag.toUpperCase();
    if (range.collapsed) {
        const pending = notePendingFormat !== null && notePendingFormat.tags[tag] !== undefined ? notePendingFormat.tags[tag] : getNoteTextElement(range.startContainer, root, matches) !== null;
        setNotePendingFormat(root, {tag: tag, on: !pending});
        return false;
    }
    root.normalize();
    const texts = getSelectedNoteTexts(root, range);
    const written = texts.filter((text) => text.data.trim() !== "");
    const remove = written.length > 0 && written.every((text) => getNoteTextElement(text, root, matches) !== null);
    texts.forEach((text) => {
        let element = getNoteTextElement(text, root, matches);
        if (remove) {
            while (element !== null) {
                isolateFromNoteElement(text, element);
                element = getNoteTextElement(text, root, matches);
            }
        } else if (element === null && text.data.trim() !== "") {
            //outside of the colour, so a highlighted word stays in one piece
            let node = text;
            while (node.parentNode !== root && isNoteColourElement(node.parentNode) && node.parentNode.childNodes.length === 1) node = node.parentNode;
            const wrapper = root.ownerDocument.createElement(tag);
            node.replaceWith(wrapper);
            wrapper.append(node);
        }
    });
    joinNoteElements(root, matches);
    selectNoteTexts(root, texts);
    return true;
}

function setNotePendingFormat(root, change) {
    if (notePendingFormat === null) notePendingFormat = {colour: undefined, tags: {}};
    if (change.colour !== undefined) notePendingFormat.colour = change.colour;
    if (change.tag !== undefined) notePendingFormat.tags[change.tag] = change.on;
    root.focus();
    root.dispatchEvent(new CustomEvent("note-format"));
}

function clearNotePendingFormat() {
    notePendingFormat = null;
}

/**
 * Write the typed text with the format chosen when nothing was selected
 */
function insertNotePendingText(root, data) {
    const pending = notePendingFormat;
    notePendingFormat = null;
    const range = getNoteSelectionRange(root);
    if (pending === null || range === null) return false;
    const text = root.ownerDocument.createTextNode(data);
    range.insertNode(text);
    const outOf = (matches) => {
        let element = getNoteTextElement(text, root, matches);
        while (element !== null) {
            isolateFromNoteElement(text, element);
            element = getNoteTextElement(text, root, matches);
        }
    };
    const wrap = (element) => {
        text.replaceWith(element);
        element.append(text);
    };
    if (pending.colour !== undefined) {
        outOf(isNoteColourElement);
        if (pending.colour !== "") wrap(createNoteColourElement(root, pending.colour));
    }
    for (const tag in pending.tags) {
        const matches = (element) => element.tagName === tag.toUpperCase();
        if (!pending.tags[tag]) outOf(matches);
        else if (getNoteTextElement(text, root, matches) === null) wrap(root.ownerDocument.createElement(tag));
    }
    root.querySelectorAll("span[" + NOTE_TEXT_COLOUR_ATTRIBUTE + "]:empty, mark:empty, code:empty, small:empty, big:empty").forEach((element) => element.remove());
    const caret = root.ownerDocument.createRange();
    caret.setStart(text, text.length);
    caret.collapse(true);
    const selection = root.ownerDocument.getSelection();
    selection.removeAllRanges();
    selection.addRange(caret);
    root.dispatchEvent(new InputEvent("input", {bubbles: true, inputType: "insertText", data: data}));
    return true;
}

/**
 * To be called once on the element with the text of the note
 */
function listenNoteFormat(root) {
    root.addEventListener("beforeinput", (event) => {
        if (notePendingFormat === null) return;
        if (event.inputType === "insertText" && event.data) {
            event.preventDefault();
            insertNotePendingText(root, event.data);
        }
    });
    root.addEventListener("pointerdown", clearNotePendingFormat);
    root.addEventListener("keydown", (event) => {
        if (/^(Arrow|Home|End|Page|Escape)/.test(event.key)) clearNotePendingFormat();
    });
}

/**
 * The formats of the text where the cursor is
 * @returns {{bold, italic, underline, strikethrough, colour, mark, code, small, big, sub, sup, a, ul, ol, heading}}
 */
function getNoteFormat(root) {
    const range = getNoteSelectionRange(root);
    const format = {colour: "", heading: ""};
    if (range === null) return format;
    let node = range.startContainer;
    //the cursor at the end of a text, with the selection starting from the next one
    if (!range.collapsed && node.nodeType === 3 && range.startOffset === node.length) {
        const walker = root.ownerDocument.createTreeWalker(root, 4);
        walker.currentNode = node;
        if (walker.nextNode()) node = walker.currentNode;
    } else if (node.nodeType === 1 && node.childNodes[range.startOffset]) {
        node = node.childNodes[range.startOffset];
    }
    const names = {B: "bold", STRONG: "bold", I: "italic", EM: "italic", U: "underline", S: "strikethrough", STRIKE: "strikethrough", MARK: "mark", CODE: "code", SMALL: "small", BIG: "big", SUB: "sub", SUP: "sup", A: "a", UL: "ul", OL: "ol"};
    for (let element = node; element && element !== root; element = element.parentNode) {
        if (element.nodeType !== 1) continue;
        if (names[element.tagName]) format[names[element.tagName]] = true;
        if (/^H[1-6]$/.test(element.tagName)) format.heading = element.tagName.toLowerCase();
        if (format.colour === "" && isNoteColourElement(element)) format.colour = element.getAttribute(NOTE_TEXT_COLOUR_ATTRIBUTE);
    }
    if (notePendingFormat !== null) {
        if (notePendingFormat.colour !== undefined) format.colour = notePendingFormat.colour;
        for (const tag in notePendingFormat.tags) format[tag] = notePendingFormat.tags[tag];
    }
    return format;
}

const NOTE_BLOCKS = /^(H[1-6]|LI|UL|OL|P|DIV|BLOCKQUOTE|PRE|TABLE)$/;
const NOTE_INLINE_FORMATS = "b, strong, i, em, u, s, strike, del, mark, code, small, big, sub, sup, span, font";

/**
 * Take the formats away from the line of the cursor, and the link if the cursor is in one
 * @returns {boolean} - true if there was something to take away
 */
function clearNoteLineFormat(root, range) {
    const isBlock = (node) => node.nodeType === Node.ELEMENT_NODE && NOTE_BLOCKS.test(node.tagName);
    const link = getNoteTextElement(range.startContainer, root, (element) => element.tagName === "A");
    const heading = getNoteTextElement(range.startContainer, root, (element) => /^H[1-6]$/.test(element.tagName));
    let container = range.startContainer;
    while (container !== root && !isBlock(container)) container = container.parentNode;
    let node = range.startContainer === container ? container.childNodes[Math.min(range.startOffset, container.childNodes.length - 1)] : range.startContainer;
    if (node === undefined) return false;
    while (node.parentNode !== container) node = node.parentNode;
    //the line goes from a <br> or a block to the next one
    const isEnd = (other) => other === null || other.nodeName === "BR" || isBlock(other);
    const line = isEnd(node) ? [] : [node];
    for (let other = node.previousSibling; !isEnd(other); other = other.previousSibling) line.unshift(other);
    if (line.length > 0) for (let other = node.nextSibling; !isEnd(other); other = other.nextSibling) line.push(other);
    const formats = line.filter((part) => part.nodeType === Node.ELEMENT_NODE)
        .flatMap((part) => [part, ...part.querySelectorAll("*")]).filter((part) => part === link || part.matches(NOTE_INLINE_FORMATS));
    formats.forEach((part) => part.replaceWith(...part.childNodes));
    if (heading !== null) {
        const plain = root.ownerDocument.createElement("div");
        plain.append(...heading.childNodes);
        heading.replaceWith(plain);
    }
    root.normalize();
    return formats.length > 0 || heading !== null;
}

/**
 * Heading of the line with the cursor: the same one again takes it away
 */
function toggleNoteHeading(root, tag) {
    const range = getNoteSelectionRange(root);
    if (range === null) return false;
    const heading = getNoteTextElement(range.startContainer, root, (element) => /^H[1-6]$/.test(element.tagName));
    const same = heading !== null && heading.tagName === tag.toUpperCase();
    root.ownerDocument.execCommand("formatBlock", false, same ? "div" : tag);
    return true;
}
