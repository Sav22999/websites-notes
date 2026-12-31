<script setup lang="ts">
import { ref } from "vue";
import NfIcon from "./NfIcon.vue";
import NfIconButton from "./NfIconButton.vue";
import { uiText } from "../texts";

withDefaults(defineProps<{
  modelValue: string;
  placeholder?: string;
  label?: string;
  /** Shows the filter button; `filters` is how many are active */
  filterable?: boolean;
  filters?: number;
  filterOpen?: boolean;
  /** Keyboard shortcut written in the empty field, for example "⌘F" */
  shortcut?: string;
}>(), { filters: 0, filterOpen: undefined });
const emit = defineEmits<{ "update:modelValue": [value: string]; filter: [] }>();

const input = ref<HTMLInputElement>();
const focus = () => { input.value?.focus(); input.value?.select(); };
function clear() {
  emit("update:modelValue", "");
  input.value?.focus();
}
defineExpose({ focus });
</script>

<template>
  <div class="nf-search" role="search">
    <label>
      <NfIcon name="search" :size="20" />
      <input
        ref="input" type="search" :value="modelValue" :placeholder="placeholder ?? uiText('search.placeholder')"
        :aria-label="label ?? uiText('search.label')" autocomplete="off" spellcheck="false"
        @input="$emit('update:modelValue', ($event.target as HTMLInputElement).value)" @keydown.esc.stop="clear"
      >
      <button v-if="modelValue" type="button" class="nf-search__clear" :aria-label="uiText('search.clear')" :title="uiText('search.clear')" @click.prevent="clear">
        <NfIcon name="close" :size="16" />
      </button>
      <kbd v-else-if="shortcut" aria-hidden="true">{{ shortcut }}</kbd>
    </label>
    <NfIconButton
      v-if="filterable" icon="filter" filled :count="filters" :aria-expanded="filterOpen ?? undefined"
      :label="filters ? uiText('search.filterActive', { count: filters }) : uiText('search.filter')" @click="$emit('filter')"
    />
  </div>
</template>
