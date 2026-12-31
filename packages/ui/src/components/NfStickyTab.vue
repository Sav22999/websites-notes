<script setup lang="ts">
import NfIcon from "./NfIcon.vue";
import { noteColorStyle } from "../note-colors";
import { uiText } from "../texts";

defineProps<{
  title: string;
  color?: string | null;
}>();
</script>

<template>
  <button type="button" class="nf-sticky-tab" :style="noteColorStyle(color)" :aria-label="uiText('sticky.restore', { title })">
    <NfIcon name="sticky-restore" />
  </button>
</template>
