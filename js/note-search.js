/**
 * The search with rules, the same in every product of Notefox. Nothing here knows the page: see js/all-notes.js
 *
 * A term is {text, mode, where}. All its words must be there, in any order, whatever their case and their accents.
 * - mode: "any", at least one of the terms with this rule is there; "must", always there; "not", never there
 * - where: "all"; "note", so title, text, address, folder, labels and date; "page", only the text of the page saved with the note
 */

const SEARCH_MODES = ["any", "must", "not"];
const SEARCH_PLACES = ["all", "note", "page"];
//the signs which phones and word processors write in place of a minus are good too
const SEARCH_SIGNS = /^([+\-\u2010-\u2015\u2212\uff0b\uff0d])(?=\S)/;
const SEARCH_PHRASE_LENGTH = 140;

/**
 * Lower case and without accents: "perche" finds "Perché". In Greek the last sigma is a sigma
 */
function foldText(text) {
    return text.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/ς/g, "σ");
}

function getSearchWords(text) {
    return foldText(text).split(/\s+/).filter((word) => word !== "");
}

/**
 * "+word" must be there, "-word" must not. A sign alone, or before a space, is normal text
 * @returns {{text: string, words: string[], mode: string, where: string}|null} - null when nothing is written
 */
function readSearchTerm(text) {
    const clean = text.trim().replace(/\s+/g, " ");
    const sign = (SEARCH_SIGNS.exec(clean) || [])[1];
    const words = sign === undefined ? clean : clean.slice(1);
    if (getSearchWords(words).length === 0) return null;
    return {text: words, words: getSearchWords(words), mode: sign === undefined ? "any" : ["+", "\uff0b"].includes(sign) ? "must" : "not", where: "all"};
}

/**
 * The same words with another case, other accents or other spaces are the same term
 */
function isSameSearchTerm(a, b) {
    return a.words.join(" ") === b.words.join(" ");
}

/**
 * @param texts {{note: string, page: string}} - already without accents, see foldText()
 * @param searchPages {boolean} - false: a term without a place doesn't look in the saved page
 */
function matchesSearch(texts, terms, searchPages) {
    const has = ({words, where}) => words.every((word) => (where !== "page" && texts.note.includes(word))
        || ((where === "page" || (where === "all" && searchPages)) && texts.page.includes(word)));
    const any = terms.filter((term) => term.mode === "any");
    return terms.every((term) => term.mode === "any" || has(term) === (term.mode === "must")) && (any.length === 0 || any.some(has));
}

/**
 * The words to mark in a note: not the ones which must not be there, or which are looked for only in the saved page
 */
function getWordsToMark(terms) {
    return Array.from(new Set(terms.filter((term) => term.mode !== "not" && term.where !== "page").flatMap((term) => term.words)));
}

/**
 * Where the words are in a text, in order and without overlaps
 * @param words {string[]} - see getSearchWords()
 * @returns {number[][]} - [start, end] of each one
 */
function findSearchWords(text, words) {
    if (words.length === 0 || text === "") return [];
    let folded = foldText(text);
    let places = null;
    //a letter can become more than one, or none: each one remembers its place. Nearly every text doesn't need it
    if (folded.length !== text.length || /[\u0300-\u036f]/.test(text)) {
        folded = "";
        places = [];
        let place = 0;
        for (const letter of text) {
            const simple = foldText(letter);
            for (let i = 0; i < simple.length; i++) places.push(place);
            folded += simple;
            place += letter.length;
        }
    }
    const getStart = (index) => places === null ? index : places[index];
    const getEnd = (index) => {
        let next = index + 1;
        if (places === null) return next;
        while (next < places.length && places[next] === places[index]) next++;
        return next < places.length ? places[next] : text.length;
    };
    const found = [];
    words.forEach((word) => {
        for (let at = folded.indexOf(word); at !== -1; at = folded.indexOf(word, at + word.length)) found.push([getStart(at), getEnd(at + word.length - 1)]);
    });
    return found.sort((a, b) => a[0] - b[0]).reduce((ranges, [start, end]) => {
        const last = ranges[ranges.length - 1];
        if (last !== undefined && start <= last[1]) last[1] = Math.max(last[1], end);
        else ranges.push([start, end]);
        return ranges;
    }, []);
}

/**
 * When a word is only in the saved page: the phrase of the page which has it, on one line. Without it
 * nobody would understand why the note is in the list
 * @param page {string} - the text of the page as it was saved
 * @returns {string|null}
 */
function findPagePhrase(texts, page, terms, searchPages) {
    for (const term of terms) {
        if (term.mode === "not" || term.where === "note" || (term.where === "all" && !searchPages)) continue;
        const words = term.words;
        if (!words.every((word) => texts.page.includes(word) || (term.where === "all" && texts.note.includes(word)))) continue;
        const word = words.find((candidate) => !texts.note.includes(candidate));
        if (word === undefined) continue;
        const [start, end] = findSearchWords(page, [word])[0] || [0, 0];
        //from the end of the phrase before to the end of this one, and not more than a line or two
        const before = page.slice(Math.max(0, start - SEARCH_PHRASE_LENGTH), start);
        const previous = /^[\s\S]*(?:[.!?。！？]\s|\n)/.exec(before);
        const from = start - before.length + (previous === null ? 0 : previous[0].length);
        const rest = /^[\s\S]*?(?=[.!?。！？](?:\s|$)|\n|$)/.exec(page.slice(end, end + SEARCH_PHRASE_LENGTH * 2));
        const line = page.slice(from, end + (rest === null ? 0 : rest[0].length)).replace(/\s+/g, " ").trim();
        if (line.length <= SEARCH_PHRASE_LENGTH) return line;
        const at = Math.max(0, (findSearchWords(line, [word])[0] || [0])[0] - Math.round(SEARCH_PHRASE_LENGTH / 3));
        const cut = at === 0 ? 0 : line.indexOf(" ", at) + 1;
        return (cut > 0 ? "…" : "") + line.slice(cut, cut + SEARCH_PHRASE_LENGTH).trim() + (cut + SEARCH_PHRASE_LENGTH < line.length ? "…" : "");
    }
    return null;
}
