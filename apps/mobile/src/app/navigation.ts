import { computed, onScopeDispose, ref, shallowReactive, shallowRef, watch, type Ref } from "vue";
import type { NoteRef } from "@notefox/core";
import type { Section } from "@notefox/ui";

export type SettingsPage =
  | "account" | "sync" | "sign-in" | "sign-up" | "theme" | "font" | "text-size" | "formats" | "language" | "safari" | "password" | "delete-account"
  | "two-factor" | "history" | "export" | "import" | "devices" | "about";

/** What a new note starts from: the site which is open, or a page sent with Share */
export interface NewNote { address?: string; title?: string; text?: string; folder?: string; tag?: string }

export type Page =
  | { name: "notes" } | { name: "sites" } | { name: "folders" } | { name: "settings" }
  | { name: "site"; site: string } | { name: "globals" } | { name: "folder"; folder: string } | { name: "tag"; tag: string } | { name: "archive" } | { name: "labels" }
  | { name: "note"; note: NoteRef } | { name: "new-note"; from?: NewNote } | { name: "conflict"; note: NoteRef } | { name: "settings-page"; page: SettingsPage };

const ROOTS: Record<Section, Page> = { notes: { name: "notes" }, sites: { name: "sites" }, folders: { name: "folders" }, settings: { name: "settings" } };
const DETAILS: Page["name"][] = ["note", "new-note", "conflict", "settings-page"];

export const section = ref<Section>("notes");
const stack = shallowRef<Page[]>([ROOTS.notes]);

export const page = computed(() => stack.value[stack.value.length - 1]);
/** With two columns: the list on the left, what is open on the right */
export const listPage = computed(() => stack.value.filter(({ name }) => !DETAILS.includes(name)).at(-1)!);
export const detailPage = computed(() => (DETAILS.includes(page.value.name) ? page.value : null));
/** Opened from the list: with three columns there is nothing to go back to */
export const isFirstDetail = computed(() => stack.value.filter(({ name }) => DETAILS.includes(name)).length === 1);

const kept = new WeakMap<Page, object>();
/** State of a list which is still there going back to it from a note, and not after changing section */
export function keepWithPage<State extends object>(create: () => State): State {
  const page = listPage.value;
  const state = (kept.get(page) as State | undefined) ?? create();
  kept.set(page, state);
  return state;
}

/** Something open above the screens (a panel, a window) which the back gesture closes first */
const closers = shallowReactive<(() => void)[]>([]);
export const layerCount = computed(() => closers.length);
export function openLayer(close: () => void): () => void {
  closers.push(close);
  return () => {
    const index = closers.lastIndexOf(close);
    if (index >= 0) closers.splice(index, 1);
  };
}

/** The term of the search whose rule is open, for NfSearchBar: the back gesture closes it */
export function useSearchRule(): Ref<string | null> {
  const rule = ref<string | null>(null);
  let release: (() => void) | undefined;
  watch(rule, (term) => {
    release?.();
    release = term === null ? undefined : openLayer(() => { rule.value = null; });
  });
  onScopeDispose(() => release?.());
  return rule;
}

export function selectSection(next: Section): void {
  // A new page, so what was kept with the old one is gone (see keepWithPage)
  stack.value = [section.value === next ? stack.value[0] : { ...ROOTS[next] }];
  section.value = next;
}

/** From a list another detail takes the place of the one which is open; from a detail it goes above it */
export function open(next: Page, isAbove = false): void {
  const current = isAbove || !DETAILS.includes(next.name) ? stack.value : stack.value.filter(({ name }) => !DETAILS.includes(name));
  stack.value = [...current, next];
}

export function replace(next: Page): void {
  stack.value = [...stack.value.slice(0, -1), next];
}

/** Inside a section: the swipe never changes section, the back button of Android does */
export const canGoBack = () => closers.length > 0 || stack.value.length > 1;

/** From a sheet which is closing: its layer is still there until the next drawing, and back() would only close that */
export function leavePage(): void {
  for (const close of closers.splice(0).reverse()) close();
  back();
}

/** false when there is nothing to go back to */
export function back(): boolean {
  const close = closers.pop();
  if (close) {
    close();
    return true;
  }
  if (stack.value.length > 1) {
    stack.value = stack.value.slice(0, -1);
    return true;
  }
  if (section.value !== "notes") {
    selectSection("notes");
    return true;
  }
  return false;
}
