<script setup lang="ts" generic="Value extends Theme">
import { useId } from "vue";
import { resolveTheme, type Theme } from "../themes";

/** A card for each theme, with a small screen in its colours. "auto" shows half of the light one and half of the dark one */
defineProps<{ modelValue: Value; label: string; options: { value: Value; title: string }[] }>();
defineEmits<{ "update:modelValue": [value: Value] }>();

const name = useId();
const halves = (theme: Theme) => (theme === "auto" ? [false, true] : [false]).map((isDark) => resolveTheme(theme, isDark));
</script>

<template>
  <div class="nf-themes" role="radiogroup" :aria-label="label">
    <label v-for="option in options" :key="option.value" class="nf-theme">
      <input type="radio" :name="name" :value="option.value" :checked="option.value === modelValue" @change="$emit('update:modelValue', option.value)">
      <span class="nf-theme__sample" aria-hidden="true">
        <i v-for="half in halves(option.value)" :key="half.theme" :data-theme="half.theme" :data-palette="half.palette ?? undefined"><b /><b /><b /></i>
      </span>
      <span>{{ option.title }}</span>
    </label>
  </div>
</template>
