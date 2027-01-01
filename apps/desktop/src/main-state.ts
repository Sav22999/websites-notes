/** What the main window shows: section, filters, open note, dialogs. */
import { countFilters, filterNotes, getNoteFolder, groupBySite, joinSearch, type NoteFilters, type NoteItem, type NoteRef, type SearchTerm } from "@notefox/core";
import type { Section } from "@notefox/ui";
import { computed, inject, nextTick, reactive, ref, shallowRef, watch, type InjectionKey } from "vue";
import type { App } from "./app";
import { GLOBAL_KEY, type Place } from "./engine/place";
import type { Service } from "./engine/service";
import { NoteSession } from "./note-session";
import type { SettingsPage } from "./settings-pages";
import { createUpdates } from "./updates";

export type Dialog =
  | { kind: "delete"; items: NoteItem[] }
  | { kind: "export"; keys?: string[]; site?: string }
  | { kind: "import" }
  | { kind: "versions" }
  | { kind: "recent" }
  | { kind: "folder"; name?: string }
  | { kind: "delete-folder"; name: string }
  | { kind: "sign-in" }
  | { kind: "sign-out" }
  | { kind: "password" }
  | { kind: "delete-account" }
  | { kind: "delete-data" };

export type MainState = ReturnType<typeof createMainState>;
export const mainKey: InjectionKey<MainState> = Symbol("main");

export function useMain(): MainState {
  const main = inject(mainKey);
  if (!main) throw new Error("useMain() outside of the main window");
  return main;
}

const NO_FILTERS = { query: "", terms: [], kinds: [], colours: [], folder: null, tags: [], withScreenshots: false } as const;

export function createMainState(app: App & { engine: Service }) {
  const { state, notes, engine } = app;
  const updates = createUpdates(app);
  const section = ref<Section>("notes");
  /** null: the list of the folders, "" the notes without a folder */
  const folder = ref<string | null>(null);
  const site = ref<string | null>(null);
  const archive = ref(false);
  const settingsPage = ref<SettingsPage>("general");
  const filters = reactive({ ...NO_FILTERS, query: "" as string, terms: [] as SearchTerm[], kinds: [] as NoteItem["kind"][], colours: [] as string[], tags: [] as string[], folder: null as string | null });
  const filterOpen = ref(false);
  const session = shallowRef<NoteSession | null>(null);
  const selected = ref<Set<string>>(new Set());
  const dialog = shallowRef<Dialog | null>(null);
  /** In a narrow window the list and the note take turns */
  const showsNote = ref(false);
  const focusRequest = ref(0);

  // `revision` grows at every change of the notes: reading it here is what keeps the lists up to date
  const all = computed(() => (state.revision, engine.store.list()));
  const active = computed(() => all.value.filter((item) => !item.archived));
  const archivedCount = computed(() => all.value.length - active.value.length);
  const sites = computed(() => groupBySite(active.value));
  const folders = computed(() => {
    void all.value;
    const counts = new Map<string, number>();
    for (const item of active.value) counts.set(getNoteFolder(item.note), (counts.get(getNoteFolder(item.note)) ?? 0) + 1);
    return engine.store.labels("folder").map(({ name }) => ({ name, count: counts.get(name) ?? 0 }));
  });
  const tags = computed(() => (all.value, engine.store.labels("tag")));

  const listFilters = computed<NoteFilters>(() => ({
    ...filters, archived: section.value === "notes" && archive.value, order: state.settings.order,
    folder: section.value === "folders" ? folder.value : filters.folder,
  }));
  const list = computed(() => filterNotes(all.value, listFilters.value));
  /** What is looked for: the terms and the text which is being written */
  const searches = computed(() => joinSearch(filters.terms, filters.query));
  const filterCount = computed(() => countFilters({ ...filters, kinds: filters.kinds.length > 1 ? filters.kinds : [] }));
  const selectedItems = computed(() => all.value.filter((item) => selected.value.has(item.key)));
  const currentKey = computed(() => {
    const open = session.value?.ref.value;
    return open ? all.value.find((item) => item.url === open.url && item.id === open.id)?.key ?? null : null;
  });

  function clearFilters() {
    Object.assign(filters, { ...NO_FILTERS, terms: [], kinds: [], colours: [], tags: [] });
  }

  async function setSession(next: NoteSession | null) {
    const previous = session.value;
    session.value = next;
    selected.value = new Set();
    await previous?.close();
  }

  async function openNote(ref: NoteRef, show = true) {
    const open = session.value?.ref.value;
    if (!open || open.url !== ref.url || open.id !== ref.id) {
      const next = await NoteSession.open(notes, ref);
      if (!next) return;
      await setSession(next);
    }
    selected.value = new Set();
    if (show) showsNote.value = true;
  }

  /** A draft: it becomes a note with the first letter. In a folder it already belongs to it */
  async function newNote(place: Place = { url: GLOBAL_KEY, kind: "global" }) {
    // Only these two have a place for the open note
    if ((section.value !== "notes" && section.value !== "folders") || archive.value) goTo("notes");
    const inside = section.value === "folders" ? folder.value : null;
    await setSession(NoteSession.draft(notes, place, inside ? { "tag-folder": inside } : {}));
    showsNote.value = true;
    await nextTick();
    focusRequest.value++;
  }

  function goTo(next: Section, options: { folder?: string | null; site?: string | null; archive?: boolean; page?: SettingsPage } = {}) {
    section.value = next;
    folder.value = options.folder ?? null;
    archive.value = options.archive ?? false;
    if (next === "sites") site.value = options.site ?? site.value;
    if (options.page) settingsPage.value = options.page;
    showsNote.value = options.page !== undefined || (next === "sites" && options.site != null);
    selected.value = new Set();
    clearFilters();
    filterOpen.value = false;
  }

  /** From another window or from a site: the note must also be visible in its list */
  async function revealNote(ref: NoteRef) {
    const item = engine.store.get(ref);
    if (!item) return;
    goTo("notes", { archive: item.archived });
    await openNote(ref);
  }

  // The open note may have changed somewhere else, or be gone
  watch(() => state.revision, async () => {
    const open = session.value;
    if (!open) return;
    await open.reload();
    if (open.missing.value && session.value === open) {
      session.value = null;
      showsNote.value = false;
    }
  });

  return {
    section, folder, site, archive, settingsPage, filters, filterOpen, session, selected, dialog, showsNote, focusRequest,
    all, active, archivedCount, sites, folders, tags, list, searches, filterCount, selectedItems, currentKey,
    clearFilters, setSession, openNote, newNote, goTo, revealNote, updates,
  };
}
