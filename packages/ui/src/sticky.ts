/** Six sheets, the same as the themes of the sticky notes of the add-on ("sticky-theme") */
export const STICKY_THEMES = ["yellow", "lime", "cyan", "pink", "white", "black"] as const;
export type StickyTheme = (typeof STICKY_THEMES)[number];

export function toStickyTheme(value: string | null | undefined): StickyTheme {
  return (STICKY_THEMES as readonly string[]).includes(value ?? "") ? (value as StickyTheme) : "yellow";
}
