import { locale } from "./locale";

/** The 27 colours of the add-on: the value is the CSS name saved in "tag-colour" */
export const NOTE_COLORS = {
  red: ["Rosso", "Red"], yellow: ["Giallo", "Yellow"], orange: ["Arancione", "Orange"], green: ["Verde", "Green"],
  blue: ["Blu", "Blue"], purple: ["Viola", "Purple"], pink: ["Rosa", "Pink"], brown: ["Marrone", "Brown"],
  gray: ["Grigio", "Grey"], black: ["Nero", "Black"], white: ["Bianco", "White"], aquamarine: ["Acquamarina", "Aquamarine"],
  turquoise: ["Turchese", "Turquoise"], coral: ["Corallo", "Coral"], cyan: ["Ciano", "Cyan"],
  darkgreen: ["Verde scuro", "Dark green"], violet: ["Violetto", "Violet"], lime: ["Lime", "Lime"],
  fuchsia: ["Fucsia", "Fuchsia"], indigo: ["Indaco", "Indigo"], lavender: ["Lavanda", "Lavender"],
  teal: ["Verde acqua", "Teal"], navy: ["Blu marino", "Navy"], olive: ["Verde oliva", "Olive"], plum: ["Prugna", "Plum"],
  salmon: ["Salmone", "Salmon"], snow: ["Bianco neve", "Snow white"],
} as const satisfies Record<string, readonly [string, string]>;

export type NoteColorName = keyof typeof NOTE_COLORS;
export const NOTE_COLOR_NAMES = Object.keys(NOTE_COLORS) as NoteColorName[];

/** "none", an empty value and an unknown colour all mean a note without a colour */
export function toNoteColor(value: string | null | undefined): NoteColorName | null {
  return value && Object.hasOwn(NOTE_COLORS, value) ? (value as NoteColorName) : null;
}

export function noteColorName(color: NoteColorName): string {
  return NOTE_COLORS[color][locale.value === "it" ? 0 : 1];
}

/** Style of the elements which show the colour of a note */
export function noteColorStyle(value: string | null | undefined): { "--note"?: string } {
  const color = toNoteColor(value);
  return color ? { "--note": color } : {};
}
