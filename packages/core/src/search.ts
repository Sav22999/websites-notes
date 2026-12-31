import { getNoteFolder, getNoteTags } from "./labels";
import type { NoteKind } from "./page-address";
import { getNoteScreenshots } from "./screenshot-model";
import { compareByDate, getNoteText, type NoteItem } from "./store";

export type NoteOrder = "newest" | "oldest" | "title";

export interface NoteFilters {
  /** Every word must be in the title, in the text, in the address or in the labels */
  query?: string;
  /** Other searches like `query`: a note is found when at least one of them, or `query`, finds it */
  terms?: string[];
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

const folded = new WeakMap<NoteItem["note"], string>();

function getSearchText(item: NoteItem): string {
  let text = folded.get(item.note);
  if (text === undefined) {
    const { note } = item;
    text = foldText([note.title ?? "", getNoteText(note), getNoteFolder(note), ...getNoteTags(note)].join("\n"));
    folded.set(note, text);
  }
  return text + "\n" + foldText(item.kind === "global" ? "" : item.url);
}

const toWords = (text: string): string[] => foldText(text).split(/\s+/).filter((word) => word !== "");

/** The terms with one more. The same words in another case, with other accents or spaces are not a new term */
export function addSearchTerm(terms: readonly string[], text: string): string[] {
  const words = toWords(text).join(" ");
  if (words === "" || terms.some((term) => toWords(term).join(" ") === words)) return [...terms];
  return [...terms, text.trim().replace(/\s+/g, " ")];
}

/** Where the words of one or more searches are in a text, as [start, end], in order and without overlaps: to mark them */
export function findSearchWords(text: string, searches: string | readonly string[]): [number, number][] {
  const words = [...new Set([searches].flat().flatMap(toWords))];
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

export function filterNotes(items: NoteItem[], filters: NoteFilters = {}): NoteItem[] {
  const searches = [...(filters.terms ?? []), filters.query ?? ""].map(toWords).filter((words) => words.length > 0);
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
    if (searches.length === 0) return true;
    const text = getSearchText(item);
    return searches.some((words) => words.every((word) => text.includes(word)));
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
