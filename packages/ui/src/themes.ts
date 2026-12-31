/** Themes of the interface, with the names used by the add-on ("theme" in its settings) */
export const THEMES = [
  "auto", "light", "dark", "lighter", "darker", "blue-light", "blue-dark", "lavender-light", "lavender-dark", "retro-pink-light", "retro-pink-dark",
  "matcha-light", "matcha-dark", "forest-light", "forest-dark", "retro-teal-light", "retro-teal-dark",
] as const;
export type Theme = (typeof THEMES)[number];

export const toTheme = (value: string | null | undefined): Theme => (
  (THEMES as readonly string[]).includes(value ?? "") ? (value as Theme) : "auto"
);

/** Values of data-theme and data-palette for a theme */
export function resolveTheme(theme: Theme, isSystemDark: boolean): { theme: "light" | "dark"; palette: string | null } {
  if (theme === "auto") return { theme: isSystemDark ? "dark" : "light", palette: null };
  if (theme === "light" || theme === "dark") return { theme, palette: null };
  if (theme === "lighter") return { theme: "light", palette: "mono" };
  if (theme === "darker") return { theme: "dark", palette: "mono" };
  const isDark = theme.endsWith("-dark");
  return { theme: isDark ? "dark" : "light", palette: theme.slice(0, isDark ? -"-dark".length : -"-light".length) };
}

export function applyTheme(theme: Theme, isSystemDark: boolean, element: HTMLElement = document.documentElement): void {
  const resolved = resolveTheme(theme, isSystemDark);
  element.dataset.theme = resolved.theme;
  if (resolved.palette) element.dataset.palette = resolved.palette;
  else delete element.dataset.palette;
}

/** Fonts the user can choose for the notes, the same as the add-on. The first one is the default */
export const NOTE_FONTS = [
  "Merienda", "Open Sans", "Shantell Sans", "Inter", "Lora", "Noto Sans", "Noto Serif", "Roboto", "Playfair Display", "Victor Mono", "Source Code Pro",
] as const;
export type NoteFont = (typeof NOTE_FONTS)[number];
