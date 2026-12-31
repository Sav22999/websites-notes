<script setup lang="ts">
import { ref } from "vue";
import { useArrowKeys } from "../composables/arrow-keys";
import { useFloating } from "../composables/floating";

/** Small panel next to its button: text colour, other formats, menus */
const open = defineModel<boolean>("open", { default: false });
const anchor = ref<HTMLElement>();
const floating = ref<HTMLElement>();
const close = () => { open.value = false; };
const { position, place } = useFloating(open, anchor, floating, close);
useArrowKeys(open, floating);
defineExpose({ place });
</script>

<template>
  <span ref="anchor" class="nf-anchor"><slot name="button" :open="open" :toggle="() => { open = !open; }" /></span>
  <Teleport v-if="open" to=".nf">
    <div ref="floating" class="nf-floating" :style="position"><slot :close="close" /></div>
  </Teleport>
</template>
