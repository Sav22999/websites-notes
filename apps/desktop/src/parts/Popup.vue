<script setup lang="ts">
/** Panel with free content next to its button */
import { NfPopover } from "@notefox/ui";

defineProps<{ title?: string; wide?: boolean }>();
const open = defineModel<boolean>("open", { default: false });
</script>

<template>
  <NfPopover v-model:open="open">
    <template #button="slot"><slot name="button" v-bind="slot" /></template>
    <template #default="{ close }">
      <div class="nf-popover app-popup" :class="wide && 'app-popup--wide'">
        <strong v-if="title">{{ title }}</strong>
        <slot :close="close" />
      </div>
    </template>
  </NfPopover>
</template>
