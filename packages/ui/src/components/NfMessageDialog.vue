<script setup lang="ts">
import type { ReadableMessage } from "@notefox/core";
import NfButton from "./NfButton.vue";
import NfDialog from "./NfDialog.vue";
import { uiText } from "../texts";

/**
 * An important message of Notefox, shown only once: the app keeps its id as soon as the window is open.
 * Never while the person is writing, never above another window.
 */
const props = defineProps<{ message: ReadableMessage }>();
const emit = defineEmits<{ close: []; open: [url: string] }>();
function open() {
  emit("open", props.message.link!.url);
  emit("close");
}
</script>

<template>
  <NfDialog class="nf-message-dialog" :title="message.title" :width="440" icon="warning" @close="$emit('close')" @submit="message.link ? open() : $emit('close')">
    <p class="nf-message__text">{{ message.text }}</p>
    <template #actions>
      <NfButton v-if="message.link" variant="plain" @click="$emit('close')">{{ uiText("message.understood") }}</NfButton>
      <NfButton type="submit">{{ message.link ? message.link.label || uiText("message.read") : uiText("message.understood") }}</NfButton>
    </template>
  </NfDialog>
</template>
