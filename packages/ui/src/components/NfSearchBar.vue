<script setup lang="ts">
import { nextTick, ref, useId } from "vue";
import { addSearchTerm } from "@notefox/core";
import NfIcon from "./NfIcon.vue";
import NfIconButton from "./NfIconButton.vue";
import NfTag from "./NfTag.vue";
import { uiText } from "../texts";

const props = withDefaults(defineProps<{
  modelValue: string;
  /** Search with more than one term (v-model:terms): Enter turns the text into a term. Without it the field has only its text */
  terms?: string[];
  /** With terms: how many notes are found, read aloud when a term is added or taken away */
  found?: number;
  placeholder?: string;
  label?: string;
  /** Shows the filter button; `filters` is how many are active */
  filterable?: boolean;
  filters?: number;
  filterOpen?: boolean;
  /** Keyboard shortcut written in the empty field, for example "⌘F" */
  shortcut?: string;
}>(), { filters: 0, filterOpen: undefined });
const emit = defineEmits<{ "update:modelValue": [value: string]; "update:terms": [terms: string[]]; filter: [] }>();

const input = ref<HTMLInputElement>();
const focus = () => { input.value?.focus(); input.value?.select(); };
function clear() {
  emit("update:modelValue", "");
  if (props.terms?.length) emit("update:terms", []);
  input.value?.focus();
}

const hint = useId();
/** For who listens to the screen instead of looking at it */
const message = ref("");
async function change(terms: string[], what: "search.added" | "search.removed", name: string) {
  emit("update:terms", terms);
  await nextTick();
  // With many terms the field scrolls: the place to write stays in sight
  if (what === "search.added") input.value?.parentElement?.scrollTo?.(0, 9999);
  message.value = uiText(what, { name }) + (props.found === undefined ? "" : ` ${uiText("search.found", { count: props.found })}`);
}
function addTerm(event: KeyboardEvent) {
  // This Enter confirms a word written with an input method. In Safari the composition is already over: it only has the code 229
  if (!props.terms || event.isComposing || event.keyCode === 229) return;
  event.preventDefault();
  const terms = addSearchTerm(props.terms, props.modelValue);
  if (terms.length > props.terms.length) void change(terms, "search.added", terms.at(-1)!);
  emit("update:modelValue", "");
}
function removeTerm(name: string) {
  // With the keyboard the focus would get lost with the button. A finger does not move it: see mousedown below
  const isFocused = document.activeElement?.closest(".nf-search__terms .nf-tag");
  void change(props.terms!.filter((term) => term !== name), "search.removed", name);
  if (isFocused) input.value?.focus();
}
function removeLastTerm(event: KeyboardEvent) {
  // Holding the key empties the text and stops there
  if (props.terms?.length && !input.value!.value && !event.repeat) removeTerm(props.terms.at(-1)!);
}
defineExpose({ focus });
</script>

<template>
  <div class="nf-search" :class="{ 'nf-search--some': terms?.length, 'nf-search--writing': modelValue }" role="search">
    <label>
      <NfIcon name="search" :size="20" />
      <span class="nf-search__terms" @mousedown="($event.target as Element).closest('.nf-tag') && $event.preventDefault()">
        <NfTag v-for="term in terms" :key="term" :removable="term" @remove="removeTerm(term)"><span class="nf-search__term">{{ term }}</span></NfTag>
        <input
          ref="input" type="search" :value="modelValue" :placeholder="terms?.length ? undefined : placeholder ?? uiText('search.placeholder')"
          :aria-label="label ?? uiText('search.label')" :aria-describedby="terms && hint" autocomplete="off" spellcheck="false"
          :enterkeyhint="terms && 'enter'" :autocapitalize="terms && 'off'" :autocorrect="terms && 'off'"
          @input="$emit('update:modelValue', ($event.target as HTMLInputElement).value)"
          @keydown.esc.stop="$emit('update:modelValue', '')" @keydown.enter="addTerm" @keydown.delete="removeLastTerm"
        >
      </span>
      <button v-if="modelValue || terms?.length" type="button" class="nf-search__clear" :aria-label="uiText('search.clear')" :title="uiText('search.clear')" @click.prevent="clear">
        <NfIcon name="close" :size="16" />
      </button>
      <kbd v-else-if="shortcut" aria-hidden="true">{{ shortcut }}</kbd>
    </label>
    <NfIconButton
      v-if="filterable" icon="filter" filled :count="filters" :aria-expanded="filterOpen ?? undefined"
      :label="filters ? uiText('search.filterActive', { count: filters }) : uiText('search.filter')" @click="$emit('filter')"
    />
    <template v-if="terms">
      <p :id="hint" class="nf-search__hint" :hidden="!modelValue.trim()">{{ uiText("search.hint") }}</p>
      <span class="nf-search__message" role="status">{{ message }}</span>
    </template>
  </div>
</template>
