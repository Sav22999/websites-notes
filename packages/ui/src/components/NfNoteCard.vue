<script setup lang="ts">
import { computed } from "vue";
import type { SearchTerm } from "@notefox/core";
import NfHighlight from "./NfHighlight.vue";
import NfIcon from "./NfIcon.vue";
import NfTag from "./NfTag.vue";
import { formatNoteDate } from "../dates";
import { noteColorStyle, toNoteColor } from "../note-colors";
import { uiText } from "../texts";

const props = defineProps<{
  title?: string;
  /** Plain text: see noteHtmlToText() in @notefox/core */
  text: string;
  scope: "global" | "domain" | "page";
  /** Address without the protocol. Not shown for the global notes. */
  address?: string;
  color?: string | null;
  labels?: string[];
  date?: string | number | Date;
  current?: boolean;
  /** Text searched by the user, or its terms: every word is marked */
  query?: string | readonly (string | SearchTerm)[];
  /** Phrase of the saved page with the word which was found only there: see findPagePhrase() in @notefox/core */
  page?: string | null;
  /** Hide the address where it is already written, for example in the page of a website */
  hideAddress?: boolean;
}>();

const SCOPE_ICONS = { global: "all-notes", domain: "website", page: "page" } as const;
const firstLine = computed(() => props.text.split("\n", 1)[0].slice(0, 80));
const heading = computed(() => props.title?.trim() || firstLine.value || uiText("note.untitled"));
const preview = computed(() => (props.title?.trim() ? props.text : props.text.slice(firstLine.value.length)).replace(/\s*\n\s*/g, " ").trim());
const where = computed(() => `${uiText(`scope.${props.scope}`)} · ${props.scope === "global" ? uiText("scope.everywhere") : props.address}`);
const moment = computed(() => {
  const date = props.date === undefined || props.date === "" ? null : new Date(props.date);
  return date && !Number.isNaN(date.getTime()) ? date.toISOString() : undefined;
});
</script>

<template>
  <button
    type="button" class="nf-note-card" :class="{ 'nf-note-card--no-color': !toNoteColor(color) }" :style="noteColorStyle(color)"
    :aria-current="current ? 'true' : undefined"
  >
    <span class="nf-note-card__title"><NfHighlight :text="heading" :query="query" /></span>
    <span v-if="preview" class="nf-note-card__text"><NfHighlight :text="preview" :query="query" /></span>
    <span v-if="page" class="nf-note-card__page">{{ uiText("card.page", { text: page }) }}</span>
    <span v-if="!hideAddress" class="nf-note-card__where"><NfIcon :name="SCOPE_ICONS[scope]" :size="15" /><span>{{ where }}</span></span>
    <span class="nf-note-card__foot">
      <span v-if="labels?.length" class="nf-note-card__labels"><NfTag v-for="label in labels" :key="label" read>{{ label }}</NfTag></span>
      <time v-if="moment" :datetime="moment">{{ formatNoteDate(date) }}</time>
    </span>
  </button>
</template>
