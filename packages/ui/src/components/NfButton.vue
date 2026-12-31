<script setup lang="ts">
import NfIcon from "./NfIcon.vue";

withDefaults(defineProps<{
  variant?: "primary" | "secondary" | "plain" | "danger" | "danger-soft";
  icon?: string;
  wide?: boolean;
  type?: "button" | "submit";
}>(), { variant: "primary", type: "button" });
</script>

<template>
  <button :type="type" class="nf-button" :class="[variant !== 'primary' && `nf-button--${variant}`, wide && 'nf-button--wide']">
    <slot name="icon"><NfIcon v-if="icon" :name="icon" /></slot><slot />
  </button>
</template>
