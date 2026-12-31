<script setup lang="ts">
import { getNoteColour } from "@notefox/core";
import { NfTag, NfToggle, noteColorName, toNoteColor, uiText, type NoteColorName } from "@notefox/ui";
import { computed, ref } from "vue";
import { useMain } from "../main-state";
import { t } from "../texts";

const { filters, folders, tags, active, section } = useMain();
const allColors = ref(false);
const allTags = ref(false);
const SHOWN = { colors: 5, tags: 8 };

function toggle<T>(list: T[], value: T) {
  const at = list.indexOf(value);
  if (at === -1) list.push(value);
  else list.splice(at, 1);
}
/** Only the colours in use, the most used first */
const colors = computed(() => {
  const counts = new Map<string, number>();
  for (const { note } of active.value) counts.set(getNoteColour(note), (counts.get(getNoteColour(note)) ?? 0) + 1);
  return Array.from(counts).filter(([color]) => toNoteColor(color)).sort((a, b) => b[1] - a[1]).map(([color]) => color as NoteColorName);
});
const shownColors = computed(() => colors.value.filter((color, index) => allColors.value || index < SHOWN.colors || filters.colours.includes(color)));
const sortedTags = computed(() => [...tags.value].sort((a, b) => b.count - a.count).map(({ name }) => name));
const shownTags = computed(() => sortedTags.value.filter((tag, index) => allTags.value || index < SHOWN.tags || filters.tags.includes(tag)));
const kinds = ["global", "domain", "page"] as const;
</script>

<template>
  <div class="app-filters">
    <strong>{{ t("filter.kind") }}</strong>
    <div role="group" :aria-label="t('filter.kind')"><NfTag v-for="kind in kinds" :key="kind" :pressed="filters.kinds.includes(kind)" @click="toggle(filters.kinds, kind)">{{ uiText(`scope.${kind}`) }}</NfTag></div>
    <template v-if="colors.length">
      <strong>{{ t("filter.color") }}</strong>
      <div role="group" :aria-label="t('filter.color')">
        <NfTag v-for="color in shownColors" :key="color" :color="color" :pressed="filters.colours.includes(color)" @click="toggle(filters.colours, color)">{{ noteColorName(color) }}</NfTag>
        <NfTag v-if="shownColors.length < colors.length" @click="allColors = true">{{ t("filter.moreColors") }}</NfTag>
      </div>
    </template>
    <template v-if="folders.length && section !== 'folders'">
      <strong>{{ t("filter.folder") }}</strong>
      <div role="group" :aria-label="t('filter.folder')">
        <NfTag v-for="{ name } in folders" :key="name" :pressed="filters.folder === name" @click="filters.folder = filters.folder === name ? null : name">{{ name }}</NfTag>
        <NfTag :pressed="filters.folder === ''" @click="filters.folder = filters.folder === '' ? null : ''">{{ t("filter.noFolder") }}</NfTag>
      </div>
    </template>
    <template v-if="sortedTags.length">
      <strong>{{ t("filter.tags") }}</strong>
      <div role="group" :aria-label="t('filter.tags')">
        <NfTag v-for="tag in shownTags" :key="tag" :pressed="filters.tags.includes(tag)" @click="toggle(filters.tags, tag)">{{ tag }}</NfTag>
        <NfTag v-if="shownTags.length < sortedTags.length" @click="allTags = true">{{ t("filter.moreTags") }}</NfTag>
      </div>
    </template>
    <div class="app-filters__toggle">
      <span>{{ t("filter.screenshots") }}</span><NfToggle v-model="filters.withScreenshots" :label="t('filter.screenshots')" />
    </div>
  </div>
</template>
