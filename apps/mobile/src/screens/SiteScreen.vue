<script setup lang="ts">
import { computed, ref } from "vue";
import { NfButton, NfIcon, NfIconButton, NfSearchBar, NfSearchSummary, uiText } from "@notefox/ui";
import { filterNotes, getDisplayAddress, hasSavedPages, joinSearch, type NoteItem, type SearchTerm } from "@notefox/core";
import NoteCard from "../components/NoteCard.vue";
import NoteList from "../components/NoteList.vue";
import ScreenHeader from "../components/ScreenHeader.vue";
import { allNotes } from "../app/notefox";
import { keepWithPage, open, useSearchRule } from "../app/navigation";
import { openAddress } from "../native/browser";
import { text } from "../texts";

/** The notes of one website: first the ones of the whole domain, then page by page. "" are the global notes */
const props = defineProps<{ site: string }>();

const { query, terms, isSearching } = keepWithPage(() => ({ query: ref(""), terms: ref<SearchTerm[]>([]), isSearching: ref(false) }));
const searches = computed(() => joinSearch(terms.value, query.value));
const rule = useSearchRule();
const base = computed(() => filterNotes(allNotes.value, { site: props.site }));
const found = computed(() => filterNotes(allNotes.value, { site: props.site, query: query.value, terms: terms.value }));
const domain = computed(() => found.value.filter(({ kind }) => kind !== "page"));
const pages = computed(() => {
  const groups = new Map<string, NoteItem[]>();
  for (const item of found.value) if (item.kind === "page") groups.set(item.url, [...(groups.get(item.url) ?? []), item]);
  return Array.from(groups, ([url, items]) => ({ url, path: getDisplayAddress(url).slice(props.site.length) || "/", items }));
});
const address = computed(() => base.value[0]?.url.match(/^[^:]+:\/\/[^/]+/)?.[0] ?? `https://${props.site}`);

function toggleSearch() {
  isSearching.value = !isSearching.value;
  query.value = "";
  terms.value = [];
}
</script>

<template>
  <ScreenHeader back>
    <template #actions>
      <NfIconButton icon="search" filled :active="isSearching" :label="text('site.search')" @click="toggleSearch" />
      <NfIconButton icon="plus" filled :label="text('new.title')" @click="open({ name: 'new-note', from: site ? { address } : {} })" />
    </template>
  </ScreenHeader>
  <div class="m-title">
    <h1>{{ site || uiText("scope.global") }}</h1>
    <NfButton v-if="site" variant="secondary" icon="external-link" @click="openAddress(address)">{{ text("site.open") }}</NfButton>
  </div>
  <NfSearchBar v-if="isSearching" v-model="query" v-model:terms="terms" v-model:rule="rule" :pages="hasSavedPages(base)" :found="found.length" :placeholder="text('site.search')" :label="text('site.search')" />
  <div v-if="searches.length" class="m-count"><NfSearchSummary :count="found.length" :terms="terms" :query="query" /></div>
  <template v-if="site === ''">
    <p class="m-hint">{{ text("globals.text") }}</p>
    <NoteList :items="found" :total="base.length" :query="searches" :empty-title="text('globals.empty')" :empty-text="text('globals.text')" hide-address @reset="toggleSearch" />
  </template>
  <template v-else>
    <section v-if="domain.length" class="m-kind">
      <header><NfIcon name="website" :size="24" /><h2>{{ uiText("scope.domain") }}<small>{{ text("site.domain") }}</small></h2></header>
      <div class="nf-cards m-cards"><NoteCard v-for="item in domain" :key="item.key" :item="item" :query="searches" hide-address /></div>
    </section>
    <section v-if="pages.length" class="m-kind">
      <header><NfIcon name="page" :size="24" /><h2>{{ uiText("scope.page") }}<small>{{ text("site.page") }}</small></h2></header>
      <template v-for="page in pages" :key="page.url">
        <button type="button" class="m-path" @click="openAddress(page.url)"><span>{{ page.path === "/" ? text("site.home") : page.path }}</span><NfIcon name="external-link" :size="16" /></button>
        <div class="nf-cards m-cards"><NoteCard v-for="item in page.items" :key="item.key" :item="item" :query="searches" hide-address /></div>
      </template>
    </section>
    <NoteList v-if="!found.length" :items="[]" :total="base.length" :empty-title="text('label.empty')" :empty-text="text('notes.emptyText')" @reset="toggleSearch" />
  </template>
</template>
