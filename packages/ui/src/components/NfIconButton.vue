<script setup lang="ts">
import NfIcon from "./NfIcon.vue";

withDefaults(defineProps<{
  icon: string;
  /** Accessible name, the same as the item of the menu */
  label: string;
  filled?: boolean;
  /** Something is active: the button becomes `primary` */
  active?: boolean;
  /** Number next to the icon, for example how many filters are active */
  count?: number;
  size?: number;
}>(), { size: 20 });
</script>

<template>
  <button
    type="button" class="nf-icon-button" :aria-label="label" :title="label"
    :class="{ 'nf-icon-button--filled': filled, 'nf-icon-button--active': active || count, 'nf-icon-button--count': count }"
  >
    <NfIcon :name="icon" :size="size" /><span v-if="count" aria-hidden="true">{{ count }}</span>
  </button>
</template>
