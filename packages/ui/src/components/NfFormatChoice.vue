<script setup lang="ts">
import { FORMAT_BUTTONS, type FormatButton } from "../format-buttons";
import { uiText } from "../texts";

const props = defineProps<{
  /** The buttons this device never has in its bar */
  without?: readonly FormatButton[];
}>();
/** The buttons which are taken out of NfFormatBar */
const hidden = defineModel<FormatButton[]>({ required: true });

function show(button: FormatButton, isShown: boolean) {
  hidden.value = FORMAT_BUTTONS.filter((item) => (item === button ? !isShown : hidden.value.includes(item)));
}
</script>

<template>
  <div class="nf-checks" role="group" :aria-label="uiText('format.choice')">
    <label v-for="button in FORMAT_BUTTONS.filter((item) => !props.without?.includes(item))" :key="button" class="nf-check">
      <input type="checkbox" :value="button" :checked="!hidden.includes(button)" @change="show(button, ($event.target as HTMLInputElement).checked)">
      <span>{{ uiText(`format.${button}`) }}</span>
    </label>
  </div>
</template>
