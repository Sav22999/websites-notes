<script setup lang="ts">
import { computed, ref } from "vue";
import { NfTag, uiText } from "@notefox/ui";
import { cleanLabel, foldText } from "@notefox/core";
import { store } from "../app/notefox";
import { text } from "../texts";

/** Labels of a note: the ones it has, a field for a new one and the ones already used elsewhere */
const props = defineProps<{ modelValue: string[] }>();
const emit = defineEmits<{ "update:modelValue": [tags: string[]] }>();

const value = ref("");
const known = store.labels("tag").sort((a, b) => b.count - a.count).map(({ name }) => name);
const suggestions = computed(() => known.filter((name) => !props.modelValue.includes(name) && foldText(name).includes(foldText(value.value.trim()))).slice(0, 12));

function add(name: string) {
  const tags = name.split(",").map((part) => cleanLabel("tag", part)).filter((tag) => tag !== "" && !props.modelValue.includes(tag));
  if (tags.length) emit("update:modelValue", [...props.modelValue, ...tags]);
  value.value = "";
}
const remove = (name: string) => emit("update:modelValue", props.modelValue.filter((tag) => tag !== name));
/** What is still in the field when the panel closes is a label too */
defineExpose({ finish: () => { if (value.value.trim()) add(value.value); } });
</script>

<template>
  <div class="m-tag-field">
    <NfTag v-for="tag in modelValue" :key="tag" read :removable="tag" @remove="remove(tag)">{{ tag }}</NfTag>
    <input
      v-model="value" type="text" enterkeyhint="done" autocapitalize="off" :placeholder="text('note.tagsPlaceholder')" :aria-label="uiText('tag.label')"
      @keydown.enter.prevent="add(value)" @input="value.includes(',') && add(value)"
    >
  </div>
  <div v-if="suggestions.length" class="m-tags"><NfTag v-for="tag in suggestions" :key="tag" icon="plus" @click="add(tag)">{{ tag }}</NfTag></div>
</template>
