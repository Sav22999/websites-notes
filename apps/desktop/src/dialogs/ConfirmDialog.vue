<script setup lang="ts">
import { NfButton, NfDialog, uiText } from "@notefox/ui";

defineProps<{ title: string; text?: string; action: string; danger?: boolean; busy?: boolean }>();
const emit = defineEmits<{ close: []; confirm: [] }>();
</script>

<template>
  <NfDialog :width="440" :title="title" :busy="busy" @close="emit('close')" @submit="emit('confirm')">
    <p v-if="text">{{ text }}</p>
    <slot />
    <template #actions>
      <NfButton variant="secondary" autofocus :disabled="busy" @click="emit('close')">{{ uiText("action.cancel") }}</NfButton>
      <NfButton type="submit" :variant="danger ? 'danger' : 'primary'" :disabled="busy">{{ action }}</NfButton>
    </template>
  </NfDialog>
</template>
