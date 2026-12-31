<script setup lang="ts">
import { onMounted, ref, watch } from "vue";
import { useApp } from "../app";
import { t } from "../texts";

/** Image of a screenshot: from this computer, or from the account the first time */
const props = defineProps<{ id: string; alt: string }>();
const { notes } = useApp();
const source = ref<string | null>(null);
const failed = ref(false);
async function load() {
  source.value = null;
  failed.value = false;
  const { id } = props;
  const image = await notes.loadScreenshot(id).catch(() => null);
  if (id !== props.id) return;
  source.value = image;
  failed.value = image === null;
}
onMounted(load);
watch(() => props.id, load);
</script>

<template>
  <img v-if="source" :src="source" :alt="alt">
  <span v-else class="app-shot__empty">{{ t(failed ? "shots.missing" : "shots.loading") }}</span>
</template>
