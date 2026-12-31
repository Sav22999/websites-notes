<script setup lang="ts">
import { computed, ref } from "vue";
import { NfIcon, NfMessage, NfSearchBar, NfSearchSummary, NfTag, noteColorName, toNoteColor, uiText } from "@notefox/ui";
import FilterSheet from "../components/FilterSheet.vue";
import NoteList from "../components/NoteList.vue";
import OrderMenu from "../components/OrderMenu.vue";
import ScreenHeader from "../components/ScreenHeader.vue";
import SyncButton from "../components/SyncButton.vue";
import SyncNotice from "../components/SyncNotice.vue";
import { toggleValue, useFilters } from "../app/filters";
import { useSearchRule } from "../app/navigation";
import { allNotes } from "../app/notefox";
import { closeMessage, noticeMessage } from "../app/server-messages";
import { columns } from "../app/layout";
import { openAddress } from "../native/browser";
import { text } from "../texts";

/** All the notes, or the ones of a folder, of a label or of the archive */
const props = defineProps<{ kind: "all" | "folder" | "tag" | "archive"; name?: string }>();

const list = useFilters(() => allNotes.value, () => ({
  archived: props.kind === "archive",
  ...(props.kind === "folder" ? { folder: props.name } : {}),
  ...(props.kind === "tag" ? { tags: [props.name!] } : {}),
}));
const { query, terms, searches, pages, filters, base, found, active, colours } = list;
const rule = useSearchRule();
const filterOpen = ref(false);
const title = computed(() => ({ all: uiText("nav.notes"), folder: props.name || text("filters.noFolder"), tag: props.name ?? "", archive: text("archive.title") })[props.kind]);
const quickColours = computed(() => colours.value.flatMap(({ name, count }) => {
  const color = toNoteColor(name);
  return color ? [{ color, count }] : [];
}).slice(0, 8));
const empty = computed(() => ({
  all: ["notes.empty", "notes.emptyText"], archive: ["archive.empty", "archive.emptyText"], folder: ["label.empty", "folders.emptyText"], tag: ["label.empty", "tags.noneText"],
} as const)[props.kind]);

function resetAll() {
  query.value = "";
  terms.value = [];
  list.reset();
}
</script>

<template>
  <ScreenHeader :title="title" :back="kind !== 'all'"><template #actions><SyncButton v-if="columns === 1 || kind === 'all'" /></template></ScreenHeader>
  <NfMessage v-if="kind === 'all' && noticeMessage" :key="noticeMessage.id" :message="noticeMessage" @open="openAddress" @close="closeMessage(noticeMessage.id)" />
  <div class="m-sticky"><NfSearchBar v-model="query" v-model:terms="terms" v-model:rule="rule" :pages="pages" :found="found.length" filterable :filters="active" :filter-open="filterOpen" @filter="filterOpen = true" /></div>
  <div v-if="active" class="m-chips">
    <NfTag v-if="filters.folder !== null" icon="folder" :removable="filters.folder || text('filters.noFolder')" @remove="filters.folder = null">{{ filters.folder || text("filters.noFolder") }}</NfTag>
    <template v-for="name in filters.colours" :key="name"><NfTag v-if="toNoteColor(name)" :color="toNoteColor(name)!" :removable="noteColorName(toNoteColor(name)!)" @remove="toggleValue(filters.colours, name)">{{ noteColorName(toNoteColor(name)!) }}</NfTag></template>
    <NfTag v-for="tag in filters.tags" :key="tag" icon="tag" :removable="tag" @remove="toggleValue(filters.tags, tag)">{{ tag }}</NfTag>
    <NfTag v-for="scope in filters.kinds" :key="scope" :removable="uiText(`scope.${scope as 'page'}`)" @remove="toggleValue(filters.kinds, scope)">{{ uiText(`scope.${scope as "page"}`) }}</NfTag>
    <NfTag v-if="filters.withScreenshots" icon="camera" :removable="text('filters.screenshots')" @remove="filters.withScreenshots = false">{{ text("filters.screenshots") }}</NfTag>
  </div>
  <div v-else-if="quickColours.length > 1 && !searches.length" class="m-chips">
    <NfTag v-for="{ color, count } in quickColours" :key="color" :color="color" @click="toggleValue(filters.colours, color)">{{ noteColorName(color) }} {{ count }}</NfTag>
  </div>
  <SyncNotice v-if="kind === 'all'" />
  <div v-if="base.length" class="m-count">
    <NfSearchSummary v-if="searches.length" :count="found.length" :terms="terms" :query="query" /><span v-else>{{ found.length === base.length ? text("notes.count", { count: base.length }) : text("notes.countOf", { shown: found.length, count: base.length }) }}</span><OrderMenu />
  </div>
  <NoteList :items="found" :total="base.length" :query="searches" :empty-title="text(empty[0])" :empty-text="text(empty[1])" @reset="resetAll" />
  <div v-if="found.length && found.length < base.length && active" class="nf-panel m-elsewhere">
    <p>{{ text("notes.elsewhere") }}</p><button type="button" class="nf-button nf-button--secondary nf-button--wide" @click="list.reset()"><NfIcon name="search" />{{ text("notes.searchAll", { count: base.length }) }}</button>
  </div>
  <FilterSheet v-if="filterOpen" :filters="list" :hide-folder="kind === 'folder'" :hide-tags="kind === 'tag'" @close="filterOpen = false" />
</template>
