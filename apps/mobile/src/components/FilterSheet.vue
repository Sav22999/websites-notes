<script setup lang="ts">
import { computed } from "vue";
import { NfButton, NfTag, noteColorName, noteColorStyle, toNoteColor, uiText } from "@notefox/ui";
import { toggleValue, type Filters } from "../app/filters";
import { store } from "../app/notefox";
import { text } from "../texts";
import AppSheet from "./AppSheet.vue";

const props = defineProps<{ filters: Filters; hideFolder?: boolean; hideTags?: boolean; hideKind?: boolean }>();
defineEmits<{ close: [] }>();

const state = props.filters.filters;
const colours = computed(() => props.filters.colours.value.flatMap(({ name, count }) => {
  const color = toNoteColor(name);
  return color ? [{ color, count }] : [];
}));
const folders = store.labels("folder").map(({ name }) => name);
const tags = store.labels("tag").map(({ name }) => name);
const KINDS = [["global", "all-notes"], ["domain", "website"], ["page", "page"]] as const;
const count = computed(() => props.filters.found.value.length);
const setFolder = (name: string) => { state.folder = state.folder === name ? null : name; };
</script>

<template>
  <AppSheet :title="text('filters.title')" @close="$emit('close')" @submit="$emit('close')">
    <section v-if="colours.length" class="m-filter">
      <h3>{{ text("note.color") }}</h3>
      <div class="m-colour-filter">
        <button v-for="{ color, count: notes } in colours" :key="color" type="button" :aria-pressed="state.colours.includes(color)" @click="toggleValue(state.colours, color)">
          <i class="nf-swatch" :style="noteColorStyle(color)" /><span>{{ noteColorName(color) }}</span><small>{{ notes }}</small>
        </button>
      </div>
    </section>
    <section v-if="!hideFolder && folders.length" class="m-filter">
      <h3>{{ text("note.folder") }}</h3>
      <div class="m-tags">
        <NfTag v-for="name in folders" :key="name" :pressed="state.folder === name" @click="setFolder(name)">{{ name }}</NfTag>
        <NfTag :pressed="state.folder === ''" @click="setFolder('')">{{ text("filters.noFolder") }}</NfTag>
      </div>
    </section>
    <section v-if="!hideTags && tags.length" class="m-filter">
      <h3>{{ text("tags.title") }}</h3>
      <div class="m-tags">
        <NfTag v-for="name in tags" :key="name" :pressed="state.tags.includes(name)" @click="toggleValue(state.tags, name)">{{ name }}</NfTag>
      </div>
    </section>
    <section v-if="!hideKind" class="m-filter">
      <h3>{{ text("filters.kind") }}</h3>
      <div class="m-tags">
        <NfTag v-for="[kind, icon] in KINDS" :key="kind" :icon="icon" :pressed="state.kinds.includes(kind)" @click="toggleValue(state.kinds, kind)">{{ uiText(`scope.${kind}`) }}</NfTag>
      </div>
    </section>
    <section class="m-filter">
      <h3>{{ text("filters.other") }}</h3>
      <div class="m-tags"><NfTag icon="camera" :pressed="state.withScreenshots" @click="state.withScreenshots = !state.withScreenshots">{{ text("filters.screenshots") }}</NfTag></div>
    </section>
    <template #actions>
      <NfButton variant="secondary" :disabled="!filters.active.value" @click="filters.reset()">{{ text("filters.reset") }}</NfButton>
      <NfButton type="submit">{{ text("filters.show", { count }) }}</NfButton>
    </template>
  </AppSheet>
</template>
