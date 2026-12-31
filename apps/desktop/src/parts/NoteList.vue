<script setup lang="ts">
import { findPagePhrase, hasSavedPages, type NoteItem, type NoteOrder, type ReadableMessage } from "@notefox/core";
import { NfButton, NfEmptyState, NfIcon, NfMenu, NfMessage, NfNoteCard, NfPopover, NfScopeSwitch, NfSearchBar, NfSearchSummary, uiText, type MenuItem } from "@notefox/ui";
import { computed, nextTick, ref, watch } from "vue";
import { useEngine } from "../app";
import { SHORTCUTS, showShortcut } from "../commands";
import { toOpenAddress } from "../engine/place";
import { useMain } from "../main-state";
import { cardProps } from "../notes";
import { t } from "../texts";
import ContextMenu from "./ContextMenu.vue";
import FilterPanel from "./FilterPanel.vue";

const props = defineProps<{ narrow?: boolean; notice?: ReadableMessage | null }>();
defineEmits<{ "close-notice": [] }>();
const { platform, state, notes, engine } = useEngine();
const main = useMain();
const { section, folder, folders, archive, archivedCount, filters, filterOpen, filterCount, list, searches, selected, currentKey, all } = main;
const search = ref<InstanceType<typeof NfSearchBar>>();
const scroller = ref<HTMLElement>();
defineExpose({ focusSearch: () => search.value?.focus() });

/** Long lists are drawn while they are scrolled */
const STEP = 40;
const limit = ref(STEP);
const shown = computed(() => list.value.slice(0, limit.value));
function onScroll() {
  const { scrollTop, scrollHeight, clientHeight } = scroller.value!;
  if (scrollHeight - scrollTop - clientHeight < 800 && limit.value < list.value.length) limit.value += STEP;
}
watch(() => [section.value, folder.value, archive.value, JSON.stringify(searches.value), filters.kinds.length, filters.tags.length, filters.colours.length, filters.folder, state.settings.order], () => {
  limit.value = STEP;
  scroller.value?.scrollTo(0, 0);
});

const kind = computed(() => (filters.kinds.length === 1 ? filters.kinds[0] : "all"));
const setKind = (value: string) => { filters.kinds = value === "all" ? [] : [value as NoteItem["kind"]]; };
const orders = computed(() => (["newest", "oldest", "title"] as const).map((id) => ({ id, label: t(`list.order.${id}`), checked: state.settings.order === id })));
const isFiltered = computed(() => searches.value.length > 0 || filterCount.value > 0 || filters.kinds.length > 0);

let anchor = 0;
function press(event: MouseEvent, item: NoteItem, index: number) {
  if (event.shiftKey) {
    const from = Math.min(anchor, index);
    selected.value = new Set(list.value.slice(from, Math.max(anchor, index) + 1).map(({ key }) => key));
    return;
  }
  anchor = index;
  if (platform.os === "mac" ? event.metaKey : event.ctrlKey) {
    const next = new Set(selected.value.size === 0 && currentKey.value ? [currentKey.value] : selected.value);
    if (!next.delete(item.key)) next.add(item.key);
    selected.value = next;
    return;
  }
  void main.openNote(item);
}
const isCurrent = (item: NoteItem) => (selected.value.size > 0 ? selected.value.has(item.key) : item.key === currentKey.value);

async function onKey(event: KeyboardEvent) {
  const step = { ArrowDown: 1, ArrowUp: -1 }[event.key];
  if (!step || event.metaKey || event.ctrlKey || event.altKey) return;
  const cards = Array.from(scroller.value!.querySelectorAll<HTMLElement>(".nf-note-card"));
  const at = cards.indexOf(document.activeElement as HTMLElement);
  const next = cards[at + step];
  if (at === -1 || !next) return;
  event.preventDefault();
  next.focus();
  // With the note next to the list the arrows also open it
  if (!props.narrow) await main.openNote(list.value[at + step], false);
}
/** The note opened from somewhere else must be visible in the list */
watch(currentKey, async (key) => {
  const index = key === null ? -1 : list.value.findIndex((item) => item.key === key);
  if (index === -1) return;
  if (index >= limit.value) limit.value = index + STEP;
  await nextTick();
  scroller.value?.querySelector('.nf-note-card[aria-current="true"]')?.scrollIntoView({ block: "nearest" });
});

const menu = ref<{ x: number; y: number; items: NoteItem[] } | null>(null);
function openMenu(event: MouseEvent, item: NoteItem) {
  const items = selected.value.has(item.key) ? main.selectedItems.value : [item];
  menu.value = { x: event.clientX, y: event.clientY, items };
}
const menuItems = computed<MenuItem[]>(() => {
  const items = menu.value?.items ?? [];
  const [first] = items;
  const one: MenuItem[] = items.length === 1 ? [
    { id: "open-window", label: t("command.open-window"), icon: "panel" }, { id: "sticky", label: t("note.sticky"), icon: "sticky-open" },
    ...(first.kind === "global" ? [] : [{ id: "open-page", label: t("command.open-page"), icon: "external-link" }, { id: "copy-link", label: t("command.copy-link"), icon: "copy" }]),
  ] : [];
  return [
    ...one, { id: "archive", label: t(archive.value ? "command.unarchive" : "command.archive"), icon: "archive", separated: one.length > 0 },
    { id: "export", label: t("command.export"), icon: "export" }, { id: "delete", label: t("command.delete"), icon: "trash", danger: true, separated: true },
  ];
});
function runMenu(id: string) {
  const items = menu.value?.items ?? [];
  const [item] = items;
  menu.value = null;
  if (!item) return;
  if (id === "open-window") void notes.openNoteWindow(item);
  else if (id === "sticky") void notes.openSticky(item);
  else if (id === "open-page") void platform.openUrl(toOpenAddress(item.url));
  else if (id === "copy-link") void platform.writeClipboard(toOpenAddress(item.url));
  else if (id === "archive") engine.store.setArchived(items, !archive.value);
  else if (id === "export") main.dialog.value = { kind: "export", keys: items.map(({ key }) => key) };
  else if (id === "delete") main.dialog.value = { kind: "delete", items };
}

const folderMenu = computed<MenuItem[]>(() => [
  { id: "folder:", label: uiText("nav.folders"), icon: "left" },
  ...folders.value.map(({ name }) => ({ id: `folder:${name}`, label: name, icon: "folder", checked: name === folder.value })),
]);
const folderActions = computed<MenuItem[]>(() => [
  { id: "rename", label: t("folders.rename"), icon: "edit" }, { id: "export", label: t("command.export"), icon: "export" },
  { id: "delete", label: t("folders.delete"), icon: "trash", danger: true, separated: true },
]);
function runFolder(id: string) {
  const name = folder.value ?? "";
  if (id === "rename") main.dialog.value = { kind: "folder", name };
  else if (id === "delete") main.dialog.value = { kind: "delete-folder", name };
  else if (id === "export") main.dialog.value = { kind: "export", keys: engine.store.list().filter((item) => item.note["tag-folder"] === name).map(({ key }) => key) };
  else if (id.startsWith("folder:")) main.goTo("folders", { folder: id.slice(7) || null });
}
</script>

<template>
  <section class="app-list" :class="!narrow && 'nf-panel'" :aria-label="t('list.label')">
    <div class="app-list__top" data-tauri-drag-region>
      <NfSearchBar
        ref="search" v-model="filters.query" v-model:terms="filters.terms" :found="list.length" :pages="hasSavedPages(all)" filterable :filters="filterCount" :filter-open="filterOpen"
        :shortcut="showShortcut(SHORTCUTS.find, platform.os)" @filter="filterOpen = !filterOpen"
      />
    </div>
    <div v-if="section === 'folders'" class="app-list__folder">
      <NfIcon name="folder" :size="20" /><strong>{{ folder }}</strong><span>{{ t("list.count", { count: list.length }) }}</span>
      <NfPopover>
        <template #button="{ toggle, open }"><NfButton variant="secondary" :aria-expanded="open" @click="toggle">{{ t("folders.change") }}<NfIcon name="down" :size="14" /></NfButton></template>
        <template #default="{ close }"><NfMenu :items="folderMenu" :label="t('folders.change')" @select="close(); runFolder($event)" /></template>
      </NfPopover>
      <NfPopover>
        <template #button="{ toggle, open }"><button type="button" class="nf-icon-button" :aria-label="t('folders.actions')" :title="t('folders.actions')" :aria-expanded="open" @click="toggle"><NfIcon name="more" :size="20" /></button></template>
        <template #default="{ close }"><NfMenu :items="folderActions" :label="t('folders.actions')" @select="close(); runFolder($event)" /></template>
      </NfPopover>
    </div>
    <NfScopeSwitch v-else-if="!filterOpen" :model-value="kind" all @update:model-value="setKind" />
    <FilterPanel v-if="filterOpen" />

    <div class="app-list__info">
      <NfSearchSummary v-if="searches.length" :count="list.length" :terms="filters.terms" :query="filters.query" />
      <template v-else-if="archive"><strong>{{ t("list.archive", { count: archivedCount }) }}</strong> · <button type="button" class="nf-link" @click="main.goTo('notes')">{{ t("list.back") }}</button></template>
      <template v-else>
        <strong>{{ t("list.count", { count: list.length }) }}</strong>
        <template v-if="section === 'notes' && archivedCount && !isFiltered"> · <button type="button" class="nf-link" @click="main.goTo('notes', { archive: true })">{{ t("list.archive", { count: archivedCount }) }}</button></template>
      </template>
      <button v-if="isFiltered" type="button" class="nf-link app-list__right" @click="main.clearFilters">{{ t(filterCount || filters.kinds.length ? "list.clearFilters" : "empty.clearSearch") }}</button>
      <span v-else class="app-list__right"><NfPopover>
        <template #button="{ toggle, open }"><button type="button" class="app-order" :aria-expanded="open" :title="t('list.order')" @click="toggle"><NfIcon name="sort" :size="16" />{{ t(`list.order.${state.settings.order}`) }}</button></template>
        <template #default="{ close }"><NfMenu :items="orders" :label="t('list.order')" @select="close(); notes.changeSettings({ order: $event as NoteOrder })" /></template>
      </NfPopover></span>
    </div>

    <div ref="scroller" class="app-list__scroll" @scroll.passive="onScroll" @keydown="onKey">
      <NfMessage v-if="notice && section === 'notes' && !archive && !isFiltered" :message="notice" @close="$emit('close-notice')" @open="platform.openUrl" />
      <NfNoteCard
        v-for="(item, index) in shown" :key="item.key" v-bind="cardProps(item)" :current="isCurrent(item)" :query="searches" :page="findPagePhrase(item, searches)" @click="press($event, item, index)"
        @dblclick="notes.openNoteWindow(item)" @contextmenu.prevent="openMenu($event, item)"
      />
      <NfEmptyState v-if="list.length === 0 && isFiltered" icon="search" :title="t('empty.search')">
        {{ t("empty.searchText") }}<template #actions><NfButton variant="secondary" @click="main.clearFilters">{{ t(filterCount || filters.kinds.length ? "list.clearFilters" : "empty.clearSearch") }}</NfButton></template>
      </NfEmptyState>
      <NfEmptyState v-else-if="list.length === 0 && archive" icon="archive" :title="t('empty.archive')">{{ t("empty.archiveText") }}</NfEmptyState>
      <NfEmptyState v-else-if="list.length === 0 && section === 'folders'" icon="folder" :title="t('empty.folder', { name: folder ?? '' })">{{ t("empty.folderText") }}</NfEmptyState>
      <NfEmptyState v-else-if="all.length === 0 || list.length === 0" icon="all-notes" :title="t('empty.notes')">
        <!-- Next to the list there is already a place with the same button -->
        {{ t("empty.notesText") }}<template v-if="narrow || all.length" #actions><NfButton icon="plus" @click="main.newNote()">{{ uiText("nav.new") }}</NfButton></template>
      </NfEmptyState>
    </div>
    <ContextMenu v-if="menu" :key="`${menu.x}-${menu.y}`" :x="menu.x" :y="menu.y" :items="menuItems" :label="t('note.actions')" @select="runMenu" @close="nextTick(() => { menu = null; })" />
  </section>
</template>
