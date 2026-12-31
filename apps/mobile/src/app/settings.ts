import { reactive, watch } from "vue";
import { setLocale, toHiddenFormats, type FormatButton } from "@notefox/ui";
import type { NoteOrder } from "@notefox/core";
import { keyValues } from "../native/platform";
import { applyTheme } from "../native/system-bars";

export const NOTE_FONTS = [
  "Merienda", "Inter", "Lora", "Noto Sans", "Noto Serif", "Open Sans", "Playfair Display", "Roboto", "Shantell Sans", "Source Code Pro", "Victor Mono",
] as const;
export const TEXT_SIZES = { small: 15, standard: 17, large: 20, larger: 24 } as const;

/** Preferences of this device: they are not synchronised */
export interface Settings {
  theme: "system" | "light" | "dark";
  font: (typeof NOTE_FONTS)[number];
  textSize: keyof typeof TEXT_SIZES;
  language: "system" | "it" | "en";
  order: NoteOrder;
  spellcheck: boolean;
  /** The buttons taken out of the formatting bar */
  hiddenFormats: FormatButton[];
  /** The folders are listed under their section in the sidebar */
  foldersOpen: boolean;
  /** The first start is over: tutorial, subscription and account have been shown */
  started: boolean;
}

const KEY = "app-settings";
export const settings = reactive<Settings>({
  theme: "system", font: "Merienda", textSize: "standard", language: "system", order: "newest", spellcheck: true, hiddenFormats: [], foldersOpen: false, started: false,
});

function applySettings(): void {
  const isDark = settings.theme === "dark" || (settings.theme === "system" && matchMedia("(prefers-color-scheme: dark)").matches);
  const language = settings.language === "system" ? navigator.language : settings.language;
  setLocale(language);
  const root = document.documentElement;
  root.lang = language.toLowerCase().startsWith("it") ? "it" : "en";
  root.dataset.theme = isDark ? "dark" : "light";
  root.style.setProperty("--font-note", `"${settings.font}", "Open Sans", sans-serif`);
  root.style.setProperty("--note-size", `${TEXT_SIZES[settings.textSize]}px`);
  applyTheme(settings.theme, isDark);
}

export async function loadSettings(): Promise<void> {
  const saved = (await keyValues.read([KEY]))[KEY];
  try {
    if (saved) Object.assign(settings, JSON.parse(saved));
  } catch {
    // Not readable: the first values are good
  }
  settings.hiddenFormats = toHiddenFormats(settings.hiddenFormats);
  applySettings();
  matchMedia("(prefers-color-scheme: dark)").addEventListener("change", applySettings);
  watch(settings, () => {
    applySettings();
    void keyValues.write({ [KEY]: JSON.stringify(settings) });
  });
}
