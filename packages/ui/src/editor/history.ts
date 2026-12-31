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

export class NoteHistory {
  private steps: Step[] = [];
  private index = -1;

  reset(html: string): void {
    this.steps = [{ html, caret: null }];
    this.index = 0;
  }

  /** `merge`: continue the last step, so that a word typed letter by letter is undone at once */
  push(html: string, caret: CaretPath | null, merge = false): void {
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
    return { html: step.html, caret: step.caret ?? caret };
  }

  redo(): Step | null {
    return this.canRedo ? this.steps[++this.index] : null;
  }
}
