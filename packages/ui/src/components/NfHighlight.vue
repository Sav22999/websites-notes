<script setup lang="ts">
import { computed } from "vue";
import { findSearchWords, type SearchTerm } from "@notefox/core";

const props = defineProps<{ text: string; query?: string | readonly (string | SearchTerm)[] }>();

/** The words found by the search, marked in the text */
const parts = computed(() => {
  const result: { text: string; found: boolean }[] = [];
  let place = 0;
  for (const [start, end] of findSearchWords(props.text, props.query ?? "")) {
    if (start > place) result.push({ text: props.text.slice(place, start), found: false });
    result.push({ text: props.text.slice(start, end), found: true });
    place = end;
  }
  if (place < props.text.length) result.push({ text: props.text.slice(place), found: false });
  return result;
});
</script>

<template>
  <template v-for="(part, index) in parts" :key="index"><mark v-if="part.found" class="nf-found">{{ part.text }}</mark><template v-else>{{ part.text }}</template></template>
</template>
