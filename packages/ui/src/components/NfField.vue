<script setup lang="ts">
import { ref, useId } from "vue";
import NfIcon from "./NfIcon.vue";

defineOptions({ inheritAttrs: false });
withDefaults(defineProps<{
  label: string;
  modelValue?: string;
  type?: string;
  help?: string;
  error?: string;
  /** With options it is a choice in a list */
  options?: { value: string; label: string }[];
}>(), { type: "text" });
defineEmits<{ "update:modelValue": [value: string] }>();

const note = useId();
const input = ref<HTMLInputElement | HTMLSelectElement>();
defineExpose({ focus: () => input.value?.focus() });
</script>

<template>
  <label class="nf-field" :class="{ 'nf-field--error': error }">
    {{ label }}
    <select
      v-if="options" ref="input" v-bind="$attrs" :value="modelValue" :aria-describedby="help || error ? note : undefined"
      @change="$emit('update:modelValue', ($event.target as HTMLSelectElement).value)"
    >
      <option v-for="option in options" :key="option.value" :value="option.value">{{ option.label }}</option>
    </select>
    <input
      v-else ref="input" v-bind="$attrs" :type="type" :value="modelValue" :aria-invalid="error ? true : undefined"
      :aria-describedby="help || error ? note : undefined" @input="$emit('update:modelValue', ($event.target as HTMLInputElement).value)"
    >
    <small v-if="error || help" :id="note" :role="error ? 'alert' : undefined">
      <NfIcon v-if="error" name="warning" :size="16" />{{ error || help }}
    </small>
  </label>
</template>
