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

describe("pictures in the text", () => {
  const PNG = "data:image/png;base64,iVBORw0KGgo=";
  const long = (letter: string) => `data:image/png;base64,${letter.repeat(400)}`;
  let problems: string[];
  let room: number;
  let bitmap: { width: number; height: number } | null;
  let canvas: string[];
  const file = (type = "image/png", size = 10) => new File([new Uint8Array(size)], "a", { type });
  const transfer = (files: File[], texts: Record<string, string> = {}) =>
    ({ files, types: [...Object.keys(texts), ...(files.length ? ["Files"] : [])], getData: (type: string) => texts[type] ?? "", dropEffect: "none" });
  const fire = (type: string, field: string, data: unknown) => {
    const event = Object.assign(new Event(type, { bubbles: true, cancelable: true }), { [field]: data });
    root.dispatchEvent(event);
    return event;
  };
  const paste = async (files: File[], texts?: Record<string, string>) => {
    const event = fire("paste", "clipboardData", transfer(files, texts));
    await settle();
    return event;
  };
  const settle = () => vi.waitFor(() => { if (busy > 0) throw new Error("busy"); });
  let busy = 0;

  beforeEach(() => {
    vi.useRealTimers();
    problems = [];
    room = Number.POSITIVE_INFINITY;
    bitmap = { width: 100, height: 50 };
    canvas = [];
    Object.defineProperty(root, "isContentEditable", { value: true, configurable: true });
    vi.stubGlobal("createImageBitmap", async () => { if (!bitmap) throw new Error("not a picture"); return bitmap; });
    vi.stubGlobal("URL", Object.assign(URL, { createObjectURL: () => "blob:x", revokeObjectURL: () => undefined }));
    // jsdom loads no picture
    vi.stubGlobal("Image", class { onerror?: () => void; set src(_: string) { setTimeout(() => this.onerror?.()); } });
    vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue({ drawImage: () => undefined, fillRect: () => undefined } as never);
    vi.spyOn(HTMLCanvasElement.prototype, "toDataURL").mockImplementation(function (this: HTMLCanvasElement, type?: string, quality?: number) {
      canvas.push(`${this.width}x${this.height} ${type} ${quality}`);
      // Like WebKit: no WebP. A PNG is too large, and so is a JPEG of the best quality
      return type === "image/webp" ? `data:image/png;base64,${"A".repeat(300_000)}` : `data:image/jpeg;base64,${"A".repeat(quality! > 0.7 ? 300_000 : 100)}`;
    });
    editor.destroy();
    editor = new NoteEditor(root, { onChange: (html) => saved.push(html), onImageProblem: (problem) => problems.push(problem), hasRoomFor: (length) => length <= room });
    const { insertImages } = editor;
    editor.insertImages = (sources) => { busy++; return insertImages.call(editor, sources).finally(() => busy--); };
    editor.setHtml("prima dopo");
    root.focus();
    caretAfter("prima");
  });

  it("puts a pasted picture where the caret is, as the add-on writes it", async () => {
    const event = await paste([file()]);
    expect(event.defaultPrevented).toBe(true);
    expect(editor.getHtml()).toMatch(/^prima<img src="data:image\/png;base64,[A-Za-z0-9+/=]+"> dopo$/);
    editor.undo();
    expect(editor.getHtml()).toBe("prima dopo");
    editor.redo();
    expect(editor.getHtml()).toContain("<img");
  });

  it("brings what is pasted on the screen, but not under the eyes of who is writing somewhere else", async () => {
    const shown: string[] = [];
    Element.prototype.scrollIntoView = function (this: Element) { shown.push(this.tagName); };
    await paste([file()]);
    await paste([], { "text/plain": "text" });
    expect(shown).toEqual(["IMG", "SPAN"]);
    expect(editor.getHtml()).not.toContain("span");
    const pasted = paste([file()]);
    caretAfter("dopo");
    await pasted;
    expect(shown).toHaveLength(2);
    Reflect.deleteProperty(Element.prototype, "scrollIntoView");
  });

  it("makes a large picture small, and writes it as JPEG where there is no WebP", async () => {
    bitmap = { width: 3024, height: 1964 };
    await paste([file("image/png", 500)]);
    expect(editor.getHtml()).toContain('<img src="data:image/jpeg;base64,');
    expect(canvas).toEqual(["1200x779 image/webp 0.85", "1200x779 image/jpeg 0.85", "1200x779 image/jpeg 0.7"]);
  });

  it("uses the picture when its HTML could not be shown, and the HTML in the other cases", async () => {
    await paste([file()], { "text/html": '<img src="http://localhost/a.png">' });
    expect(editor.getHtml()).toContain('<img src="data:image/png');
    editor.setHtml("x");
    caretAfter("x");
    await paste([file()], { "text/html": '<img src="https://example.com/a.png" class="b">' });
    expect(editor.getHtml()).toBe('x<img src="https://example.com/a.png">');
    editor.setHtml("x");
    caretAfter("x");
    await paste([file()], { "text/html": "<b>cella</b>" });
    expect(editor.getHtml()).toBe("x<b>cella</b>");
  });

  it("goes where the caret was, and who goes on writing keeps the caret", async () => {
    const pasted = paste([file()]);
    caretAfter("dopo");
    type(" ancora");
    await pasted;
    expect(editor.getHtml()).toMatch(/^prima<img [^>]+> dopo ancora$/);
    type("!");
    expect(editor.getHtml()).toMatch(/ dopo ancora!$/);
  });

  it("says why a picture is not in the text", async () => {
    bitmap = null;
    await paste([file()]);
    bitmap = { width: 100, height: 50 };
    room = 20;
    await paste([file()]);
    room = 1e6;
    const pasted = paste([file()]);
    editor.setHtml("un'altra nota");
    await pasted;
    expect(problems).toEqual(["not-valid", "too-large", "gone"]);
    expect(editor.getHtml()).toBe("un'altra nota");
  });

  it("leaves a block of code before writing the picture", async () => {
    editor.setHtml("<code>riga</code>");
    caretAfter("riga");
    await paste([file()]);
    expect(editor.getHtml()).toMatch(/^<code>riga<\/code><img /);
  });

  it("takes a picture dropped from another app, not what is moved inside the text", async () => {
    const over = fire("dragover", "dataTransfer", transfer([file()]));
    expect([over.defaultPrevented, root.hasAttribute("data-drop")]).toEqual([true, true]);
    expect(fire("drop", "dataTransfer", transfer([file("image/jpeg")])).defaultPrevented).toBe(true);
    await settle();
    expect(root.hasAttribute("data-drop")).toBe(false);
    expect(editor.getHtml()).toContain('<img src="data:image/jpeg');
    fire("dragstart", "dataTransfer", transfer([]));
    expect(fire("drop", "dataTransfer", transfer([file()])).defaultPrevented).toBe(false);
    fire("drop", "dataTransfer", transfer([file("application/pdf")]));
    expect(problems).toEqual(["not-valid"]);
  });

  it("undoes and redoes with the right pictures, which are kept only once", () => {
    editor.setHtml(`a<img src="${long("A")}">b<img src="${PNG}">`);
    caretAfter("b");
    for (const letter of "cdef") {
      type(letter);
      editor.toggle("bold");
    }
    const steps = JSON.stringify((editor as unknown as { history: { steps: unknown } }).history.steps);
    expect(steps).not.toContain("AAAA");
    while (editor.state.canUndo) editor.undo();
    expect(editor.getHtml()).toBe(`a<img src="${long("A")}">b<img src="${PNG}">`);
    editor.redo();
    expect(editor.getHtml()).toContain(long("A"));
  });
});
