<script setup lang="ts">
import { NOTE_COLOR_NAMES, noteColorName, noteColorStyle, type NoteColorName } from "../note-colors";
import { uiText } from "../texts";

defineProps<{ modelValue: NoteColorName | null }>();
defineEmits<{ "update:modelValue": [value: NoteColorName | null] }>();
</script>

<template>
  <div class="nf-colors" role="group" :aria-label="uiText('color.label')">
    <button type="button" :aria-pressed="modelValue === null" @click="$emit('update:modelValue', null)">
      <i class="nf-swatch nf-swatch--none" />{{ uiText("color.none") }}
    </button>
    <button v-for="color in NOTE_COLOR_NAMES" :key="color" type="button" :aria-pressed="modelValue === color" @click="$emit('update:modelValue', color)">
      <i class="nf-swatch" :style="noteColorStyle(color)" />{{ noteColorName(color) }}
    </button>
  </div>
</template>
