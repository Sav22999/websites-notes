<script setup lang="ts">
import { computed, ref } from "vue";
import { NfEmptyState, NfIcon, NfIconButton, NfSearchBar, NfTag, uiText } from "@notefox/ui";
import { foldText, getNoteFolder, getNoteTags } from "@notefox/core";
import LabelDialog from "../components/LabelDialog.vue";
import ScreenHeader from "../components/ScreenHeader.vue";
import SyncButton from "../components/SyncButton.vue";
import { allNotes, archive, notes, store } from "../app/notefox";
import { open } from "../app/navigation";
import { text } from "../texts";

const query = ref("");
const isAdding = ref(false);
const matches = ({ name }: { name: string }) => foldText(name).includes(foldText(query.value.trim()));
// allNotes: the names change together with the notes. The counts are the ones of the lists, without the archive
const count = (kind: "folder" | "tag") => {
  void allNotes.value;
  return store.labels(kind).map(({ name }) => ({
    name,
    count: notes.value.filter(({ note }) => (kind === "folder" ? getNoteFolder(note) === name : getNoteTags(note).includes(name))).length,
  }));
};
const folders = computed(() => count("folder"));
const tags = computed(() => count("tag").sort((a, b) => b.count - a.count || a.name.localeCompare(b.name)));
const withoutFolder = computed(() => notes.value.filter(({ note }) => getNoteFolder(note) === "").length);
</script>

<template>
  <ScreenHeader :title="uiText('nav.folders')">
    <template #actions><NfIconButton icon="plus" filled :label="text('folders.new')" @click="isAdding = true" /><SyncButton /></template>
  </ScreenHeader>
  <div class="m-sticky"><NfSearchBar v-model="query" :placeholder="text('folders.search')" :label="text('folders.search')" /></div>
  <NfEmptyState v-if="!folders.length && !query" icon="folder" :title="text('folders.none')" class="m-empty m-empty--small">{{ text("folders.emptyText") }}</NfEmptyState>
  <div v-else class="nf-rows">
    <button v-for="folder in folders.filter(matches)" :key="folder.name" type="button" class="nf-row" @click="open({ name: 'folder', folder: folder.name })">
      <NfIcon name="folder" :size="22" /><span>{{ folder.name }}</span><em>{{ folder.count }}</em><NfIcon name="right" :size="16" />
    </button>
    <button v-if="!query" type="button" class="nf-row" @click="open({ name: 'folder', folder: '' })">
      <NfIcon name="page" :size="22" /><span>{{ text("filters.noFolder") }}</span><em>{{ withoutFolder }}</em><NfIcon name="right" :size="16" />
    </button>
  </div>
  <div class="m-count m-count--title"><h2>{{ text("tags.title") }}</h2><button v-if="tags.length || folders.length" type="button" class="nf-link" @click="open({ name: 'labels' })">{{ text("tags.manage") }}</button></div>
  <div v-if="tags.length" class="m-tags">
    <NfTag v-for="tag in tags.filter(matches)" :key="tag.name" icon="tag" @click="open({ name: 'tag', tag: tag.name })">{{ tag.name }} {{ tag.count }}</NfTag>
  </div>
  <p v-else class="m-hint">{{ text("tags.noneText") }}</p>
  <div class="nf-rows">
    <button type="button" class="nf-row" @click="open({ name: 'archive' })">
      <NfIcon name="archive" :size="22" /><span>{{ text("archive.title") }}</span><em>{{ archive.length }}</em><NfIcon name="right" :size="16" />
    </button>
  </div>
  <LabelDialog v-if="isAdding" kind="folder" @close="isAdding = false" />
</template>
