<script setup lang="ts">
import { ref } from "vue";
import { NfButton, NfChoiceList } from "@notefox/ui";
import AppSheet from "./AppSheet.vue";
import LabelDialog from "./LabelDialog.vue";
import { store } from "../app/notefox";
import { text } from "../texts";

defineProps<{ modelValue: string }>();
const emit = defineEmits<{ close: []; "update:modelValue": [folder: string] }>();

const isAdding = ref(false);
const options = [{ value: "", title: text("filters.noFolder") }, ...store.labels("folder").map(({ name }) => ({ value: name, title: name }))];
function choose(folder: string) {
  emit("update:modelValue", folder);
  emit("close");
}
</script>

<template>
  <AppSheet :title="text('note.folder')" @close="$emit('close')">
    <NfChoiceList :model-value="modelValue" :label="text('note.folder')" :options="options" @update:model-value="choose" />
    <template #actions><NfButton variant="secondary" icon="plus" @click="isAdding = true">{{ text("folders.new") }}</NfButton></template>
  </AppSheet>
  <LabelDialog v-if="isAdding" kind="folder" @close="isAdding = false" @saved="choose" />
</template>
