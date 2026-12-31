<script setup lang="ts">
import { computed } from "vue";
import { icons } from "../icons";

const props = withDefaults(defineProps<{ name: string; size?: number; label?: string }>(), { size: 18 });
// The markup comes only from the files of this package, never from a note
const svg = computed(() =>
  (icons[props.name] ?? "").replace(/<svg([^>]*?)>/, (_, attributes: string) =>
    `<svg${attributes.replace(/ (width|height)="[^"]*"/g, "")} width="${props.size}" height="${props.size}">`),
);
</script>

<template>
  <span class="nf-icon" :role="label ? 'img' : undefined" :aria-label="label" :aria-hidden="label ? undefined : true" v-html="svg" />
</template>
