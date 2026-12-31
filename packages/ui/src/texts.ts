import { defineTexts, type TextParams } from "./locale";
import it from "./locales/it";
import en from "./locales/en";

/** Texts of the shared components */
export const uiText = defineTexts({ it, en });

/** What is before and after a word of a text, to draw that word in another way without cutting the sentence in pieces */
export function splitText(key: Parameters<typeof uiText>[0], name: string, params: TextParams = {}): [before: string, after: string] {
  const [before = "", after = ""] = uiText(key, { ...params, [name]: "\u0000" }).split("\u0000");
  return [before, after];
}
