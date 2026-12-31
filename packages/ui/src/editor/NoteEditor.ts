import { shallowReactive } from "vue";
import { TEXT_COLORS, cleanNoteHtml, type TextColor } from "@notefox/core";
import { CARET_HOLDER, addFormat, closestFormat, createFormatElement, removeEmpty, removeFormat, takeTextNodes, unwrap, type InlineFormat } from "./inline";
import { NoteHistory, caretToRange, readCaret } from "./history";
import { NOTE_IMAGE_MAX_LENGTH, redrawImage, takePictures, toNoteImage } from "./images";

export type SimpleFormat = "bold" | "italic" | "underline" | "strike" | "highlight";
export const SIMPLE_FORMATS: readonly SimpleFormat[] = ["bold", "italic", "underline", "strike", "highlight"];

export interface EditorState {
  bold: boolean;
  italic: boolean;
  underline: boolean;
  strike: boolean;
  highlight: boolean;
  bullets: boolean;
  numbers: boolean;
  heading: boolean;
  code: boolean;
  link: boolean;
  color: TextColor | null;
  canUndo: boolean;
  canRedo: boolean;
  spellcheck: boolean;
}

/** Why a picture is not in the text: it cannot be read, there is no room for it, or another note was opened in the meantime */
export type ImageProblem = "not-valid" | "too-large" | "gone";

export interface NoteEditorOptions {
  onChange(html: string): void;
  onImageProblem?(problem: ImageProblem): void;
  /** Whether so many more characters can still be synchronised. Without it there is always room */
  hasRoomFor?(length: number): boolean | Promise<boolean>;
  onOpenLink?(url: string): void;
  onLinkRequest?(): void;
}

const TYPING_PAUSE = 800;
const CHANGE_DELAY = 200;
const HEADINGS = "h1,h2,h3,h4,h5,h6";
const LINE_BLOCKS = `div,p,li,blockquote,${HEADINGS}`;
/** Commands of the system (menus, keyboards of phones) which must go through this editor */
const NATIVE_FORMATS: Record<string, SimpleFormat> = {
  formatBold: "bold", formatItalic: "italic", formatUnderline: "underline", formatStrikeThrough: "strike",
};
const SHORTCUTS: Record<string, SimpleFormat> = { b: "bold", i: "italic", u: "underline" };
const SHIFT_SHORTCUTS: Record<string, SimpleFormat> = { x: "strike", h: "highlight" };

/** Give a scheme to an address written by hand. An empty string means that it cannot be a link. */
export function normalizeLink(value: string): string {
  const text = value.trim();
  if (!text) return "";
  const url = /^[a-z][a-z0-9+.-]*:/i.test(text) && !/^[^/]+:\d/.test(text) ? text : /^[^\s@/]+@[^\s@/]+$/.test(text) ? `mailto:${text}` : `https://${text}`;
  try {
    return ["http:", "https:", "mailto:", "tel:"].includes(new URL(url).protocol) ? url : "";
  } catch {
    return "";
  }
}

/** Editor of the text of a note, on a contenteditable element */
export class NoteEditor {
  readonly state: EditorState = shallowReactive({
    bold: false, italic: false, underline: false, strike: false, highlight: false, bullets: false, numbers: false,
    heading: false, code: false, link: false, color: null, canUndo: false, canRedo: false, spellcheck: true,
  });

  private history = new NoteHistory();
  private range: Range | null = null;
  private lastTyping = 0;
  private lastInput = "";
  private composing = false;
  private pending: ReturnType<typeof setTimeout> | null = null;
  private saved = "";
  private stop = new AbortController();
  /** Grows with every text which is opened: a picture still being prepared never goes in another note */
  private opened = 0;
  private dragging = false;

  constructor(readonly root: HTMLElement, private options: NoteEditorOptions) {
    const { signal } = this.stop;
    root.addEventListener("beforeinput", (event) => this.onBeforeInput(event), { signal });
    root.addEventListener("input", (event) => this.onInput(event as InputEvent), { signal });
    root.addEventListener("keydown", (event) => this.onKeyDown(event), { signal });
    root.addEventListener("paste", (event) => this.onPaste(event), { signal });
    root.addEventListener("dragstart", () => { this.dragging = true; }, { signal });
    this.document.addEventListener("dragend", () => { this.dragging = false; }, { signal });
    root.addEventListener("dragover", (event) => this.onDragOver(event), { signal });
    root.addEventListener("dragleave", () => this.showDropPlace(null), { signal });
    root.addEventListener("drop", (event) => this.onDrop(event), { signal });
    root.addEventListener("click", (event) => this.onClick(event), { signal });
    root.addEventListener("compositionstart", () => { this.composing = true; }, { signal });
    root.addEventListener("compositionend", () => { this.composing = false; this.commit(true); }, { signal });
    root.addEventListener("blur", () => this.flush(), { signal });
    this.document.addEventListener("selectionchange", () => this.readSelection(), { signal });
    this.setHtml("");
  }

  private get document(): Document { return this.root.ownerDocument; }

  destroy(): void {
    this.flush();
    this.stop.abort();
  }

  // ----- content

  /** Show another text. The history starts again. */
  setHtml(html: string): void {
    this.cancelPending();
    this.opened++;
    const clean = cleanNoteHtml(html);
    this.root.innerHTML = clean;
    this.saved = this.getHtml();
    this.range = null;
    this.history.reset(this.root.innerHTML);
    this.updateState();
  }

  /**
   * The same note changed elsewhere, for example by the synchronisation: the caret stays where it was. What is being written
   * here has the last word: it is given to onChange, and `html` is not shown. Who has to keep that text too calls flush() before
   */
  updateHtml(html: string): void {
    const clean = cleanNoteHtml(html);
    if (clean === this.saved) return;
    const { saved } = this;
    this.flush();
    if (this.saved !== saved) return;
    const caret = this.hasFocus() ? readCaret(this.root, this.range) : null;
    this.cancelPending();
    this.root.innerHTML = clean;
    this.saved = this.getHtml();
    this.history.push(this.root.innerHTML, caret);
    if (caret) this.select(caretToRange(this.root, caret));
    this.updateState();
  }

  /** Clean HTML to save */
  getHtml(): string {
    const copy = this.root.cloneNode(true) as HTMLElement;
    if (copy.textContent!.includes(CARET_HOLDER)) {
      copy.innerHTML = copy.innerHTML.replaceAll(CARET_HOLDER, "");
      removeEmpty(copy);
    }
    const html = cleanNoteHtml(copy.innerHTML);
    return html === "<br>" || html === "<div><br></div>" ? "" : html;
  }

  get isEmpty(): boolean {
    return (this.root.textContent ?? "").replaceAll(CARET_HOLDER, "") === "" && !this.root.querySelector("img,li,code");
  }

  focus(): void {
    this.root.focus();
    if (this.range) this.select(this.range);
  }

  focusEnd(): void {
    this.root.focus();
    const range = this.document.createRange();
    range.selectNodeContents(this.root);
    range.collapse(false);
    this.select(range);
  }

  /** Save now what is still waiting, also a letter whose accent is still to be chosen */
  flush(): void {
    if (this.pending === null && !this.composing) return;
    this.cancelPending();
    this.emit();
  }

  private cancelPending(): void {
    if (this.pending !== null) clearTimeout(this.pending);
    this.pending = null;
  }

  private emit(): void {
    const html = this.getHtml();
    if (html === this.saved) return;
    this.saved = html;
    this.options.onChange(html);
  }

  // ----- commands

  toggle(format: SimpleFormat): void {
    this.change(() => this.toggleInline(format));
  }

  setColor(color: TextColor | null): void {
    if (color !== null && !TEXT_COLORS.includes(color)) return;
    this.change((range) => {
      if (range.collapsed) this.formatAtCaret(range, "color", color ?? undefined);
      else {
        const nodes = takeTextNodes(this.root, range);
        if (color) addFormat(this.root, nodes, "color", color);
        else removeFormat(this.root, nodes, "color");
        this.selectNodes(nodes);
      }
    });
  }

  toggleList(kind: "bullets" | "numbers"): void {
    this.change(() => this.native(kind === "bullets" ? "insertUnorderedList" : "insertOrderedList"));
  }

  toggleHeading(): void {
    this.change((range) => {
      const heading = this.closest(this.startOf(range), HEADINGS);
      this.native("formatBlock", heading ? "<div>" : "<h2>");
    });
  }

  toggleCode(): void {
    this.change((range) => {
      const code = closestFormat(this.root, this.startOf(range), "code");
      if (code) {
        const nodes = Array.from(code.childNodes);
        unwrap(code);
        this.selectNodes(nodes);
        return;
      }
      const lines = this.linesOf(range);
      const element = this.document.createElement("code");
      lines.forEach((line, index) => {
        if (index > 0) element.append(this.document.createElement("br"));
        element.append(line);
      });
      const inside = this.document.createRange();
      if (lines.length === 0) {
        // The last <br> makes it a block since the first letter: the styles look for it
        const holder = this.document.createTextNode(CARET_HOLDER);
        element.append(holder, this.document.createElement("br"));
        range.insertNode(element);
        inside.setStart(holder, holder.length);
      } else {
        range.deleteContents();
        range.insertNode(element);
        removeEmpty(this.root);
        inside.selectNodeContents(element);
      }
      this.select(inside);
    });
  }

  clearFormatting(): void {
    this.change((range) => {
      const formats: InlineFormat[] = ["bold", "italic", "underline", "strike", "highlight", "color", "code", "link"];
      if (range.collapsed) {
        for (const format of formats) if (closestFormat(this.root, range.startContainer, format)) this.formatAtCaret(this.range!, format);
      } else {
        const nodes = takeTextNodes(this.root, range);
        for (const format of formats) removeFormat(this.root, nodes, format);
        for (const node of nodes) {
          let other = node.parentElement?.closest("small,big,sub,sup,q");
          while (other && this.root.contains(other)) {
            unwrap(other);
            other = node.parentElement?.closest("small,big,sub,sup,q");
          }
        }
        this.selectNodes(nodes);
      }
      if (this.closest(this.startOf(this.range!), HEADINGS)) this.native("formatBlock", "<div>");
      if (this.closest(this.startOf(this.range!), "ul")) this.native("insertUnorderedList");
      else if (this.closest(this.startOf(this.range!), "ol")) this.native("insertOrderedList");
    });
  }

  /** The link at the caret, or the selected text, for the window which asks the address */
  readLink(): { url: string; text: string; exists: boolean } {
    const link = closestFormat(this.root, this.range && this.startOf(this.range), "link");
    if (link) return { url: link.getAttribute("href") ?? "", text: link.textContent ?? "", exists: true };
    const text = this.range?.toString() ?? "";
    return { url: /^https?:\/\/\S+$/.test(text.trim()) ? text.trim() : "", text, exists: false };
  }

  setLink(address: string, text: string): boolean {
    const url = normalizeLink(address);
    if (!url) return false;
    this.change((range) => {
      const link = closestFormat(this.root, this.startOf(range), "link");
      if (link) {
        link.setAttribute("href", url);
        if (text && text !== link.textContent) link.textContent = text;
        this.selectNodes([link]);
      } else if (!range.collapsed && (!text || text === range.toString())) {
        const nodes = takeTextNodes(this.root, range);
        addFormat(this.root, nodes, "link", url);
        this.selectNodes(nodes);
      } else {
        const element = createFormatElement(this.document, "link", url);
        element.textContent = text || address.trim();
        range.deleteContents();
        range.insertNode(element);
        this.caretAfter(element);
      }
    });
    return true;
  }

  removeLink(): void {
    this.change((range) => {
      const link = closestFormat(this.root, this.startOf(range), "link");
      if (!link) return;
      const nodes = Array.from(link.childNodes);
      unwrap(link);
      this.selectNodes(nodes);
    });
  }

  /** Put some pictures where the caret is. They are made small first, and the user can go on writing in the meantime */
  insertImages(sources: readonly Blob[]): Promise<boolean> {
    return this.insertLater(async () => {
      const images: Node[] = [];
      for (const source of sources) {
        const address = await toNoteImage(source).catch(() => null);
        if (address) images.push(this.imageOf(address));
      }
      return { nodes: images, isComplete: images.length === sources.length };
    });
  }

  undo(): void { this.applyStep(this.takeStep(() => this.history.undo())); }
  redo(): void { this.applyStep(this.takeStep(() => this.history.redo())); }

  setSpellcheck(active: boolean): void {
    this.root.spellcheck = active;
    this.state.spellcheck = active;
  }

  // ----- inside

  private takeStep<T>(take: () => T): T {
    this.commit(true);
    return take();
  }

  private applyStep(step: ReturnType<NoteHistory["undo"]>): void {
    if (!step) return;
    this.root.innerHTML = step.html;
    if (step.caret) {
      this.root.focus();
      this.select(caretToRange(this.root, step.caret));
    }
    this.lastTyping = 0;
    this.updateState();
    this.emitSoon();
  }

  private change(action: (range: Range) => void): void {
    this.commit(true);
    if (!this.hasFocus()) this.root.focus({ preventScroll: true });
    if (!this.range) this.focusEnd();
    this.select(this.range!);
    action(this.range!);
    this.dropNativeStyles();
    this.commit(false);
  }

  /** Put the present content in the history and save it */
  private commit(typing: boolean): void {
    if (this.composing) return;
    const now = Date.now();
    const merge = typing && now - this.lastTyping < TYPING_PAUSE;
    this.root.normalize();
    this.readSelection();
    this.history.push(this.root.innerHTML, readCaret(this.root, this.range), merge);
    this.lastTyping = typing ? now : 0;
    this.updateState();
    this.emitSoon();
  }

  private emitSoon(): void {
    this.cancelPending();
    this.pending = setTimeout(() => {
      this.pending = null;
      this.emit();
    }, CHANGE_DELAY);
  }

  private native(command: string, value?: string): void {
    // Deprecated, yet the only way to change lists and blocks that behaves well in every web view
    this.document.execCommand?.("styleWithCSS", false, "false");
    this.document.execCommand?.(command, false, value);
    this.readSelection();
  }

  private toggleInline(format: SimpleFormat): void {
    const range = this.range!;
    if (range.collapsed) {
      this.formatAtCaret(range, format);
      return;
    }
    const nodes = takeTextNodes(this.root, range);
    if (nodes.length === 0) return;
    if (nodes.every((node) => closestFormat(this.root, node, format))) removeFormat(this.root, nodes, format);
    else addFormat(this.root, nodes, format);
    this.selectNodes(nodes);
  }

  /** Turn a format on or off for what will be typed at the caret */
  private formatAtCaret(range: Range, format: InlineFormat, value?: string): void {
    const holder = this.document.createTextNode(CARET_HOLDER);
    // What is typed at the end of a link is not part of it
    const link = format === "link" ? null : closestFormat(this.root, range.startContainer, "link");
    if (link) {
      const rest = this.document.createRange();
      rest.selectNodeContents(link);
      rest.setStart(range.startContainer, range.startOffset);
      if (rest.toString() === "") range.setStartAfter(link);
      range.collapse(true);
    }
    const inside = closestFormat(this.root, range.startContainer, format);
    range.insertNode(holder);
    if (inside) removeFormat(this.root, [holder], format);
    if (!inside || value !== undefined) {
      if (format !== "color" || value !== undefined) {
        const element = createFormatElement(this.document, format, value);
        holder.replaceWith(element);
        element.append(holder);
      }
    }
    const caret = this.document.createRange();
    caret.setStart(holder, holder.length);
    caret.collapse(true);
    this.select(caret);
  }

  /** Where the selection begins. A whole selected element is written as its position in the parent. */
  private startOf(range: Range): Node {
    const { startContainer: node, startOffset } = range;
    if (range.collapsed || node.nodeType === Node.TEXT_NODE) {
      // At the end of a text the selection really begins in the next one
      if (!range.collapsed && startOffset === (node as Text).length) return this.nextText(node) ?? node;
      return node;
    }
    return node.childNodes[startOffset] ?? node;
  }

  private closest(node: Node, selector: string): Element | null {
    const element = (node instanceof Element ? node : node.parentElement)?.closest(selector) ?? null;
    return element && element !== this.root && this.root.contains(element) ? element : null;
  }

  private linesOf(range: Range): string[] {
    const fragment = range.cloneContents();
    fragment.querySelectorAll("br").forEach((br) => br.replaceWith("\n"));
    fragment.querySelectorAll(LINE_BLOCKS).forEach((block) => block.append("\n"));
    const text = (fragment.textContent ?? "").replaceAll(CARET_HOLDER, "").replace(/\n+$/, "");
    return text === "" ? [] : text.split("\n");
  }

  private hasFocus(): boolean {
    const active = this.document.activeElement;
    return active === this.root || this.root.contains(active);
  }

  private select(range: Range): void {
    const selection = this.document.getSelection();
    selection?.removeAllRanges();
    selection?.addRange(range);
    this.range = range.cloneRange();
  }

  private selectNodes(nodes: Node[]): void {
    const first = nodes[0];
    const last = nodes[nodes.length - 1];
    if (!first?.isConnected || !last.isConnected) return;
    const range = this.document.createRange();
    range.setStartBefore(first);
    range.setEndAfter(last);
    if (first.nodeType === Node.TEXT_NODE) range.setStart(first, 0);
    if (last.nodeType === Node.TEXT_NODE) range.setEnd(last, (last as Text).length);
    this.select(range);
  }

  private caretAfter(node: Node): void {
    const range = this.document.createRange();
    range.setStartAfter(node);
    range.collapse(true);
    this.select(range);
  }

  /** The page follows what is typed, not what is put here by the code: without this, in a long note nothing seems to happen */
  private show(node: Node): void {
    if (node instanceof HTMLImageElement) {
      // Until it is read it takes no place
      void Promise.resolve(node.decode?.()).catch(() => undefined).then(() => node.scrollIntoView?.({ block: "nearest" }));
      return;
    }
    const mark = this.document.createElement("span");
    // One without a width is taken for a line without a height, and the last line would stay out
    mark.textContent = "|";
    (node as ChildNode).after(mark);
    mark.scrollIntoView?.({ block: "nearest" });
    mark.remove();
  }

  private readSelection(): void {
    const selection = this.document.getSelection();
    if (!selection || selection.rangeCount === 0) return;
    const range = selection.getRangeAt(0);
    if (!this.root.contains(range.commonAncestorContainer)) return;
    this.range = range.cloneRange();
    this.updateState();
  }

  private updateState(): void {
    const start = this.range && this.startOf(this.range);
    const inside = start !== null && this.root.contains(start);
    for (const format of SIMPLE_FORMATS) this.state[format] = inside && closestFormat(this.root, start, format) !== null;
    this.state.code = inside && closestFormat(this.root, start, "code") !== null;
    this.state.link = inside && closestFormat(this.root, start, "link") !== null;
    this.state.color = inside ? ((closestFormat(this.root, start, "color")?.getAttribute("data-text-color") as TextColor | undefined) ?? null) : null;
    this.state.heading = inside && this.closest(start, HEADINGS) !== null;
    const list = inside ? this.closest(start, "ul,ol") : null;
    this.state.bullets = list?.tagName === "UL";
    this.state.numbers = list?.tagName === "OL";
    this.state.canUndo = this.history.canUndo;
    this.state.canRedo = this.history.canRedo;
  }

  private nextText(node: Node): Node | null {
    const walker = this.document.createTreeWalker(this.root, NodeFilter.SHOW_TEXT);
    walker.currentNode = node;
    return walker.nextNode();
  }

  /** Web views add styles and classes when they change blocks or accept something dropped */
  private dropNativeStyles(): void {
    this.root.querySelectorAll("[style],[class]").forEach((element) => {
      element.removeAttribute("style");
      element.removeAttribute("class");
      if (element.tagName === "SPAN" && element.attributes.length === 0) unwrap(element);
    });
  }

  // ----- events

  private onBeforeInput(event: InputEvent): void {
    const format = NATIVE_FORMATS[event.inputType];
    if (format) {
      event.preventDefault();
      this.toggle(format);
    } else if (event.inputType === "historyUndo" || event.inputType === "historyRedo") {
      event.preventDefault();
      if (event.inputType === "historyUndo") this.undo();
      else this.redo();
    }
  }

  private onInput(event: InputEvent): void {
    if (this.composing || event.isComposing) return;
    const kind = event.inputType ?? "";
    if (kind.startsWith("insertFrom")) this.cleanAll();
    // Typing and deleting are undone apart, and so is every new line
    const continues = kind === this.lastInput && (kind === "insertText" || kind.startsWith("delete"));
    this.lastInput = kind;
    if (!continues) this.lastTyping = 0;
    this.commit(true);
  }

  private cleanAll(): void {
    const caret = readCaret(this.root, this.range);
    const clean = cleanNoteHtml(this.root.innerHTML);
    if (clean === this.root.innerHTML) return;
    this.root.innerHTML = clean;
    if (caret) this.select(caretToRange(this.root, caret));
  }

  private onKeyDown(event: KeyboardEvent): void {
    if (event.isComposing) return;
    const key = event.key.toLowerCase();
    if ((event.metaKey || event.ctrlKey) && !event.altKey) {
      const format = event.shiftKey ? SHIFT_SHORTCUTS[key] : SHORTCUTS[key];
      if (format) this.toggle(format);
      else if (key === "z") event.shiftKey ? this.redo() : this.undo();
      else if (key === "y" && !event.shiftKey) this.redo();
      else if (key === "k" && !event.shiftKey && this.options.onLinkRequest) this.options.onLinkRequest();
      else return;
      event.preventDefault();
      return;
    }
    if (event.key === "Enter" && !event.shiftKey) this.enterInCode(event);
  }

  /** In a block of code a new line stays in the block; on an empty last line it goes out of it */
  private enterInCode(event: KeyboardEvent): void {
    const code = this.range && closestFormat(this.root, this.range.startContainer, "code");
    if (!code || !this.range) return;
    event.preventDefault();
    const range = this.range;
    range.deleteContents();
    const rest = this.document.createRange();
    rest.setStart(range.endContainer, range.endOffset);
    rest.setEndAfter(code.lastChild ?? code);
    const isLast = rest.toString() === "";
    const before = this.document.createRange();
    before.setStart(code, 0);
    before.setEnd(range.startContainer, range.startOffset);
    const written = before.cloneContents();
    const lastWritten = Array.from(written.childNodes).filter((node) => node.textContent !== "" || node.nodeName === "BR").pop();
    if (isLast && lastWritten?.nodeName === "BR") {
      while (code.lastChild && (code.lastChild.nodeName === "BR" || code.lastChild.textContent === "")) code.lastChild.remove();
      if (!code.querySelector("br")) code.append(this.document.createElement("br"));
      const line = this.document.createElement("div");
      line.append(this.document.createElement("br"));
      code.after(line);
      const caret = this.document.createRange();
      caret.setStart(line, 0);
      this.select(caret);
    } else {
      const line = this.document.createElement("br");
      range.insertNode(line);
      // A final <br> alone is not drawn as a new line
      let next = line.nextSibling;
      while (next?.nodeType === Node.TEXT_NODE && (next as Text).length === 0) next = next.nextSibling;
      if (!next) line.after(this.document.createElement("br"));
      this.caretAfter(line);
    }
    this.commit(false);
  }

  private onPaste(event: ClipboardEvent): void {
    const data = event.clipboardData;
    if (!data) return;
    const pictures = takePictures(data);
    if (pictures.length > 0) {
      event.preventDefault();
      void this.insertImages(pictures);
      return;
    }
    const html = data.getData("text/html");
    const text = data.getData("text/plain");
    if (!html && !text) return;
    event.preventDefault();
    if (html && this.pasteWithPictures(html)) return;
    this.change((range) => {
      const inCode = closestFormat(this.root, range.startContainer, "code") !== null;
      const holder = this.document.createElement("div");
      if (html && !inCode) holder.append(...this.readHtml(html));
      else {
        text.replace(/\r\n?/g, "\n").split("\n").forEach((line, index) => {
          if (index > 0) holder.append(this.document.createElement("br"));
          holder.append(line);
        });
      }
      if (!html && normalizeLink(text) && /^https?:\/\/\S+$/.test(text.trim())) {
        const link = createFormatElement(this.document, "link", text.trim());
        link.textContent = text.trim();
        holder.replaceChildren(link);
      }
      this.replaceWith(range, Array.from(holder.childNodes));
    });
  }

  private replaceWith(range: Range, nodes: Node[]): void {
    if (nodes.length === 0) return;
    range.deleteContents();
    range.insertNode(this.fragment(nodes));
    this.caretAfter(nodes[nodes.length - 1]);
    this.show(nodes[nodes.length - 1]);
  }

  /** Some HTML from another app, without what a note cannot contain */
  private readHtml(html: string): Node[] {
    const holder = this.document.createElement("div");
    holder.innerHTML = cleanNoteHtml(html).replace(/^\s+|\s+$/g, "");
    return Array.from(holder.childNodes);
  }

  /** Pages and documents with pictures which would not be shown, or which are too large. False when there are none */
  private pasteWithPictures(html: string): boolean {
    const { body } = new DOMParser().parseFromString(html, "text/html");
    const isToRedraw = (address: string) => /^blob:/i.test(address) || (/^data:image\//i.test(address) && address.length > NOTE_IMAGE_MAX_LENGTH);
    const images = Array.from(body.querySelectorAll("img")).filter((image) => isToRedraw(image.getAttribute("src") ?? ""));
    if (images.length === 0) return false;
    void this.insertLater(async () => {
      let isComplete = true;
      for (const image of images) {
        const address = await redrawImage(image.getAttribute("src")!);
        if (address) image.setAttribute("src", address);
        else {
          image.remove();
          isComplete = false;
        }
      }
      return { nodes: this.readHtml(body.innerHTML), isComplete };
    });
    return true;
  }

  private imageOf(address: string): HTMLImageElement {
    const image = this.document.createElement("img");
    image.src = address;
    return image;
  }

  /** What needs some time goes where the caret was at the beginning. True when it is in the text */
  private async insertLater(prepare: () => Promise<{ nodes: Node[]; isComplete: boolean }>): Promise<boolean> {
    const { opened } = this;
    // A range follows the changes made in the meantime
    const place = this.range?.cloneRange();
    const { nodes, isComplete } = await prepare();
    const isGone = () => opened !== this.opened || this.stop.signal.aborted;
    const report = (problem: ImageProblem) => { this.options.onImageProblem?.(problem); return false; };
    if (isGone()) return report("gone");
    if (nodes.length === 0) return report("not-valid");
    const holder = this.document.createElement("div");
    holder.append(...nodes);
    if (!((await this.options.hasRoomFor?.(holder.innerHTML.length)) ?? true)) return report("too-large");
    if (isGone()) return report("gone");
    this.change((range) => {
      const isKnown = place !== undefined && this.root.contains(place.startContainer) && this.root.contains(place.endContainer);
      const target = isKnown ? place : range;
      const hasMoved = isKnown && (range.startContainer !== place.startContainer || range.startOffset !== place.startOffset);
      const code = closestFormat(this.root, target.startContainer, "code");
      if (code) {
        // A block of code has only text
        target.setStartAfter(code);
        target.collapse(true);
      } else target.deleteContents();
      target.insertNode(this.fragment(nodes));
      if (hasMoved) this.select(range);
      else {
        this.caretAfter(nodes[nodes.length - 1]);
        this.show(nodes[nodes.length - 1]);
      }
    });
    if (!isComplete) report("not-valid");
    return true;
  }

  // ----- pictures from other apps

  private onDragOver(event: DragEvent): void {
    // What is moved inside the text is left to the web view
    if (this.dragging || !this.root.isContentEditable || !event.dataTransfer?.types.includes("Files")) return;
    event.preventDefault();
    event.dataTransfer.dropEffect = "copy";
    this.showDropPlace(event);
  }

  private onDrop(event: DragEvent): void {
    this.showDropPlace(null);
    const isMoved = this.dragging;
    this.dragging = false;
    if (isMoved || !this.root.isContentEditable || !event.dataTransfer?.types.includes("Files")) return;
    event.preventDefault();
    const range = this.rangeAt(event);
    if (range) this.select(range);
    const pictures = takePictures(event.dataTransfer);
    const html = event.dataTransfer.getData("text/html");
    if (pictures.length > 0) void this.insertImages(pictures);
    else if (!html) this.options.onImageProblem?.("not-valid");
    else if (!this.pasteWithPictures(html)) this.change((place) => this.replaceWith(place, this.readHtml(html)));
  }

  private rangeAt({ clientX, clientY }: MouseEvent): Range | null {
    const { document } = this;
    let range = document.caretRangeFromPoint?.(clientX, clientY) ?? null;
    const place = range ? null : document.caretPositionFromPoint?.(clientX, clientY);
    if (place) {
      range = document.createRange();
      range.setStart(place.offsetNode, place.offset);
    }
    return range && this.root.contains(range.startContainer) ? range : null;
  }

  /** A line where the picture will go: the web view draws none for what comes from another app. See components.css */
  private showDropPlace(event: MouseEvent | null): void {
    const { root } = this;
    root.toggleAttribute("data-drop", event !== null);
    const place = event && this.rangeAt(event)?.getClientRects()[0];
    const box = root.getBoundingClientRect();
    if (place) root.style.cssText = `--drop-x: ${place.left - box.left}px; --drop-y: ${place.top - box.top}px; --drop-height: ${place.height}px`;
    else root.removeAttribute("style");
  }

  private fragment(nodes: Node[]): DocumentFragment {
    const fragment = this.document.createDocumentFragment();
    fragment.append(...nodes);
    return fragment;
  }

  private onClick(event: MouseEvent): void {
    const link = (event.target as Element | null)?.closest?.("a[href]");
    if (!link || !this.root.contains(link)) return;
    event.preventDefault();
    const editable = this.root.isContentEditable;
    if (!editable || event.metaKey || event.ctrlKey) this.options.onOpenLink?.(link.getAttribute("href")!);
  }
}
