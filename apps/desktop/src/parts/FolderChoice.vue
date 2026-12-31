<script setup lang="ts">
import { NfButton, NfField, NfIcon } from "@notefox/ui";
import { onMounted, ref } from "vue";
import { useApp } from "../app";
import { t } from "../texts";

const props = defineProps<{ modelValue: string }>();
const emit = defineEmits<{ "update:modelValue": [folder: string] }>();
const { notes } = useApp();
const folders = ref<string[]>([]);
const adding = ref(false);
const name = ref("");
onMounted(async () => {
  folders.value = (await notes.getLabels()).folders;
  adding.value = folders.value.length === 0 && props.modelValue === "";
});
function add() {
  if (name.value.trim()) emit("update:modelValue", name.value.trim());
}
</script>

<template>
  <div class="app-choices" role="group" :aria-label="t('note.folder')">
    <button type="button" :aria-pressed="modelValue === ''" @click="emit('update:modelValue', '')"><NfIcon name="close" :size="16" />{{ t("note.noFolder") }}</button>
    <button v-for="folder in folders" :key="folder" type="button" :aria-pressed="folder === modelValue" @click="emit('update:modelValue', folder)">
      <NfIcon name="folder" :size="16" />{{ folder }}
    </button>
    <button v-if="!adding" type="button" @click="adding = true"><NfIcon name="plus" :size="16" />{{ t("note.newFolder") }}</button>
  </div>
  <form v-if="adding" class="app-inline" @submit.prevent="add">
    <NfField v-model="name" :label="t('folders.name')" autofocus maxlength="60" />
    <NfButton type="submit" :disabled="!name.trim()">{{ t("folders.create") }}</NfButton>
  </form>
</template>
