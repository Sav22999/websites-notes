/**
 * Address under which a note is saved. Every client must build the same key for the same page, so this keeps
 * the behaviour of the add-on (js/script.js: getDomainUrl, getPageUrl) also where it is unusual: what follows
 * a second ":" (a port, or a colon in the path) is not part of the key.
 */
import type { WebsiteEntry } from "./types";

export const GLOBAL_KEY = "**global";
export type NoteKind = "global" | "domain" | "page" | "subdomain";

const isOff = (value: unknown) => value === false || value === "no" || value === undefined;

function splitAddress(address: string): { protocol: string; rest: string } {
  const [protocol, afterProtocol = ""] = address.split(":");
  return { protocol, rest: afterProtocol.startsWith("//") ? afterProtocol.slice(2) : afterProtocol };
}

/** Only the pages of the web can have notes */
export function isWebAddress(address: string): boolean {
  return /^https?:\/\/[^/\s]+/i.test(address);
}

export function getDomainKey(address: string): string {
  const { protocol, rest } = splitAddress(address);
  return `${protocol}://${rest.split("/")[0]}`;
}

export function getPageKey(address: string, settings: Record<string, any> = {}): string {
  const { protocol, rest } = splitAddress(address);
  let page = rest;
  if (isOff(settings["consider-sections"])) page = page.split("#")[0];
  if (isOff(settings["consider-parameters"])) page = page.split("?")[0];
  return `${protocol}://${page}`;
}

export function getNoteKind(key: string, entry?: WebsiteEntry): NoteKind {
  if (key === GLOBAL_KEY) return "global";
  if (key.endsWith("/*")) return "subdomain";
  if (entry?.type === 2 || entry?.domain) return "page";
  if (entry?.type === 1) return "domain";
  return /^[^:]+:\/\/[^/]+\/?$/.test(key) ? "domain" : "page";
}

/** "https://www.example.com/a" -> "example.com": the name under which the notes of a site are grouped */
export function getSiteName(key: string): string {
  if (key === GLOBAL_KEY) return "";
  return key.replace(/^[^:]*:\/\//, "").split(/[/?#]/)[0].replace(/^www\./, "").toLowerCase();
}

/** The address as it is shown: without protocol, "www." and final slash */
export function getDisplayAddress(key: string): string {
  return key === GLOBAL_KEY ? "" : key.replace(/^[^:]*:\/\/(www\.)?/, "").replace(/\/$/, "");
}

/** New entry of the snapshot for a key, with the same fields the add-on writes */
export function createEntry(key: string, kind: NoteKind): WebsiteEntry {
  const type = kind === "global" ? 0 : kind === "domain" ? 1 : 2;
  return { type, domain: type === 2 ? getDomainKey(key) : "", "all-notes": [] };
}
