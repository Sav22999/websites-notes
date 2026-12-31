<script setup lang="ts">
import type { ReadableMessage } from "@notefox/core";
import NfButton from "./NfButton.vue";
import NfIconButton from "./NfIconButton.vue";
import NfNotice from "./NfNotice.vue";
import { uiText } from "../texts";

/** A message of Notefox at the top of the notes: news or a warning. Closing it is for ever, see ServerMessages in @notefox/core */
defineProps<{ message: ReadableMessage }>();
defineEmits<{ close: []; open: [url: string] }>();
</script>

<template>
  <NfNotice class="nf-message" :kind="message.kind === 'news' ? 'info' : 'warning'" :title="message.title">
    <span class="nf-message__text">{{ message.text }}</span>
    <NfButton v-if="message.link" @click="$emit('open', message.link.url)">{{ message.link.label || uiText("message.read") }}</NfButton>
    <template #action><NfIconButton icon="close" :label="uiText('message.close')" @click="$emit('close')" /></template>
  </NfNotice>
</template>
