/** Undo and redo of a note. The browser forgets its own history when the DOM is changed by the formats. */

export interface CaretPath { start: number[]; end: number[] }
interface Step { html: string; caret: CaretPath | null }

const MAX_STEPS = 200;

function pathOf(root: Node, node: Node, offset: number): number[] {
  const path = [offset];
  for (let current = node; current !== root; current = current.parentNode!) {
    path.unshift(Array.prototype.indexOf.call(current.parentNode!.childNodes, current));
  }
  return path;
}

function pointOf(root: Node, path: number[]): [Node, number] {
  let node = root;
  for (const index of path.slice(0, -1)) node = node.childNodes[index] ?? node;
  const length = node.nodeType === Node.TEXT_NODE ? (node as Text).length : node.childNodes.length;
  return [node, Math.min(path[path.length - 1], length)];
}

export function readCaret(root: Node, range: Range | null): CaretPath | null {
  if (!range || !root.contains(range.startContainer) || !root.contains(range.endContainer)) return null;
  return { start: pathOf(root, range.startContainer, range.startOffset), end: pathOf(root, range.endContainer, range.endOffset) };
}

export function caretToRange(root: Node, caret: CaretPath): Range {
  const range = root.ownerDocument!.createRange();
  range.setStart(...pointOf(root, caret.start));
  range.setEnd(...pointOf(root, caret.end));
  return range;
}

/** Written instead of the number of a picture: no keyboard types this letter */
const PICTURE = "\uE000";

/** The steps repeat the whole text, and a picture is as long as a book: each one is kept once, and the steps only have its number */
class Pictures {
  private addresses: string[] = [];
  private numbers = new Map<string, number>();

  pack(html: string): string {
    return html.includes("data:image/") ? html.replace(/data:image\/[^"'<>\s]{200,}/g, (address) => {
      let number = this.numbers.get(address);
      if (number === undefined) {
        number = this.addresses.push(address) - 1;
        this.numbers.set(address, number);
      }
      return `${PICTURE}${number}${PICTURE}`;
    }) : html;
  }

  unpack(html: string): string {
    return html.replace(new RegExp(`${PICTURE}(\\d+)${PICTURE}`, "g"), (text, number) => this.addresses[number] ?? text);
  }
}

export class NoteHistory {
  private steps: Step[] = [];
  private index = -1;
  private pictures = new Pictures();

  reset(html: string): void {
    this.pictures = new Pictures();
    this.steps = [{ html: this.pictures.pack(html), caret: null }];
    this.index = 0;
  }

  /** `merge`: continue the last step, so that a word typed letter by letter is undone at once */
  push(html: string, caret: CaretPath | null, merge = false): void {
    html = this.pictures.pack(html);
    const last = this.steps[this.index];
    if (last?.html === html) {
      last.caret = caret;
      return;
    }
    this.steps.length = this.index + 1;
    if (merge && this.index > 0) this.steps[this.index] = { html, caret };
    else this.steps.push({ html, caret });
    if (this.steps.length > MAX_STEPS) this.steps.shift();
    this.index = this.steps.length - 1;
  }

  get canUndo(): boolean { return this.index > 0; }
  get canRedo(): boolean { return this.index < this.steps.length - 1; }

  undo(): Step | null {
    if (!this.canUndo) return null;
    // The caret goes back where the undone change was made
    const caret = this.steps[this.index].caret;
    const step = this.steps[--this.index];
    return { html: this.pictures.unpack(step.html), caret: step.caret ?? caret };
  }

  redo(): Step | null {
    if (!this.canRedo) return null;
    const { html, caret } = this.steps[++this.index];
    return { html: this.pictures.unpack(html), caret };
  }
}
