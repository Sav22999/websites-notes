import { foldText } from "@notefox/core";

/** Shows the searched words in the text of a note without touching it: the marks are only drawn */
export function markSearch(root: Element | null | undefined, query: string): void {
  if (!("highlights" in CSS)) return;
  CSS.highlights.delete("app-search");
  const words = foldText(query).split(/\s+/).filter(Boolean);
  if (!root || words.length === 0) return;
  const ranges: Range[] = [];
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  while (walker.nextNode() && ranges.length < 500) {
    const node = walker.currentNode as Text;
    const text = foldText(node.data);
    // Without the accents the text may be shorter: then the positions are not the same
    if (text.length !== node.data.length) continue;
    for (const word of words) {
      for (let at = text.indexOf(word); at !== -1; at = text.indexOf(word, at + word.length)) {
        const range = new Range();
        range.setStart(node, at);
        range.setEnd(node, at + word.length);
        ranges.push(range);
      }
    }
  }
  CSS.highlights.set("app-search", new Highlight(...ranges));
}
