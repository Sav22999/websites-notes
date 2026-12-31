import { ref } from "vue";

export type Locale = "it" | "en";
export const LOCALES: readonly Locale[] = ["it", "en"];

/** Language of the interface, shared by the components and by the apps */
export const locale = ref<Locale>("en");

export function setLocale(value: string | undefined | null): void {
  locale.value = value?.toLowerCase().startsWith("it") ? "it" : "en";
}

export type TextParams = Record<string, string | number>;

/**
 * Texts of a package, one file per language. The returned function follows `locale`.
 * "{count}" is replaced by the parameter; "one|many" is chosen by `count`.
 */
export function defineTexts<Key extends string>(texts: Record<Locale, Record<Key, string>>) {
  return (key: Key, params: TextParams = {}): string => {
    let text: string = texts[locale.value][key] ?? texts.en[key] ?? key;
    if (params.count !== undefined && text.includes("|")) text = text.split("|")[Number(params.count) === 1 ? 0 : 1];
    return text.replace(/\{(\w+)\}/g, (match, name: string) => (params[name] === undefined ? match : String(params[name])));
  };
}
