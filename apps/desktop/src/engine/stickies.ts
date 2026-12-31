import { getDeletedNoteKey, hashNoteText, type NoteRef } from "@notefox/core";
import { toStickyTheme, type StickyTheme } from "@notefox/ui";
import type { Rect } from "../platform";
import { clampOpacity } from "./settings";

/**
 * A note kept on the desktop. It belongs to this computer: "sticky" in the notes means something else,
 * that the note is shown on its web page by the extension.
 */
export interface Sticky extends NoteRef {
  rect: Rect;
  theme: StickyTheme;
  opacity: number;
  onTop: boolean;
  /** Only the tab on the edge of the screen is shown */
  minimized: boolean;
  /** Vertical position of the tab, and its edge */
  tab: { y: number; side: "left" | "right" } | null;
}

export const STICKY_SIZE = { width: 312, height: 256 };
export const STICKY_MIN = { width: 180, height: 120 };
/** The same tab as on the web pages */
export const TAB_WIDTH = 44;
export const TAB_HEIGHT = 96;
const TAB_GAP = 8;

export const stickyKey = (ref: NoteRef) => getDeletedNoteKey(ref.url, ref.id);
/** Labels of the windows allow only a few characters */
export const windowLabel = (kind: "note" | "sticky", ref: NoteRef) => `${kind}-${hashNoteText(stickyKey(ref)).replace(/[^a-zA-Z0-9]/g, "_")}`;

const isNumber = (value: unknown): value is number => typeof value === "number" && Number.isFinite(value);

export function readStickies(saved: string | undefined): Sticky[] {
  let list: unknown;
  try {
    list = saved ? JSON.parse(saved) : [];
  } catch {
    list = [];
  }
  if (!Array.isArray(list)) return [];
  return list.filter((item) => item && typeof item.url === "string" && typeof item.id === "string"
    && item.rect && [item.rect.x, item.rect.y, item.rect.width, item.rect.height].every(isNumber))
    .map((item) => ({
      url: item.url, id: item.id, rect: item.rect, theme: toStickyTheme(item.theme), opacity: clampOpacity(item.opacity), onTop: item.onTop !== false,
      minimized: item.minimized === true, tab: item.tab && isNumber(item.tab.y) ? { y: item.tab.y, side: item.tab.side === "left" ? "left" : "right" } : null,
    }));
}

/** A new note goes a little under the last one, always inside the screen */
export function placeSticky(others: Rect[], area: Rect): Rect {
  const { width, height } = STICKY_SIZE;
  const start = { x: area.x + area.width - width - 48, y: area.y + 48 };
  for (let step = 0; step < 40; step++) {
    const perColumn = Math.max(1, Math.floor((area.height - height - 48) / 36));
    const rect = { x: start.x - Math.floor(step / perColumn) * 60 - (step % perColumn) * 18, y: start.y + (step % perColumn) * 36, width, height };
    if (rect.x < area.x) break;
    if (!others.some((other) => Math.abs(other.x - rect.x) < 12 && Math.abs(other.y - rect.y) < 12)) return rect;
  }
  return { ...start, width, height };
}

/** The screen may have changed since the last time: the bar of the note must stay where it can be taken */
export function keepOnScreen(rect: Rect, area: Rect): Rect {
  const width = Math.min(Math.max(rect.width, STICKY_MIN.width), area.width);
  const height = Math.min(Math.max(rect.height, STICKY_MIN.height), area.height);
  return {
    width, height,
    x: Math.min(Math.max(rect.x, area.x), area.x + area.width - width),
    y: Math.min(Math.max(rect.y, area.y), area.y + area.height - height),
  };
}

/** On the edge of the screen, as near as possible to the wanted place without covering the tabs of the other notes */
export function placeTab(rect: Rect, area: Rect, wanted: Sticky["tab"], others: NonNullable<Sticky["tab"]>[] = []): Rect & { side: "left" | "right" } {
  const bottom = area.y + area.height - TAB_HEIGHT;
  const y = Math.min(Math.max(wanted?.y ?? rect.y, area.y), bottom);
  const place = (side: "left" | "right", top: number) =>
    ({ side, y: top, x: side === "left" ? area.x : area.x + area.width - TAB_WIDTH, width: TAB_WIDTH, height: TAB_HEIGHT });
  const side = wanted?.side ?? (rect.x + rect.width / 2 < area.x + area.width / 2 ? "left" : "right");
  // The other edge only when this one is full
  for (const edge of [side, side === "left" ? "right" : "left"] as const) {
    const taken = others.filter((other) => other.side === edge).map((other) => other.y);
    const free = [y, ...taken.flatMap((other) => [other - TAB_HEIGHT - TAB_GAP, other + TAB_HEIGHT + TAB_GAP])]
      .filter((top) => top >= area.y && top <= bottom && taken.every((other) => Math.abs(other - top) >= TAB_HEIGHT + TAB_GAP));
    if (free.length) return place(edge, free.reduce((best, top) => (Math.abs(top - y) < Math.abs(best - y) ? top : best)));
  }
  return place(side, y);
}
