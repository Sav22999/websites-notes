// Ported from the Notefox add-on (js/attachments.js): the note keeps only the description of each screenshot.
import type { Note, Websites } from "./types";

export const SCREENSHOTS_MAX_PER_NOTE = 20;
export const SCREENSHOT_MAX_BYTES = 1024 * 1024;
export const SCREENSHOT_MAX_SIDE = 2000;

export interface Screenshot {
  id: string;
  created?: string;
  mime?: string;
  w?: number;
  h?: number;
  kind?: string;
  page?: string;
  [field: string]: any;
}

export const isScreenshotId = (id: unknown): id is string => typeof id === "string" && /^[A-Za-z0-9-]{8,64}$/.test(id);

export function getNoteScreenshots(note: Note | null | undefined): Screenshot[] {
  if (!note || !Array.isArray(note.attachments)) return [];
  return note.attachments.filter((item: any) => item && typeof item === "object" && isScreenshotId(item.id));
}

export function collectScreenshotIds(...stores: (Websites | null | undefined)[]): Set<string> {
  const ids = new Set<string>();
  for (const store of stores) {
    for (const entry of Object.values(store ?? {})) {
      if (Array.isArray(entry?.["all-notes"])) entry["all-notes"].forEach((note) => getNoteScreenshots(note).forEach((item) => ids.add(item.id)));
    }
  }
  return ids;
}

export function getDataUrlBytes(dataUrl: string): number {
  const comma = dataUrl.indexOf(",");
  if (comma === -1) return 0;
  const base64 = dataUrl.slice(comma + 1);
  return Math.floor((base64.length * 3) / 4) - (base64.endsWith("==") ? 2 : base64.endsWith("=") ? 1 : 0);
}

export function isScreenshotDataUrl(dataUrl: unknown): dataUrl is string {
  return typeof dataUrl === "string" && /^data:image\/(webp|jpeg|png);base64,[A-Za-z0-9+/]+={0,2}$/.test(dataUrl)
    && getDataUrlBytes(dataUrl) <= SCREENSHOT_MAX_BYTES;
}
