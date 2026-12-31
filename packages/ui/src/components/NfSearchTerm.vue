<script setup lang="ts">
import { computed } from "vue";
import type { SearchTerm } from "@notefox/core";
import NfIcon from "./NfIcon.vue";
import { splitText, uiText } from "../texts";

/** A term of the search with its rule. The colour is never the only sign: "must" has a check mark, "not" is written */
const props = defineProps<{ term: SearchTerm; open?: boolean; removable?: boolean }>();
defineEmits<{ edit: []; remove: [] }>();

const key = computed(() => `${props.term.mode === "not" ? "term.not" : "term.is"}.${props.term.where}` as const);
const label = computed(() => splitText(key.value, "name"));
/** What is read aloud: the text, and the rule when it is only drawn */
const spoken = computed(() => uiText(key.value, { name: props.term.text }) + (props.term.mode === "not" ? "" : `, ${uiText(`rule.${props.term.mode}`)}`));
</script>

<template>
  <span class="nf-term" :class="`nf-term--${term.mode}`">
    <button type="button" class="nf-term__rule" aria-haspopup="dialog" :aria-expanded="open" :aria-label="spoken" @click.prevent="$emit('edit')">
      <NfIcon v-if="term.mode === 'must'" name="check" :size="15" />
      <span class="nf-term__text">{{ label[0] }}<strong>{{ term.text }}</strong>{{ label[1] }}</span>
    </button>
    <button v-if="removable" type="button" class="nf-term__remove" :aria-label="uiText('action.remove', { name: term.text })" :title="uiText('action.remove', { name: term.text })" @click.prevent="$emit('remove')">
      <NfIcon name="close" :size="12" />
    </button>
  </span>
</template>
