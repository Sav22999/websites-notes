<script setup lang="ts">
import { NfButton, NfDialog, uiText } from "@notefox/ui";
import { useApp } from "../app";
import { t } from "../texts";

defineProps<{ count: number; title?: string }>();
const emit = defineEmits<{ close: []; confirm: [] }>();
const { state } = useApp();
</script>

<template>
  <NfDialog :width="440" :title="count === 1 ? t('delete.title', { title: title || uiText('note.untitled') }) : t('delete.many', { count })" @close="emit('close')" @submit="emit('confirm')">
    <p>{{ t(!state.account ? "delete.localText" : count === 1 ? "delete.text" : "delete.manyText") }}</p>
    <template #actions>
      <NfButton variant="secondary" autofocus @click="emit('close')">{{ uiText("action.cancel") }}</NfButton>
      <NfButton type="submit" variant="danger" icon="trash">{{ uiText("action.delete") }}</NfButton>
    </template>
  </NfDialog>
</template>
