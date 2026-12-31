<script setup lang="ts">
import { computed, ref } from "vue";
import { uiText } from "../texts";

/** The size of the text of the notes, chosen by looking at it: every size is shown as it is, in the font of the notes */
const props = defineProps<{
  /** 1 is the standard size */
  sizes: { value: number; label: string }[];
  label: string;
}>();
const size = defineModel<number>({ required: true });

const root = ref<HTMLElement>();
const hovered = ref<number | null>(null);
const focused = ref<number | null>(null);
/** The sentence shows the size under the pointer or the keyboard, then again the chosen one */
const shown = computed(() => hovered.value ?? focused.value ?? size.value);
/** Only one stop with the Tab key, as in every group of radio buttons */
const stop = computed(() => (props.sizes.some((item) => item.value === size.value) ? size.value : props.sizes[0]?.value));

const STEPS: Record<string, number> = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 };
function move(event: KeyboardEvent, index: number) {
  const { length } = props.sizes;
  const next = event.key === "Home" ? 0 : event.key === "End" ? length - 1 : event.key in STEPS ? (index + STEPS[event.key] + length) % length : null;
  if (next === null || event.metaKey || event.ctrlKey || event.altKey) return;
  event.preventDefault();
  size.value = props.sizes[next].value;
  root.value?.querySelectorAll("button")[next].focus();
}
</script>

<template>
  <div class="nf-sizes">
    <div ref="root" class="nf-sizes__choices" role="radiogroup" :aria-label="label">
      <button
        v-for="(item, index) in sizes" :key="item.value" type="button" role="radio" :aria-checked="item.value === size" :tabindex="item.value === stop ? 0 : -1"
        :style="{ '--size': item.value }" @click="size = item.value" @keydown="move($event, index)"
        @pointerenter="hovered = item.value" @pointerleave="hovered = null" @focus="focused = item.value" @blur="focused = null"
      ><b aria-hidden="true">Aa</b>{{ item.label }}</button>
    </div>
    <p class="nf-sizes__sample" aria-hidden="true" :style="{ '--size': shown }"><span>{{ uiText("textSize.sample") }}</span></p>
  </div>
</template>
