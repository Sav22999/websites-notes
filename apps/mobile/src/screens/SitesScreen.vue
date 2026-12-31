<script setup lang="ts">
import { computed, ref } from "vue";
import { NfEmptyState, NfIcon, NfSearchBar, uiText } from "@notefox/ui";
import { foldText, getNoteColour, groupBySite } from "@notefox/core";
import OrderMenu from "../components/OrderMenu.vue";
import ScreenHeader from "../components/ScreenHeader.vue";
import SyncButton from "../components/SyncButton.vue";
import { notes } from "../app/notefox";
import { open } from "../app/navigation";
import { settings } from "../app/settings";
import { text } from "../texts";

const query = ref("");
const groups = computed(() => groupBySite(notes.value));
const globals = computed(() => groups.value.find(({ site }) => site === "")?.count ?? 0);
const all = computed(() => groups.value.filter(({ site }) => site !== ""));
const sites = computed(() => {
  const words = foldText(query.value.trim());
  // groupBySite() sorts by name and the notes of each site are sorted by date
  const found = all.value.filter(({ site }) => foldText(site).includes(words));
  if (settings.order === "title") return found;
  const date = (group: (typeof found)[number]) => group.items[0].note["last-update"] ?? "";
  return found.sort((a, b) => (settings.order === "newest" ? date(b).localeCompare(date(a)) : date(a).localeCompare(date(b))));
});

function describe(group: (typeof sites.value)[number]): string {
  const page = group.items.filter(({ kind }) => kind === "page").length;
  const domain = group.count - page;
  return page && domain ? text("sites.parts", { domain, page }) : domain ? text("sites.onlyDomain", { domain }) : text("sites.onlyPage", { page });
}
const coloursOf = (group: (typeof sites.value)[number]) => group.items.map(({ note }) => getNoteColour(note)).filter((colour) => colour !== "none").slice(0, 3);
</script>

<template>
  <ScreenHeader :title="uiText('nav.sites')"><template #actions><SyncButton /></template></ScreenHeader>
  <div class="m-sticky"><NfSearchBar v-model="query" :placeholder="text('sites.search')" :label="text('sites.search')" /></div>
  <button v-if="!query" type="button" class="m-globals" @click="open({ name: 'globals' })">
    <span class="m-globals__icon"><NfIcon name="all-notes" :size="24" /></span>
    <span><strong>{{ uiText("scope.global") }}</strong><small>{{ text("sites.global") }}</small></span><b>{{ globals }}</b>
  </button>
  <div v-if="all.length" class="m-count"><span>{{ text("sites.count", { count: all.length }) }}</span><OrderMenu /></div>
  <div v-if="sites.length" class="nf-rows">
    <button v-for="group in sites" :key="group.site" type="button" class="nf-row m-site" @click="open({ name: 'site', site: group.site })">
      <i class="m-site__letter" aria-hidden="true">{{ group.site[0].toUpperCase() }}</i>
      <span><strong>{{ group.site }}</strong><small>{{ describe(group) }}</small></span>
      <span class="m-site__colours" aria-hidden="true"><i v-for="(colour, index) in coloursOf(group)" :key="index" :style="{ background: colour }" /></span>
      <b>{{ group.count }}</b>
    </button>
  </div>
  <NfEmptyState v-else-if="all.length" icon="search" :title="text('notes.notFound')" class="m-empty">{{ text("notes.notFoundText") }}</NfEmptyState>
  <NfEmptyState v-else icon="website" :title="text('sites.none')" class="m-empty">{{ text("sites.noneText") }}</NfEmptyState>
</template>
