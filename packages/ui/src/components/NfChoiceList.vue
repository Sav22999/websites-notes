<script setup lang="ts" generic="Value extends string">
import { useId } from "vue";

defineProps<{
  modelValue: Value;
  label: string;
  options: { value: Value; title: string; text?: string; disabled?: boolean }[];
}>();
defineEmits<{ "update:modelValue": [value: Value] }>();
defineSlots<{ option?(props: { value: Value }): unknown; default?(): unknown }>();

const name = useId();
</script>

<template>
  <div class="nf-choices" role="radiogroup" :aria-label="label">
    <label v-for="option in options" :key="option.value" class="nf-choice" :class="{ 'nf-choice--disabled': option.disabled }">
      <input
        type="radio" :name="name" :value="option.value" :checked="option.value === modelValue" :disabled="option.disabled"
        @change="$emit('update:modelValue', option.value)"
      >
      <span class="nf-choice__text">
        <strong>{{ option.title }}</strong><span v-if="option.text">{{ option.text }}</span>
        <slot name="option" :value="option.value" />
      </span>
    </label>
    <slot />
  </div>
</template>
