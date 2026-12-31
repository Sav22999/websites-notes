<script setup lang="ts">
import { getNoteText, type Note } from "@notefox/core";
import { computed } from "vue";
import { diffTexts } from "../diff";
import { t } from "../texts";

/** One side: the text of `note` with what the other does not have. Without `side` both, line by line */
const props = defineProps<{ note: Note; other: Note; side?: boolean }>();
const text = (note: Note) => [note.title ?? "", getNoteText(note)].filter(Boolean).join("\n");
const parts = computed(() => {
  const all = diffTexts(text(props.note), text(props.other), props.side ? "words" : "lines");
  return props.side ? all.filter(({ kind }) => kind !== "only-second") : all;
});
</script>

<template>
  <div class="app-compare" :class="!side && 'app-compare--lines'">
    <template v-if="parts.length"><component :is="part.kind === 'same' ? 'span' : side ? 'mark' : part.kind === 'only-first' ? 'ins' : 'del'" v-for="(part, index) in parts" :key="index">{{ part.text }}</component></template>
    <em v-else>{{ t("versions.empty") }}</em>
  </div>
</template>
