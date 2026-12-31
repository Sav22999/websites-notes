<script setup lang="ts">
import NfIcon from "./NfIcon.vue";
import { uiText } from "../texts";
import { noteColorStyle, type NoteColorName } from "../note-colors";

withDefaults(defineProps<{
  icon?: string;
  /** Colour of a note: shows the dot, the name goes in the slot */
  color?: NoteColorName;
  /** Only to read, in the cards */
  read?: boolean;
  /** "+ Etichetta" at the end of the row */
  add?: boolean;
  /** In the filters: chosen or not */
  pressed?: boolean | undefined;
  /** Name of the label, when it can be taken away */
  removable?: string;
}>(), { pressed: undefined });
defineEmits<{ remove: [] }>();
</script>

<template>
  <span v-if="read || removable" class="nf-tag" :class="read && 'nf-tag--read'">
    <i v-if="color" class="nf-swatch" :style="noteColorStyle(color)" /><NfIcon v-else-if="icon" :name="icon" :size="15" />
    <slot />
    <button v-if="removable" type="button" class="nf-tag__remove" :aria-label="uiText('action.remove', { name: removable })" @click="$emit('remove')">
      <NfIcon name="close" :size="12" />
    </button>
  </span>
  <button v-else type="button" class="nf-tag" :class="add && 'nf-tag--add'" :aria-pressed="pressed === undefined ? undefined : pressed">
    <NfIcon v-if="pressed" name="check" :size="15" />
    <NfIcon v-else-if="add" name="plus" :size="14" />
    <i v-if="color" class="nf-swatch" :style="noteColorStyle(color)" />
    <NfIcon v-else-if="icon && !pressed" :name="icon" :size="15" />
    <slot>{{ add ? uiText("tag.label") : "" }}</slot>
  </button>
</template>
