import { GLOBAL_KEY, getDisplayAddress, getDomainKey, getPageKey, isWebAddress, type NoteKind } from "@notefox/core";

export type PlaceKind = "global" | "domain" | "page";
export interface Place { url: string; kind: PlaceKind }

/** "example.com/a" and "https://example.com/a" are the same for who writes; null when it is not an address of the web */
export function completeAddress(text: string): string | null {
  const address = text.trim();
  if (address === "" || /\s/.test(address)) return null;
  const complete = /^[a-z][a-z0-9+.-]*:\/\//i.test(address) ? address : `https://${address}`;
  if (!isWebAddress(complete)) return null;
  try {
    const { hostname } = new URL(complete);
    return hostname.includes(".") || hostname === "localhost" ? complete : null;
  } catch {
    return null;
  }
}

/** Where a note of this kind goes for an address. `settings` are those of the account: they decide on "?" and "#" */
export function toPlace(kind: PlaceKind, address: string, settings: Record<string, unknown> = {}): Place | null {
  if (kind === "global") return { url: GLOBAL_KEY, kind };
  const complete = completeAddress(address);
  if (!complete) return null;
  return { url: kind === "domain" ? getDomainKey(complete) : getPageKey(complete, settings), kind };
}

export const toPlaceKind = (kind: NoteKind): PlaceKind => (kind === "subdomain" ? "domain" : kind);

/** The address a browser can open: the key of the extension may end with "/*" */
export const toOpenAddress = (url: string) => (url === GLOBAL_KEY ? "" : url.replace(/\/\*$/, "/"));
export { GLOBAL_KEY, getDisplayAddress };

/** "https://developer.mozilla.org" is shown as "developer.mozilla.org" */
export const siteName = (site: string) => getDisplayAddress(site).replace(/\/$/, "") || site;
