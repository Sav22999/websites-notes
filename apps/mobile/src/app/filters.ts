import { computed, reactive, ref } from "vue";
import { countFilters, filterNotes, getNoteColour, hasSavedPages, joinSearch, type NoteFilters, type NoteItem, type NoteKind, type SearchTerm } from "@notefox/core";
import { keepWithPage } from "./navigation";
import { settings } from "./settings";

export interface ListFilters { folder: string | null; tags: string[]; colours: string[]; kinds: NoteKind[]; withScreenshots: boolean }

/** Search and filters of one list. Each screen has its own */
export function useFilters(items: () => NoteItem[], fixed: () => NoteFilters = () => ({})) {
  const { query, terms, filters } = keepWithPage(() => ({
    query: ref(""), terms: ref<SearchTerm[]>([]), filters: reactive<ListFilters>({ folder: null, tags: [], colours: [], kinds: [], withScreenshots: false }),
  }));
  const base = computed(() => filterNotes(items(), fixed()));
  const found = computed(() => filterNotes(items(), { ...filters, ...fixed(), query: query.value, terms: terms.value, order: settings.order }));
  const active = computed(() => countFilters(filters));
  /** The colours in use, the most frequent first */
  const colours = computed(() => {
    const counts = new Map<string, number>();
    for (const item of base.value) {
      const colour = getNoteColour(item.note);
      if (colour !== "none") counts.set(colour, (counts.get(colour) ?? 0) + 1);
    }
    return Array.from(counts, ([name, count]) => ({ name, count })).sort((a, b) => b.count - a.count);
  });
  const reset = () => Object.assign(filters, { folder: null, tags: [], colours: [], kinds: [], withScreenshots: false });
  /** Everything which is searched, for the marks in the cards. Empty without a search */
  const searches = computed(() => joinSearch(terms.value, query.value));
  const pages = computed(() => hasSavedPages(base.value));
  return { query, terms, searches, pages, filters, base, found, active, colours, reset };
}
export type Filters = ReturnType<typeof useFilters>;

/** Add or take away a value of a filter which accepts more than one */
export function toggleValue<Value>(list: Value[], value: Value): void {
  const index = list.indexOf(value);
  if (index < 0) list.push(value);
  else list.splice(index, 1);
}
