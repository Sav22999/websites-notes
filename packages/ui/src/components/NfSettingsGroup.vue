<script setup lang="ts">
defineProps<{ title?: string }>();
</script>

<template>
  <section class="nf-group">
    <h2 v-if="title">{{ title }}</h2>
    <div class="nf-rows"><slot /></div>
    <slot name="after" />
  </section>
</template>
