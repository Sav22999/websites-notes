/** What can be taken out of NfFormatBar, in the order of the bar. "styles" is bold, italic, underline and strikethrough together */
export const FORMAT_BUTTONS = [
  "history", "styles", "color", "highlight", "link", "image", "screenshot", "heading", "bullets", "numbers", "code", "spellcheck", "clear",
] as const;
export type FormatButton = (typeof FORMAT_BUTTONS)[number];

/** The buttons someone has taken out, from the saved settings: what is missing or not known is shown */
export const toHiddenFormats = (saved: unknown): FormatButton[] => (Array.isArray(saved) ? FORMAT_BUTTONS.filter((button) => saved.includes(button)) : []);
