<script setup lang="ts">
import { TEXT_COLORS, type TextColor } from "@notefox/core";
import { uiText } from "../texts";

defineProps<{ modelValue: TextColor | null }>();
defineEmits<{ "update:modelValue": [value: TextColor | null] }>();
</script>

<template>
  <div class="nf-popover" role="group" :aria-label="uiText('format.color')">
    <strong>{{ uiText("format.color") }}</strong>
    <div class="nf-inks">
      <button type="button" :aria-pressed="modelValue === null" @click="$emit('update:modelValue', null)">
        <span style="color: var(--text)" aria-hidden="true">A</span>
        <b class="nf-on-light">{{ uiText("ink.dark") }}</b><b class="nf-on-dark">{{ uiText("ink.light") }}</b>
      </button>
      <button v-for="color in TEXT_COLORS" :key="color" type="button" :aria-pressed="modelValue === color" @click="$emit('update:modelValue', color)">
        <span :style="{ color: `var(--ink-${color})` }" aria-hidden="true">A</span>{{ uiText(`ink.${color}`) }}
      </button>
    </div>
  </div>
</template>
