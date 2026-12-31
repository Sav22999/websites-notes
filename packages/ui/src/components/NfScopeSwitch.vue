<script setup lang="ts" generic="Value extends string">
import { computed } from "vue";
import { uiText } from "../texts";

const props = defineProps<{
  modelValue: Value;
  /** Adds "Tutte" at the beginning, for the lists */
  all?: boolean;
  /** Other short choices with the same look, from two to four items */
  options?: { value: Value; label: string; disabled?: boolean }[];
  label?: string;
}>();
defineEmits<{ "update:modelValue": [value: Value] }>();

const items = computed<{ value: Value; label: string; disabled?: boolean }[]>(() => props.options ?? (["all", "global", "domain", "page"] as const)
  .filter((value) => props.all || value !== "all")
  .map((value) => ({ value: value as string as Value, label: uiText(`scope.${value}`) })));
</script>

<template>
  <div class="nf-scope" role="group" :aria-label="label ?? uiText('scope.label')">
    <button
      v-for="item in items" :key="item.value" type="button" :aria-pressed="item.value === modelValue" :disabled="item.disabled"
      @click="$emit('update:modelValue', item.value)"
    >{{ item.label }}</button>
  </div>
</template>
