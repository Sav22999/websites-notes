<script setup lang="ts">
import { computed } from "vue";
import type { SearchMode, SearchPlace, SearchTerm } from "@notefox/core";
import NfScopeSwitch from "./NfScopeSwitch.vue";
import { uiText } from "../texts";

/** What can be chosen for a term of the search: its rule and where to look. NfSearchBar puts it in a panel or, for the fingers, in a sheet */
const props = withDefaults(defineProps<{
  term: SearchTerm;
  /** false when no note has a saved page */
  pages?: boolean;
}>(), { pages: true });
const emit = defineEmits<{ change: [change: { mode: SearchMode } | { where: SearchPlace }] }>();

const MODES: SearchMode[] = ["any", "must", "not"];
const places = computed(() => (["all", "note", "page"] as const).map((value) => ({
  // Where it already looks can always be read, also when the last saved page is gone
  value, label: uiText(`rule.${value}`), disabled: value === "page" && !props.pages && props.term.where !== "page",
})));
</script>

<template>
  <div class="nf-rule">
    <div class="nf-rule__modes" role="group" :aria-label="uiText('rule.title', { name: term.text })">
      <button v-for="mode in MODES" :key="mode" type="button" :aria-pressed="mode === term.mode" @click="emit('change', { mode })">
        <strong>{{ uiText(`rule.${mode}`) }}</strong><span>{{ uiText(`rule.${mode}Text`) }}</span>
      </button>
    </div>
    <strong class="nf-rule__label">{{ uiText("rule.where") }}</strong>
    <NfScopeSwitch :model-value="term.where" :options="places" :label="uiText('rule.where')" @update:model-value="emit('change', { where: $event })" />
    <p v-if="!pages" class="nf-rule__note">{{ uiText("rule.noPages") }}</p>
  </div>
</template>
