import { findSearchWords, type SearchTerm } from "@notefox/core";

/** Shows the searched words in the text of a note without touching it: the marks are only drawn */
export function markSearch(root: Element | null | undefined, searches: readonly SearchTerm[]): void {
  if (!("highlights" in CSS)) return;
  CSS.highlights.delete("app-search");
  if (!root || searches.length === 0) return;
  const ranges: Range[] = [];
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  while (walker.nextNode() && ranges.length < 500) {
    const node = walker.currentNode as Text;
    for (const [start, end] of findSearchWords(node.data, searches)) {
      const range = new Range();
      range.setStart(node, start);
      range.setEnd(node, end);
      ranges.push(range);
    }
  }
  CSS.highlights.set("app-search", new Highlight(...ranges));
}
