<script setup lang="ts">
import { NfIconButton, NfNotice, uiText } from "@notefox/ui";
import { dismiss, messages } from "../notify";
</script>

<template>
  <div class="app-messages" aria-live="polite">
    <NfNotice v-for="message in messages" :key="message.id" :kind="message.kind" :title="message.title">
      {{ message.text }}
      <template #action><NfIconButton icon="close" :size="16" :label="uiText('action.close')" @click="dismiss(message.id)" /></template>
    </NfNotice>
  </div>
</template>
