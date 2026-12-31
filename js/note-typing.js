/**
 * Writing in a note: undo and redo, formats, paste and keyboard shortcuts. The same in the
 * popup, in "All notes" and in the sticky notes.
 * What the formats do to the text is in js/note-html.js
 */

const NOTE_HISTORY_MAX = 200;
//while typing, the changes made in this time are undone together, but not more than some seconds of them
const NOTE_TYPING_TIME = 800;
const NOTE_TYPING_MAX = 4000;

/**
 * @param element {HTMLElement} - the contenteditable element
 * @param onchange {function()} - called after every change of the text
 * @param onrefresh {function()} - called when the formats of the text at the cursor may be different
 * @param openLink {function()} - called by the shortcut of the links
 */
function createNoteTyping(element, {onchange, onrefresh = () => {}, openLink = () => {}}) {
    let history = [];
    let position = 0;
    let lastTyping = 0;
    let firstTyping = 0;
    let composing = false;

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
        const join = typing && position > 0 && position === history.length - 1 && now - lastTyping < NOTE_TYPING_TIME && now - firstTyping < NOTE_TYPING_MAX;
        history.length = position + 1;
        if (join) history[position] = {html: html, caret: getCaret()};
        else {
            history.push({html: html, caret: getCaret()});
            if (history.length > NOTE_HISTORY_MAX) history.shift();
            position = history.length - 1;
            firstTyping = now;
        }
        lastTyping = typing ? now : 0;
    };

    const changed = (typing = false) => {
        tidyNoteElement(element);
        record(typing);
        onrefresh();
        onchange();
    };

    const goTo = (index) => {
        if (history[index] === undefined) return;
        position = index;
        lastTyping = 0;
        element.innerHTML = cleanNoteHtml(history[position].html);
        //the same text written in another way isn't a new change
        history[position].html = element.innerHTML;
        setCaret(history[position].caret);
        onrefresh();
        onchange();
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
        else onrefresh();
    };
    const colour = (name) => {
        element.focus();
        if (setNoteTextColour(element, name)) changed();
        else onrefresh();
    };
    const heading = (name) => {
        element.focus();
        toggleNoteHeading(element, name);
        changed();
    };

    /* ---------- Events ---------- */

    element.addEventListener("compositionstart", () => composing = true);
    element.addEventListener("compositionend", () => {
        composing = false;
        changed(true);
    });
    element.addEventListener("input", () => {
        if (!composing) changed(true);
        else onchange();
    });
    element.addEventListener("beforeinput", (event) => {
        if (event.inputType === "historyUndo" || event.inputType === "historyRedo") {
            event.preventDefault();
            if (event.inputType === "historyUndo") undo();
            else redo();
        }
    });
    element.addEventListener("note-format", onrefresh);
    document.addEventListener("selectionchange", () => {
        if (document.activeElement === element) onrefresh();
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
    let dragged = null; //the text of this note which is being dragged
    element.addEventListener("dragstart", () => {
        const range = getNoteSelectionRange(element);
        dragged = range !== null && !range.collapsed ? range.cloneRange() : null;
    });
    document.addEventListener("dragend", () => dragged = null);
    element.addEventListener("drop", (event) => {
        const html = event.dataTransfer.getData("text/html");
        if (html === "") return;
        event.preventDefault();
        const place = document.caretPositionFromPoint ? document.caretPositionFromPoint(event.clientX, event.clientY) : null;
        const isInside = place !== null && element.contains(place.offsetNode);
        const moved = dragged;
        dragged = null;
        //as everywhere, with Ctrl (Alt on Mac) it's copied and not moved
        if (moved !== null && isInside && !event.ctrlKey && !event.altKey) {
            if (moved.isPointInRange(place.offsetNode, place.offset)) return;
            const target = document.createRange();
            target.setStart(place.offsetNode, place.offset);
            const selection = window.getSelection();
            selection.removeAllRanges();
            selection.addRange(moved);
            document.execCommand("delete");
            selection.collapse(target.startContainer, target.startOffset);
        } else if (isInside) window.getSelection().collapse(place.offsetNode, place.offset);
        document.execCommand("insertHTML", false, cleanNoteHtml(html));
        changed();
    });

    //what is written in another place is undone on its own
    element.addEventListener("pointerdown", () => lastTyping = 0);
    element.addEventListener("keydown", (event) => {
        if (/^(Arrow|Home|End|Page)/.test(event.key)) lastTyping = 0;
        if (!(event.ctrlKey || event.metaKey) || event.altKey || event.isComposing) return;
        const key = event.key.toLowerCase();
        const shortcuts = {
            b: () => command("bold"), i: () => command("italic"), u: () => command("underline"), s: () => command("strikethrough"),
            l: openLink, j: () => tag("mark"), y: redo, z: event.shiftKey ? redo : undo
        };
        if (shortcuts[key] === undefined || (event.shiftKey && key !== "z")) return;
        event.preventDefault();
        shortcuts[key]();
    });

    listenNoteFormat(element);
    resetHistory();

    return {
        command: command,
        tag: tag,
        colour: colour,
        heading: heading,
        undo: undo,
        redo: redo,
        canUndo: () => position > 0,
        canRedo: () => position < history.length - 1,
        changed: changed,
        getCaret: getCaret,
        setCaret: setCaret,
        setContent: (html) => {
            clearNotePendingFormat();
            element.innerHTML = safeNoteHtml(html);
            resetHistory();
            onrefresh();
        }
    };
}
