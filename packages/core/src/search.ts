import { getNoteFolder, getNoteTags } from "./labels";
import type { NoteKind } from "./page-address";
import { getNoteScreenshots } from "./screenshot-model";
import { compareByDate, getNoteText, type NoteItem } from "./store";

export type NoteOrder = "newest" | "oldest" | "title";

/** any: at least one of the terms with this rule is there. must: always there. not: never there */
export type SearchMode = "any" | "must" | "not";
/** note: title, text, address, labels and date. page: only the text of the web page saved with the note */
export type SearchPlace = "all" | "note" | "page";
/** Every word of the text counts, in any order, whatever its case and its accents */
export interface SearchTerm { text: string; mode: SearchMode; where: SearchPlace }

export interface NoteFilters {
  /** The text which is being written: it counts as one more term, also with + or - before it */
  query?: string;
  terms?: readonly SearchTerm[];
  /** false: a term without a place does not look in the saved page */
  searchPages?: boolean;
  archived?: boolean;
  /** "" are the notes without a folder */
  folder?: string | null;
  tags?: string[];
  colours?: string[];
  kinds?: NoteKind[];
  site?: string | null;
  withScreenshots?: boolean;
  order?: NoteOrder;
}

/** Lower case and without accents: "perche" finds "Perché" */
export function foldText(text: string): string {
  return text.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
}

const foldedNotes = new WeakMap<NoteItem["note"], string>();
const foldedPages = new WeakMap<NoteItem["note"], string>();

function getSearchText(item: NoteItem): string {
  const { note } = item;
  let text = foldedNotes.get(note);
  if (text === undefined) {
    text = foldText([note.title ?? "", getNoteText(note), getNoteFolder(note), ...getNoteTags(note), note["last-update"] ?? ""].join("\n"));
    foldedNotes.set(note, text);
  }
  return text + "\n" + foldText(item.kind === "global" ? "" : item.url);
}

const getPageContent = (note: NoteItem["note"]): string => (typeof note.content === "string" ? note.content : "");

function getPageText(note: NoteItem["note"]): string {
  let text = foldedPages.get(note);
  if (text === undefined) foldedPages.set(note, (text = foldText(getPageContent(note))));
  return text;
}

/** Without a saved page there is nothing to look for in the pages */
export const hasSavedPages = (items: readonly NoteItem[]): boolean => items.some(({ note }) => getPageContent(note).trim() !== "");

const toWords = (text: string): string[] => foldText(text).split(/\s+/).filter((word) => word !== "");

/** The signs which phones and word processors write in place of a minus are good too */
const SIGNS = /^([+\-\u2010-\u2015\u2212\uff0b\uff0d])(?=\S)/;

/** "+word" must be there, "-word" must not. A sign alone, or before a space, is normal text. null: nothing is written */
export function readSearchTerm(text: string): SearchTerm | null {
  const clean = text.trim().replace(/\s+/g, " ");
  const sign = SIGNS.exec(clean)?.[1];
  const words = sign ? clean.slice(1) : clean;
  if (toWords(words).length === 0) return null;
  return { text: words, mode: sign === undefined ? "any" : sign === "+" || sign === "\uff0b" ? "must" : "not", where: "all" };
}

/** The same words with another case, other accents or other spaces are the same term */
export const isSameTerm = (a: string, b: string): boolean => toWords(a).join(" ") === toWords(b).join(" ");

/** The terms with one more. A term which is already there takes the new rule and stays where it is */
export function addSearchTerm(terms: readonly SearchTerm[], text: string): SearchTerm[] {
  const added = readSearchTerm(text);
  if (!added) return [...terms];
  if (!terms.some((term) => isSameTerm(term.text, added.text))) return [...terms, added];
  return terms.map((term) => (isSameTerm(term.text, added.text) ? { ...term, mode: added.mode } : term));
}

/** Everything which is searched: the terms and the text which is being written */
export function joinSearch(terms: readonly SearchTerm[] = [], query = ""): SearchTerm[] {
  const written = readSearchTerm(query);
  return written ? [...terms, written] : [...terms];
}

/**
 * Where the words of one or more searches are in the text of a note, as [start, end], in order and without overlaps: to mark them.
 * What must not be there, or is searched only in the saved page, is not marked.
 */
export function findSearchWords(text: string, searches: string | readonly (string | SearchTerm)[]): [number, number][] {
  const texts = [searches].flat().flatMap((search) => (typeof search === "string" ? search : search.mode === "not" || search.where === "page" ? [] : search.text));
  const words = [...new Set(texts.flatMap(toWords))];
  if (words.length === 0) return [];
  // A letter can become more than one, or none: each one remembers its place in the text. Nearly every text does not need it
  let foldedText = foldText(text);
  let places: number[] | null = null;
  if (foldedText.length !== text.length || /[\u0300-\u036f]/.test(text)) {
    foldedText = "";
    places = [];
    let place = 0;
    for (const letter of text) {
      const simple = foldText(letter);
      for (let i = 0; i < simple.length; i++) places.push(place);
      foldedText += simple;
      place += letter.length;
    }
  }
  const startOf = (index: number) => (places ? places[index] : index);
  const endOf = (index: number) => {
    let next = index + 1;
    while (places && next < places.length && places[next] === places[index]) next++;
    return places ? places[next] ?? text.length : next;
  };
  const found: [number, number][] = [];
  for (const word of words) {
    for (let at = foldedText.indexOf(word); at >= 0; at = foldedText.indexOf(word, at + word.length)) found.push([startOf(at), endOf(at + word.length - 1)]);
  }
  return found.sort((a, b) => a[0] - b[0]).reduce<[number, number][]>((ranges, [start, end]) => {
    const last = ranges.at(-1);
    if (last && start <= last[1]) last[1] = Math.max(last[1], end);
    else ranges.push([start, end]);
    return ranges;
  }, []);
}

export const getNoteColour = (note: NoteItem["note"]): string => (note["tag-colour"] ?? "").trim().toLowerCase() || "none";

/** How many filters are active, for the number on the button. The search and the archive are not filters */
export function countFilters(filters: NoteFilters): number {
  return (filters.folder !== undefined && filters.folder !== null ? 1 : 0) + (filters.tags?.length ? 1 : 0) + (filters.colours?.length ? 1 : 0)
    + (filters.kinds?.length ? 1 : 0) + (filters.withScreenshots ? 1 : 0);
}

/** Tells if a note is found by the terms */
function createSearch(terms: readonly SearchTerm[], searchPages: boolean): (item: NoteItem) => boolean {
  const searches = terms.map(({ text, mode, where }) => ({ words: toWords(text), mode, where })).filter(({ words }) => words.length > 0);
  if (searches.length === 0) return () => true;
  const hasAny = searches.some(({ mode }) => mode === "any");
  return (item) => {
    const text = getSearchText(item);
    const has = ({ words, where }: (typeof searches)[number]) => words.every((word) => (where !== "page" && text.includes(word))
      || ((where === "page" || (where === "all" && searchPages)) && getPageText(item.note).includes(word)));
    return searches.every((search) => search.mode === "any" || has(search) === (search.mode === "must"))
      && (!hasAny || searches.some((search) => search.mode === "any" && has(search)));
  };
}

const PHRASE = 140;
/**
 * When a word was found only in the saved page: the phrase of the page which has it, on one line. Otherwise null.
 * Without it nobody would understand why the note is in the list.
 */
export function findPagePhrase(item: NoteItem, terms: readonly SearchTerm[], searchPages = true): string | null {
  const text = getSearchText(item);
  for (const term of terms) {
    if (term.mode === "not" || term.where === "note" || (term.where === "all" && !searchPages)) continue;
    const words = toWords(term.text);
    if (!words.every((word) => getPageText(item.note).includes(word) || (term.where === "all" && text.includes(word)))) continue;
    const word = words.find((word) => !text.includes(word));
    if (word === undefined) continue;
    const page = getPageContent(item.note);
    const [start, end] = findSearchWords(page, word)[0] ?? [0, 0];
    // From the end of the phrase before to the end of this one, and not more than a line or two
    const before = page.slice(Math.max(0, start - PHRASE), start);
    const from = start - (before.length - (/^[\s\S]*(?:[.!?。！？]\s|\n)/.exec(before)?.[0].length ?? 0));
    const phrase = /^[\s\S]*?(?=[.!?。！？](?:\s|$)|\n|$)/.exec(page.slice(end))?.[0].length ?? 0;
    const line = page.slice(from, end + phrase).replace(/\s+/g, " ").trim();
    if (line.length <= PHRASE) return line;
    const at = Math.max(0, findSearchWords(line, word)[0][0] - PHRASE / 3);
    const cut = at === 0 ? 0 : line.indexOf(" ", at) + 1;
    return (cut ? "…" : "") + line.slice(cut, cut + PHRASE).trim() + (cut + PHRASE < line.length ? "…" : "");
  }
  return null;
}

export function filterNotes(items: NoteItem[], filters: NoteFilters = {}): NoteItem[] {
  const isFound = createSearch(joinSearch(filters.terms, filters.query), filters.searchPages ?? true);
  const result = items.filter((item) => {
    const { note } = item;
    if (item.archived !== (filters.archived ?? false)) return false;
    if (filters.site !== undefined && filters.site !== null && item.site !== filters.site) return false;
    if (filters.kinds?.length && !filters.kinds.includes(item.kind)) return false;
    if (filters.folder !== undefined && filters.folder !== null && getNoteFolder(note) !== filters.folder) return false;
    if (filters.colours?.length && !filters.colours.includes(getNoteColour(note))) return false;
    if (filters.withScreenshots && getNoteScreenshots(note).length === 0) return false;
    if (filters.tags?.length) {
      const tags = getNoteTags(note);
      if (!filters.tags.every((tag) => tags.includes(tag))) return false;
    }
    return isFound(item);
  });
  if (filters.order === "title") {
    const title = (item: NoteItem) => (item.note.title || getNoteText(item.note)).trim();
    return result.sort((a, b) => title(a).localeCompare(title(b)) || compareByDate(a, b));
  }
  return result.sort(filters.order === "oldest" ? (a, b) => compareByDate(b, a) : compareByDate);
}

export interface SiteGroup { site: string; count: number; items: NoteItem[] }

/** The global notes (site "") first, then the sites by name */
export function groupBySite(items: NoteItem[]): SiteGroup[] {
  const groups = new Map<string, NoteItem[]>();
  for (const item of items) groups.set(item.site, [...(groups.get(item.site) ?? []), item]);
  return Array.from(groups, ([site, notes]) => ({ site, count: notes.length, items: notes.sort(compareByDate) }))
    .sort((a, b) => (a.site === "" ? -1 : b.site === "" ? 1 : a.site.localeCompare(b.site)));
}
