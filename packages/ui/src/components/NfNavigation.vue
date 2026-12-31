<script setup lang="ts">
import NfButton from "./NfButton.vue";
import NfIcon from "./NfIcon.vue";
import { uiText } from "../texts";

export type Section = "notes" | "sites" | "folders" | "settings";

withDefaults(defineProps<{
  current: Section | null;
  /** sidebar: computers and iPad. tabs: phones. rail: Android tablets and narrow windows. */
  shape?: "sidebar" | "tabs" | "rail";
  counts?: Partial<Record<Section, number>>;
  /** Keyboard shortcut of "Nuova nota" */
  shortcut?: string;
}>(), { shape: "sidebar", counts: () => ({}) });
defineEmits<{ select: [section: Section]; new: [] }>();

const SECTIONS: { id: Section; icon: string }[] = [
  { id: "notes", icon: "all-notes" }, { id: "sites", icon: "website" }, { id: "folders", icon: "folder" }, { id: "settings", icon: "settings" },
];
</script>

<template>
  <nav :class="{ sidebar: 'nf-sidebar', tabs: 'nf-tabs', rail: 'nf-rail' }[shape]" :aria-label="uiText('nav.label')">
    <slot name="top" />
    <NfButton v-if="shape === 'sidebar'" icon="plus" @click="$emit('new')">{{ uiText("nav.new") }}<kbd v-if="shortcut" aria-hidden="true">{{ shortcut }}</kbd></NfButton>
    <button v-else-if="shape === 'rail'" type="button" class="nf-button nf-rail__new" :aria-label="uiText('nav.new')" :title="uiText('nav.new')" @click="$emit('new')"><NfIcon name="plus" :size="22" /></button>
    <template v-for="section in SECTIONS" :key="section.id">
      <a href="#" :aria-current="section.id === current ? 'page' : undefined" @click.prevent="$emit('select', section.id)">
        <NfIcon :name="section.icon" :size="20" />{{ uiText(`nav.${section.id}`) }}<small v-if="shape === 'sidebar' && counts[section.id] !== undefined">{{ counts[section.id] }}</small>
      </a>
      <!-- Folders of the user, under their section -->
      <slot v-if="section.id === 'folders'" name="folders" />
    </template>
    <slot name="bottom" />
  </nav>
</template>
