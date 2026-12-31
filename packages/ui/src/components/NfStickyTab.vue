<script setup lang="ts">
import NfIcon from "./NfIcon.vue";
import { noteColorStyle } from "../note-colors";
import { uiText } from "../texts";

defineProps<{
  title: string;
  color?: string | null;
  /** On the desktop it shows the name of the note, on a website only the icon */
  titled?: boolean;
}>();
</script>

<template>
  <button type="button" class="nf-sticky-tab" :class="{ 'nf-sticky-tab--titled': titled }" :style="noteColorStyle(color)" :aria-label="uiText('sticky.restore', { title })">
    <NfIcon name="sticky-restore" /><span v-if="titled" class="nf-sticky-tab__title">{{ title }}</span>
  </button>
</template>
