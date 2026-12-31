/** Inline formats of a note, applied on the DOM. The same HTML comes out on every engine. */

export type InlineFormat = "bold" | "italic" | "underline" | "strike" | "highlight" | "code" | "color" | "link";

const FORMATS: Record<InlineFormat, { tag: string; selector: string }> = {
  bold: { tag: "b", selector: "b,strong" },
  italic: { tag: "i", selector: "i,em" },
  underline: { tag: "u", selector: "u" },
  strike: { tag: "s", selector: "s,strike" },
  highlight: { tag: "mark", selector: "mark" },
  code: { tag: "code", selector: "code" },
  color: { tag: "span", selector: "span[data-text-color]" },
  link: { tag: "a", selector: "a[href]" },
};

/** Invisible character which keeps the caret inside an element still empty. It is never saved. */
export const CARET_HOLDER = "\u200B";

export function closestFormat(root: Node, node: Node | null, format: InlineFormat): HTMLElement | null {
  const element = node instanceof Element ? node : node?.parentElement;
  const found = element?.closest<HTMLElement>(FORMATS[format].selector) ?? null;
  return found && found !== root && root.contains(found) ? found : null;
}

function isSpaceBetweenBlocks(node: Text): boolean {
  return node.data.trim() === "" && node.data.includes("\n");
}

/** Text nodes inside the range. The ones at its ends are split, so that they are covered completely. */
export function takeTextNodes(root: Node, range: Range): Text[] {
  if (range.collapsed) return [];
  let { startContainer, startOffset, endContainer, endOffset } = range;
  if (endContainer.nodeType === Node.TEXT_NODE && endOffset < (endContainer as Text).length) (endContainer as Text).splitText(endOffset);
  if (startContainer.nodeType === Node.TEXT_NODE && startOffset > 0) {
    const start = startContainer as Text;
    const rest = startOffset < start.length ? start.splitText(startOffset) : null;
    if (endContainer === start && rest) {
      endContainer = rest;
      endOffset -= startOffset;
    }
    startContainer = rest ?? start;
    startOffset = rest ? 0 : start.length;
  }
  const covered = root.ownerDocument!.createRange();
  covered.setStart(startContainer, startOffset);
  covered.setEnd(endContainer, endOffset);

  const nodes: Text[] = [];
  const walker = root.ownerDocument!.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  while (walker.nextNode()) {
    const node = walker.currentNode as Text;
    if (node.length === 0 || isSpaceBetweenBlocks(node)) continue;
    const starts = covered.comparePoint(node, 0) >= 0;
    const ends = covered.comparePoint(node, node.length) <= 0;
    if (starts && ends) nodes.push(node);
  }
  return nodes;
}

/** Leave only the branch of `node` inside `ancestor`: what is around goes in copies before and after it */
function isolate(node: Node, ancestor: Element): void {
  let child: Node = node;
  while (child !== ancestor) {
    const parent = child.parentNode as Element;
    if (child.previousSibling) {
      const before = parent.cloneNode(false) as Element;
      while (parent.firstChild !== child) before.append(parent.firstChild!);
      parent.before(before);
    }
    if (child.nextSibling) {
      const after = parent.cloneNode(false) as Element;
      while (child.nextSibling) after.append(child.nextSibling);
      parent.after(after);
    }
    child = parent;
  }
}

export function unwrap(element: Element): void {
  element.replaceWith(...Array.from(element.childNodes));
}

export function removeFormat(root: Node, nodes: Node[], format: InlineFormat): void {
  for (const node of nodes) {
    let ancestor = closestFormat(root, node, format);
    while (ancestor) {
      isolate(node, ancestor);
      unwrap(ancestor);
      ancestor = closestFormat(root, node, format);
    }
  }
}

function sameElement(a: Node | null, b: Element): a is Element {
  if (!(a instanceof Element) || a.tagName !== b.tagName || a.attributes.length !== b.attributes.length) return false;
  return Array.from(b.attributes).every(({ name, value }) => a.getAttribute(name) === value);
}

export function createFormatElement(document: Document, format: InlineFormat, value?: string): HTMLElement {
  const element = document.createElement(FORMATS[format].tag);
  if (format === "color") element.setAttribute("data-text-color", value!);
  if (format === "link") element.setAttribute("href", value!);
  return element;
}

export function addFormat(root: Node, nodes: Text[], format: InlineFormat, value?: string): void {
  if (value !== undefined) removeFormat(root, nodes, format);
  for (const node of nodes) {
    if (closestFormat(root, node, format)) continue;
    const element = createFormatElement(root.ownerDocument!, format, value);
    if (sameElement(node.previousSibling, element)) {
      node.previousSibling.append(node);
      const wrapper = node.parentElement!;
      // The formatted text on the other side becomes part of the same element
      if (sameElement(wrapper.nextSibling, wrapper)) {
        const next = wrapper.nextSibling;
        wrapper.append(...Array.from(next.childNodes));
        next.remove();
      }
      continue;
    }
    node.replaceWith(element);
    element.append(node);
    if (sameElement(element.nextSibling, element)) {
      const next = element.nextSibling;
      element.append(...Array.from(next.childNodes));
      next.remove();
    }
  }
}

/** Remove the elements which a change has left empty */
export function removeEmpty(root: Element): void {
  const selector = Object.values(FORMATS).map((format) => format.selector).join(",");
  for (const element of Array.from(root.querySelectorAll(selector)).reverse()) {
    if (element.textContent === "" && !element.querySelector("br,img")) element.remove();
  }
}
