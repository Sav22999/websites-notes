import { beforeEach, describe, expect, it, vi } from "vitest";
import { NoteEditor, normalizeLink } from "../src/editor/NoteEditor";

let root: HTMLElement;
let editor: NoteEditor;
let saved: string[];

/** Select some text by what it says */
function select(text: string, end = text) {
  const point = (search: string, after: boolean): [Node, number] => {
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    while (walker.nextNode()) {
      const index = (walker.currentNode as Text).data.indexOf(search);
      if (index !== -1) return [walker.currentNode, after ? index + search.length : index];
    }
    throw new Error(`"${search}" not found in ${root.innerHTML}`);
  };
  document.getSelection()!.setBaseAndExtent(...point(text, false), ...point(end, true));
  document.dispatchEvent(new Event("selectionchange"));
}
function caretAfter(text: string) {
  select(text);
  document.getSelection()!.collapseToEnd();
  document.dispatchEvent(new Event("selectionchange"));
}
function type(text: string) {
  const range = document.getSelection()!.getRangeAt(0);
  const node = range.startContainer as Text;
  const offset = range.startOffset;
  node.insertData(offset, text);
  document.getSelection()!.collapse(node, offset + text.length);
  root.dispatchEvent(new InputEvent("input", { inputType: "insertText", bubbles: true }));
}

beforeEach(() => {
  vi.useFakeTimers();
  document.body.innerHTML = '<div contenteditable="true" tabindex="0"></div>';
  root = document.body.firstElementChild as HTMLElement;
  saved = [];
  editor = new NoteEditor(root, { onChange: (html) => saved.push(html) });
});

describe("inline formats", () => {
  it("adds and removes a format on the selected word", () => {
    editor.setHtml("una nota di prova");
    select("nota");
    editor.toggle("bold");
    expect(editor.getHtml()).toBe("una <b>nota</b> di prova");
    expect(editor.state.bold).toBe(true);
    editor.toggle("bold");
    expect(editor.getHtml()).toBe("una nota di prova");
  });

  it("completes a format already on a part of the selection, in one element", () => {
    editor.setHtml("una <b>nota</b> di prova");
    select("una", "prova");
    editor.toggle("bold");
    expect(editor.getHtml()).toBe("<b>una nota di prova</b>");
  });

  it("recognises the tags written by the extension", () => {
    editor.setHtml("<strong>uno</strong> <em>due</em> <strike>tre</strike>");
    select("uno");
    editor.toggle("bold");
    select("tre");
    editor.toggle("strike");
    expect(editor.getHtml()).toBe("uno <em>due</em> tre");
  });

  it("takes only a part out of a format, across nested elements", () => {
    editor.setHtml("<b>uno <i>due tre</i> quattro</b>");
    select("due");
    editor.toggle("bold");
    expect(editor.getHtml()).toBe("<b>uno </b><i>due</i><b><i> tre</i> quattro</b>");
  });

  it("works across the items of a list without breaking it", () => {
    editor.setHtml("<ul><li>uno</li><li>due</li></ul>");
    select("uno", "due");
    editor.toggle("highlight");
    expect(editor.getHtml()).toBe("<ul><li><mark>uno</mark></li><li><mark>due</mark></li></ul>");
  });

  it("applies a format to what is typed after pressing the button", () => {
    editor.setHtml("ciao ");
    caretAfter("ciao ");
    editor.toggle("bold");
    type("mondo");
    expect(editor.getHtml()).toBe("ciao <b>mondo</b>");
  });
});

describe("text colour", () => {
  it("saves the name of the colour, one at a time, and removes it with null", () => {
    editor.setHtml("una nota di prova");
    select("nota di");
    editor.setColor("red");
    expect(editor.getHtml()).toBe('una <span data-text-color="red">nota di</span> prova');
    select("di");
    editor.setColor("blue");
    expect(editor.getHtml()).toBe('una <span data-text-color="red">nota </span><span data-text-color="blue">di</span> prova');
    expect(editor.state.color).toBe("blue");
    select("una", "prova");
    editor.setColor(null);
    expect(editor.getHtml()).toBe("una nota di prova");
  });
});

describe("code, links and clear", () => {
  it("makes inline code, and a block when there are more lines", () => {
    editor.setHtml("usa auto-fit qui");
    select("auto-fit");
    editor.toggleCode();
    expect(editor.getHtml()).toBe("usa <code>auto-fit</code> qui");
    editor.setHtml("uno<br>due<br>tre");
    select("uno", "due");
    editor.toggleCode();
    expect(editor.getHtml()).toBe("<code>uno<br>due</code><br>tre");
    editor.toggleCode();
    expect(editor.getHtml()).toBe("uno<br>due<br>tre");
  });

  it("writes a block of code line by line and goes out of it with an empty line", () => {
    const enter = () => root.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true, cancelable: true }));
    editor.setHtml("prima ");
    caretAfter("prima ");
    editor.toggleCode();
    type("x");
    expect(editor.getHtml()).toBe("prima <code>x<br></code>");
    enter();
    expect(editor.getHtml()).toBe("prima <code>x<br><br></code>");
    enter();
    expect(editor.getHtml()).toBe("prima <code>x<br></code><div><br></div>");
  });

  it("does not put what is typed after a link inside it", () => {
    editor.setHtml('la <a href="https://a.it">guida</a>');
    caretAfter("guida");
    editor.toggle("bold");
    type(" forte");
    expect(editor.getHtml()).toBe('la <a href="https://a.it">guida</a><b> forte</b>');
  });

  it("adds, edits and removes a link, and refuses an unsafe address", () => {
    editor.setHtml("vedi la guida");
    select("guida");
    expect(editor.setLink("javascript:alert(1)", "guida")).toBe(false);
    expect(editor.setLink("notefox.eu", "guida")).toBe(true);
    expect(editor.getHtml()).toBe('vedi la <a href="https://notefox.eu">guida</a>');
    expect(editor.readLink()).toEqual({ url: "https://notefox.eu", text: "guida", exists: true });
    editor.setLink("https://www.notefox.eu/help", "aiuto");
    expect(editor.getHtml()).toBe('vedi la <a href="https://www.notefox.eu/help">aiuto</a>');
    editor.removeLink();
    expect(editor.getHtml()).toBe("vedi la aiuto");
  });

  it("clears every format of the selection", () => {
    editor.setHtml('<b>uno <mark>due</mark></b> <span data-text-color="red">tre</span> <a href="https://a.it">quattro</a>');
    select("uno", "quattro");
    editor.clearFormatting();
    expect(editor.getHtml()).toBe("uno due tre quattro");
  });
});

describe("history and saving", () => {
  it("undoes and repeats the changes, and a typed word at once", () => {
    editor.setHtml("ciao");
    caretAfter("ciao");
    type(" a");
    type(" tutti");
    select("ciao");
    vi.advanceTimersByTime(2000);
    editor.toggle("bold");
    expect(editor.getHtml()).toBe("<b>ciao</b> a tutti");
    editor.undo();
    expect(editor.getHtml()).toBe("ciao a tutti");
    editor.undo();
    expect(editor.getHtml()).toBe("ciao");
    expect(editor.state.canUndo).toBe(false);
    editor.redo();
    editor.redo();
    expect(editor.getHtml()).toBe("<b>ciao</b> a tutti");
    expect(editor.state.canRedo).toBe(false);
  });

  it("saves clean HTML, once, shortly after the last change", () => {
    editor.setHtml("ciao");
    select("ciao");
    editor.toggle("bold");
    editor.toggle("italic");
    expect(saved).toEqual([]);
    vi.advanceTimersByTime(300);
    expect(saved).toEqual(["<b><i>ciao</i></b>"]);
  });

  it("saves what is waiting when the note is left", () => {
    editor.setHtml("ciao");
    select("ciao");
    editor.toggle("bold");
    editor.destroy();
    expect(saved).toEqual(["<b>ciao</b>"]);
  });

  it("accepts a change made on another device without calling it a change of this one", () => {
    editor.setHtml("ciao");
    editor.updateHtml("ciao a tutti<script>alert(1)</script>");
    vi.advanceTimersByTime(300);
    expect(editor.getHtml()).toBe("ciao a tutti");
    expect(saved).toEqual([]);
  });

  it("does not lose what is being written when the note changes on another device", () => {
    editor.setHtml("ciao");
    caretAfter("ciao");
    type(" mondo");
    vi.advanceTimersByTime(100);
    editor.updateHtml("ciao a tutti");
    expect(editor.getHtml()).toBe("ciao mondo");
    expect(saved).toEqual(["ciao mondo"]);
    // Nothing is waiting now: the next change of the other device is shown
    editor.updateHtml("ciao a tutti e due");
    expect(editor.getHtml()).toBe("ciao a tutti e due");

    root.dispatchEvent(new Event("compositionstart"));
    caretAfter("due");
    type("´");
    editor.updateHtml("altro");
    expect(editor.getHtml()).toBe("ciao a tutti e due´");
    root.dispatchEvent(new Event("compositionend"));
  });

  it("does not save an invisible character", () => {
    editor.setHtml("ciao");
    caretAfter("ciao");
    editor.toggle("bold");
    vi.advanceTimersByTime(300);
    expect(saved.join("")).not.toContain("\u200B");
  });
});

it("understands the addresses written by hand", () => {
  expect(normalizeLink("notefox.eu")).toBe("https://notefox.eu");
  expect(normalizeLink(" http://a.it/b ")).toBe("http://a.it/b");
  expect(normalizeLink("localhost:8080/x")).toBe("https://localhost:8080/x");
  expect(normalizeLink("giulia@example.com")).toBe("mailto:giulia@example.com");
  expect(normalizeLink("javascript:alert(1)")).toBe("");
  expect(normalizeLink("")).toBe("");
});
