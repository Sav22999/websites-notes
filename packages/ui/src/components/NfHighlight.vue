<script setup lang="ts">
import { computed } from "vue";

const props = defineProps<{ text: string; query?: string }>();

/** The words found by the search, marked in the text */
const parts = computed(() => {
  const query = props.query?.trim();
  if (!query) return [{ text: props.text, found: false }];
  const escaped = query.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  return props.text.split(new RegExp(`(${escaped})`, "gi")).filter(Boolean).map((text) => ({ text, found: text.toLowerCase() === query.toLowerCase() }));
});
</script>

<template>
  <template v-for="(part, index) in parts" :key="index"><mark v-if="part.found" class="nf-found">{{ part.text }}</mark><template v-else>{{ part.text }}</template></template>
</template>
