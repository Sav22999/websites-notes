import { NOTE_FONTS, STICKY_THEMES, toHiddenFormats, toStickyTheme, toTheme, type FormatButton, type NoteFont, type StickyTheme, type Theme } from "@notefox/ui";
import type { NoteOrder } from "@notefox/core";

/** Colour of the icon in the menu bar or next to the clock. "auto" follows the bar */
export const TRAY_ICONS = ["auto", "white", "black", "orange", "green"] as const;
export type TrayIconChoice = (typeof TRAY_ICONS)[number];

/** Settings of this computer: they are not part of the account, as in the other apps */
export interface AppSettings {
  language: "auto" | "it" | "en";
  theme: Theme;
  noteFont: NoteFont;
  /** Size of the text of the notes: 1 is the standard one */
  textSize: number;
  tray: boolean;
  trayIcon: TrayIconChoice;
  quickNoteShortcut: string;
  reopenStickies: boolean;
  multipleNotes: boolean;
  confirmDelete: boolean;
  spellcheck: boolean;
  /** The buttons taken out of the formatting bar */
  hiddenFormats: FormatButton[];
  stickyTheme: StickyTheme;
  stickyOpacity: number;
  stickyOnTop: boolean;
  order: NoteOrder;
  /** The details of the note are open next to it */
  details: boolean;
  /** The folders are listed in the sidebar */
  foldersOpen: boolean;
  /** New versions are looked for and downloaded without asking */
  autoUpdate: boolean;
  /** The first screen has been seen */
  welcomed: boolean;
}

export const DEFAULT_SETTINGS: AppSettings = {
  language: "auto", theme: "auto", noteFont: "Merienda", textSize: 1, tray: true, trayIcon: "auto", quickNoteShortcut: "Alt+CommandOrControl+N", reopenStickies: true,
  multipleNotes: true, confirmDelete: true, spellcheck: true, hiddenFormats: [], stickyTheme: "yellow", stickyOpacity: 1, stickyOnTop: true, order: "newest",
  details: false, foldersOpen: false, autoUpdate: true, welcomed: false,
};

export const TEXT_SIZES = [0.85, 1, 1.15, 1.3, 1.5];

/** What was saved by another version may be missing or not valid */
export function readSettings(saved: string | undefined): AppSettings {
  let value: Record<string, unknown> = {};
  try {
    value = (saved && JSON.parse(saved)) || {};
  } catch { /* the defaults */ }
  const settings: Record<string, unknown> = { ...DEFAULT_SETTINGS };
  for (const [key, fallback] of Object.entries(DEFAULT_SETTINGS)) if (typeof value[key] === typeof fallback) settings[key] = value[key];
  const result = settings as unknown as AppSettings;
  result.theme = toTheme(result.theme);
  result.stickyTheme = toStickyTheme(result.stickyTheme);
  result.hiddenFormats = toHiddenFormats(result.hiddenFormats);
  if (!NOTE_FONTS.includes(result.noteFont)) result.noteFont = "Merienda";
  if (!TEXT_SIZES.includes(result.textSize)) result.textSize = 1;
  if (!TRAY_ICONS.includes(result.trayIcon)) result.trayIcon = "auto";
  if (!["auto", "it", "en"].includes(result.language)) result.language = "auto";
  if (!["newest", "oldest", "title"].includes(result.order)) result.order = "newest";
  result.stickyOpacity = clampOpacity(result.stickyOpacity);
  return result;
}

export const clampOpacity = (value: number) => (Number.isFinite(value) ? Math.min(1, Math.max(0.2, value)) : 1);
export { STICKY_THEMES };
