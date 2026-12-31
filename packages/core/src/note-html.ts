/** Cleaning of the HTML of a note. Every note is cleaned before it is shown and before it is saved. */

/** Names saved in the note. The shade depends on the theme: see --ink-* in @notefox/ui. */
export const TEXT_COLORS = ["red", "orange", "green", "blue", "purple"] as const;
export type TextColor = (typeof TEXT_COLORS)[number];
export const TEXT_COLOR_ATTRIBUTE = "data-text-color";

/** Same tags as sanitize() of the add-on (js/definitions.js) */
const ALLOWED_TAGS = new Set([
  "b", "i", "u", "a", "strike", "code", "span", "div", "img", "br", "h1", "h2", "h3", "h4", "h5", "h6", "p",
  "small", "big", "em", "strong", "s", "sub", "sup", "blockquote", "q", "mark", "ul", "ol", "li",
]);
const ALLOWED_ATTRIBUTES = new Set(["src", "alt", "title", "cite", "href"]);
/** Removed with their content: the others are only unwrapped */
const REMOVED_TAGS = new Set([
  "script", "style", "iframe", "object", "embed", "template", "noscript", "svg", "math", "link", "meta", "base", "title",
]);

function isSafeUrl(value: string, attribute: string): boolean {
  // Browsers ignore control characters and spaces inside the scheme
  const url = value.replace(/[\u0000-\u0020]/g, "").toLowerCase();
  const scheme = /^([a-z][a-z0-9+.-]*):/.exec(url)?.[1];
  if (scheme === undefined) return true;
  if (attribute === "src") return ["http", "https", "attachment"].includes(scheme) || /^data:image\/(png|jpeg|gif|webp);/.test(url);
  return ["http", "https", "mailto", "tel"].includes(scheme);
}

function cleanChildren(parent: Element, document: Document): void {
  for (const node of Array.from(parent.childNodes)) {
    if (node.nodeType === 3) continue;
    if (node.nodeType !== 1) {
      node.remove();
      continue;
    }
    const element = node as Element;
    const tag = element.tagName.toLowerCase();
    if (REMOVED_TAGS.has(tag)) {
      element.remove();
      continue;
    }
    cleanChildren(element, document);
    if (!ALLOWED_TAGS.has(tag)) {
      const span = document.createElement("span");
      span.append(...Array.from(element.childNodes));
      element.replaceWith(span);
      continue;
    }
    for (const { name, value } of Array.from(element.attributes)) {
      const isColor = tag === "span" && name === TEXT_COLOR_ATTRIBUTE && (TEXT_COLORS as readonly string[]).includes(value);
      const isAllowed = ALLOWED_ATTRIBUTES.has(name) && (!["src", "href", "cite"].includes(name) || isSafeUrl(value, name));
      if (!isColor && !isAllowed) element.removeAttribute(name);
    }
  }
}

export function cleanNoteHtml(html: string | null | undefined): string {
  if (!html) return "";
  // A document made by DOMParser runs no script and loads no image
  const document = new DOMParser().parseFromString("<body>" + html, "text/html");
  cleanChildren(document.body, document);
  return document.body.innerHTML;
}

/** Plain text of a note, for the previews and the search */
export function noteHtmlToText(html: string | null | undefined): string {
  const document = new DOMParser().parseFromString("<body>" + cleanNoteHtml(html), "text/html");
  document.querySelectorAll("br").forEach((br) => br.replaceWith("\n"));
  // A picture between two words divides them, as it does on the screen
  document.querySelectorAll("img").forEach((image) => image.replaceWith(" "));
  document.querySelectorAll("div,p,li,h1,h2,h3,h4,h5,h6,blockquote").forEach((block) => {
    // Before too: a list can follow some text which has no block of its own
    block.prepend("\n");
    block.append("\n");
  });
  return (document.body.textContent ?? "").replace(/[^\S\n]+/g, " ").replace(/ ?\n[ \n]*/g, "\n").trim();
}
