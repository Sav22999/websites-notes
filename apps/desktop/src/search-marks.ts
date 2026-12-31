import { findSearchWords, type SearchTerm } from "@notefox/core";

/**
 * Shows the searched words in the text of a note without touching it: `layer` is over the text, has the same parent, and is cut to the shape of the
 * words. One element for all of them, because its colours are mixed with the ones of the text and that is slow with many elements.
 * CSS.highlights is not enough in WebKit: a word next to a picture gets a mark as tall as the picture, and a text next to a title or to a list
 * (without an element of its own) gets none.
 */
export class SearchMarks {
  private root: HTMLElement | null = null;
  private layer: HTMLElement | null = null;
  private ranges: Range[] = [];
  private readonly sizes = new ResizeObserver(() => this.draw());

  private readonly draw = (): void => {
    if (!this.root || !this.layer) return;
    const origin = this.layer.getBoundingClientRect();
    const lines = new Map<Element, number>();
    let shape = "";
    let right = 0;
    let bottom = 0;
    for (const range of this.ranges) {
      const parent = range.startContainer.parentElement;
      if (!parent || range.collapsed) continue;
      if (!lines.has(parent)) lines.set(parent, parseFloat(getComputedStyle(parent).lineHeight) || 0);
      // More than one when the words go to a new line
      for (const rect of range.getClientRects()) {
        const height = Math.max(rect.height, lines.get(parent)!);
        const left = rect.left - origin.left;
        const top = rect.top - origin.top - (height - rect.height) / 2;
        shape += `M${left} ${top}h${rect.width}v${height}h${-rect.width}z`;
        right = Math.max(right, left + rect.width);
        bottom = Math.max(bottom, top + height);
      }
    }
    this.layer.style.cssText = shape ? `width:${right}px;height:${bottom}px;clip-path:path("${shape}")` : "";
  };

  show(root: HTMLElement | null | undefined, layer: HTMLElement | null | undefined, searches: readonly SearchTerm[]): void {
    this.clear();
    if (!root || !layer || searches.length === 0) return;
    this.root = root;
    this.layer = layer;
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    while (walker.nextNode() && this.ranges.length < 500) {
      const node = walker.currentNode as Text;
      for (const [start, end] of findSearchWords(node.data, searches)) {
        const range = new Range();
        range.setStart(node, start);
        range.setEnd(node, end);
        this.ranges.push(range);
      }
    }
    if (this.ranges.length === 0) return;
    this.draw();
    // The marks follow the words: pictures and fonts which arrive later, another width or size of the text, a longer title, what is being written
    this.sizes.observe(root);
    if (root.parentElement) this.sizes.observe(root.parentElement);
    root.addEventListener("input", this.draw);
    root.addEventListener("load", this.draw, true);
    document.fonts?.addEventListener("loadingdone", this.draw);
  }

  clear(): void {
    this.sizes.disconnect();
    this.root?.removeEventListener("input", this.draw);
    this.root?.removeEventListener("load", this.draw, true);
    document.fonts?.removeEventListener("loadingdone", this.draw);
    if (this.layer) this.layer.style.cssText = "";
    this.root = this.layer = null;
    this.ranges = [];
  }
}
