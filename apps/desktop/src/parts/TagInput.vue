<script setup lang="ts">
import { cleanLabel } from "@notefox/core";
import { computed, onMounted, ref } from "vue";
import { useApp } from "../app";
import { t } from "../texts";

/** Field to add a label, with the ones already used */
const props = defineProps<{ tags: string[]; autofocus?: boolean }>();
const emit = defineEmits<{ add: [tag: string]; "remove-last": [] }>();
const { notes } = useApp();
const text = ref("");
const known = ref<string[]>([]);
const input = ref<HTMLInputElement>();
onMounted(async () => {
  if (props.autofocus) input.value?.focus();
  known.value = (await notes.getLabels()).tags;
});
const suggestions = computed(() => {
  const written = cleanLabel("tag", text.value);
  return known.value.filter((tag) => !props.tags.includes(tag) && tag.includes(written) && tag !== written).slice(0, 6);
});
function add(value: string) {
  const tag = cleanLabel("tag", value.replace(/,/g, " "));
  text.value = "";
  if (tag && !props.tags.includes(tag)) emit("add", tag);
}
function onKey(event: KeyboardEvent) {
  if (event.key === "Enter" || event.key === ",") {
    event.preventDefault();
    add(text.value);
  } else if (event.key === "Backspace" && text.value === "") emit("remove-last");
}
</script>

<template>
  <div class="app-tag-input">
    <input ref="input" v-model="text" type="text" :placeholder="t('note.addTag')" :aria-label="t('note.addTag')" maxlength="40" autocomplete="off" @keydown="onKey">
    <div v-if="suggestions.length && (text || autofocus)" class="app-tag-input__known">
      <button v-for="tag in suggestions" :key="tag" type="button" class="nf-tag" @mousedown.prevent @click="add(tag)">{{ tag }}</button>
    </div>
  </div>
</template>
