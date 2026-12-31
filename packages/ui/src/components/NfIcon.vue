<script setup lang="ts">
import { computed } from "vue";
import { icons } from "../icons";

const props = withDefaults(defineProps<{ name: string; size?: number; label?: string }>(), { size: 18 });

// The markup comes only from the files of this package, never from a note.
// The <svg> is the root element: the shared styles select it as a direct child.
const icon = computed(() => {
  const [, head = "", inner = ""] = /<svg([^>]*)>([\s\S]*)<\/svg>/.exec(icons[props.name] ?? "") ?? [];
  const attributes = Object.fromEntries(
    Array.from(head.matchAll(/([\w-]+)="([^"]*)"/g), ([, name, value]) => [name, value]).filter(([name]) => !["xmlns", "width", "height"].includes(name)),
  );
  return { attributes, inner };
});
</script>

<template>
  <svg
    v-bind="icon.attributes" :width="size" :height="size" :role="label ? 'img' : undefined"
    :aria-label="label" :aria-hidden="label ? undefined : true" v-html="icon.inner"
  />
</template>
