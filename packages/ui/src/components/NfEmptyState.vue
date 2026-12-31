<script setup lang="ts">
import NfIcon from "./NfIcon.vue";

defineProps<{ icon: string; title: string }>();
</script>

<template>
  <div class="nf-empty">
    <NfIcon :name="icon" :size="56" />
    <h2>{{ title }}</h2>
    <p><slot /></p>
    <div v-if="$slots.actions"><slot name="actions" /></div>
  </div>
</template>
