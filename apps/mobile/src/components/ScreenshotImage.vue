<script setup lang="ts">
import { ref, watch } from "vue";
import { NfIcon } from "@notefox/ui";
import { imageProgress, online, screenshots } from "../app/notefox";
import { text } from "../texts";

/** Image of a note: from this device, or from the account when it is not here yet */
const props = defineProps<{ id: string; alt: string; large?: boolean }>();
const source = ref<string | null>(null);
const isLoading = ref(true);

watch([() => props.id, online, imageProgress], async ([id], [previous] = [undefined, undefined, undefined]) => {
  if (id === previous && source.value) return;
  if (id !== previous) source.value = null;
  isLoading.value = true;
  const data = await screenshots.load(id).catch(() => null);
  if (id !== props.id) return;
  source.value = data;
  isLoading.value = false;
}, { immediate: true });
</script>

<template>
  <img v-if="source" :src="source" :alt="alt">
  <span v-else class="m-image-missing" role="status">
    <NfIcon :name="isLoading ? 'camera' : 'offline'" :size="large ? 40 : 24" />
    <template v-if="large">{{ isLoading ? text("image.loading") : text("image.missing") }}<small v-if="!isLoading">{{ text("image.missingText") }}</small></template>
  </span>
</template>
