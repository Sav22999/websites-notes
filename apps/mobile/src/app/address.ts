import { GLOBAL_KEY, getDomainKey, getPageKey, isWebAddress } from "@notefox/core";
import { store } from "./notefox";

/** Key of the notes for an address written by hand or pasted. null when it is not a page of the web */
export function readAddress(kind: "global" | "domain" | "page", value: string): string | null {
  if (kind === "global") return GLOBAL_KEY;
  const text = value.trim();
  const address = /^https?:\/\//i.test(text) ? text : `https://${text}`;
  try {
    const { hostname, href } = new URL(address);
    // new URL() accepts any word: a website has a dot in its name, except the ones of this network
    if (!isWebAddress(href) || (!hostname.includes(".") && hostname !== "localhost") || /\s/.test(text)) return null;
    return kind === "domain" ? getDomainKey(href) : getPageKey(href, store.sharedSettings);
  } catch {
    return null;
  }
}

/** The first address in a text, for example in what another app shares */
export function findAddress(text: string): string {
  return /https?:\/\/[^\s<>"]+/i.exec(text)?.[0].replace(/[.,;:!?)\]»”]+$/, "") ?? "";
}

/** Plain text as the content of a note */
export function textToHtml(text: string): string {
  const escaped = text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
  return escaped.trim().split(/\r?\n/).join("<br>");
}
