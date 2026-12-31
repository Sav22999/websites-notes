/**
 * The languages of the interface and their texts.
 *
 * Loaded before js/languages/…/strings.js in the pages of the add-on, in the background scripts
 * (to know which file the sticky notes need) and in the websites where there is a sticky note.
 */

var lang = "";

var strings = []; //strings[language_code] = {};

//TODO!manually: add new languages here
/** The folder in js/languages of each language */
const LANGUAGE_FOLDERS = {
    "en": "en-UK",
    "it": "it-IT",
    "ar": "ar-SA",
    "zh-CN": "zh-CN",
    "zh-TW": "zh-TW",
    "cs": "cs-CZ",
    "da": "da-DK",
    "nl": "nl-NL",
    "fi": "fi-FI",
    "fr": "fr-FR",
    "de": "de-DE",
    "el": "el-GR",
    "ja": "ja-JP",
    "no": "no-NO",
    "pl": "pl-PL",
    "pt": "pt-PT",
    "pt-br": "pt-BR",
    "ro": "ro-RO",
    "ru": "ru-RU",
    "es": "es-ES",
    "sv-SE": "sv-SE",
    "uk": "uk-UA",
    "ia": "ia"
};
const supportedLanguages = Object.keys(LANGUAGE_FOLDERS);
let languageToUse = pickLanguage(browser.i18n.getUILanguage().toString());

/**
 * The language of the interface for a language of the browser ("it-IT", "zh-Hans", "nb-NO"...)
 * @returns {string} - one of supportedLanguages
 */
function pickLanguage(tag) {
    const full = tag.toLowerCase().replaceAll("_", "-");
    const same = supportedLanguages.find((language) => language.toLowerCase() === full);
    if (same !== undefined) return same;
    const base = full.split("-")[0];
    if (base === "zh") return /hant|tw|hk|mo/.test(full) ? "zh-TW" : "zh-CN";
    if (base === "pt") return full === "pt-pt" ? "pt" : "pt-br";
    if (base === "nb" || base === "nn") return "no";
    return supportedLanguages.find((language) => language.toLowerCase().split("-")[0] === base) || "en";
}

/**
 * Resolve a string of the catalogue, falling back to English when the selected
 * language does not have that key yet (so it never renders "undefined")
 * @param key {string} - the key of the string
 * @param fallback {string} - the text to be used when no catalogue has the key
 * @returns {string}
 */
function getString(key, fallback = "") {
    if (typeof strings !== "undefined" && strings !== null) {
        if (strings[languageToUse] !== undefined && strings[languageToUse][key] !== undefined) return strings[languageToUse][key];
        if (strings["en"] !== undefined && strings["en"][key] !== undefined) return strings["en"][key];
    }
    return fallback;
}

let pluralRules = null;

/**
 * A text with a number: "key-one", "key-other" and, for the languages which need them,
 * "key-zero", "key-two", "key-few" and "key-many"
 */
function getPlural(key, count) {
    if (pluralRules === null) pluralRules = new Intl.PluralRules(languageToUse);
    const text = getString(key + "-" + pluralRules.select(count)) || getString(key + "-other");
    return text.replace("{{count}}", new Intl.NumberFormat(languageToUse).format(count));
}
