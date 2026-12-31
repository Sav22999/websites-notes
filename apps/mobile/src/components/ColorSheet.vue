<script setup lang="ts">
import { NfNoteColor, toNoteColor, type NoteColorName } from "@notefox/ui";
import AppSheet from "./AppSheet.vue";
import { text } from "../texts";

defineProps<{ modelValue: string | undefined }>();
const emit = defineEmits<{ close: []; "update:modelValue": [color: string] }>();
function choose(color: NoteColorName | null) {
  emit("update:modelValue", color ?? "none");
  emit("close");
}
</script>

<template>
  <AppSheet :title="text('note.color')" @close="$emit('close')"><NfNoteColor :model-value="toNoteColor(modelValue)" @update:model-value="choose" /></AppSheet>
</template>
