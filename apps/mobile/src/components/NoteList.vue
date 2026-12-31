<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from "vue";
import { NfButton, NfEmptyState } from "@notefox/ui";
import type { NoteItem, SearchTerm } from "@notefox/core";
import NoteCard from "./NoteCard.vue";
import { text } from "../texts";

/** The cards of a list. With thousands of notes only the ones near the screen are drawn */
const props = defineProps<{ items: NoteItem[]; total: number; query?: SearchTerm[]; emptyTitle: string; emptyText: string; hideAddress?: boolean }>();
defineEmits<{ reset: [] }>();

const STEP = 40;
const shown = ref(STEP);
const end = ref<HTMLElement>();
const visible = computed(() => props.items.slice(0, shown.value));
watch(() => props.query, () => { shown.value = STEP; });

let observer: IntersectionObserver | undefined;
onMounted(() => {
  observer = new IntersectionObserver(async ([entry]) => {
    if (!entry.isIntersecting || shown.value >= props.items.length) return;
    shown.value += STEP;
    // Look again: a tall screen can still have room
    await nextTick();
    if (end.value) {
      observer?.unobserve(end.value);
      observer?.observe(end.value);
    }
  }, { rootMargin: "800px" });
  if (end.value) observer.observe(end.value);
});
onBeforeUnmount(() => observer?.disconnect());
</script>

<template>
  <div class="nf-cards m-cards">
    <NoteCard v-for="item in visible" :key="item.key" :item="item" :query="query" :hide-address="hideAddress" />
  </div>
  <div ref="end" />
  <NfEmptyState v-if="total === 0" icon="all-notes" :title="emptyTitle" class="m-empty">{{ emptyText }}</NfEmptyState>
  <NfEmptyState v-else-if="items.length === 0" icon="search" :title="text('notes.notFound')" class="m-empty">
    {{ text("notes.notFoundText") }}
    <template #actions><NfButton variant="secondary" @click="$emit('reset')">{{ text("notes.searchAll", { count: total }) }}</NfButton></template>
  </NfEmptyState>
</template>
