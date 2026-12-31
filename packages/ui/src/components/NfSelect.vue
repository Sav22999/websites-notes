<script setup lang="ts">
import { computed, nextTick, ref, useId, watch } from "vue";
import NfIcon from "./NfIcon.vue";
import { useFloating } from "../composables/floating";

export interface SelectOption {
  value: string;
  label: string;
  disabled?: boolean;
}

/** Choice in a list, drawn by Notefox instead of by the system. The focus stays on the button, also while the list is open */
defineOptions({ inheritAttrs: false });
const props = defineProps<{
  options: SelectOption[];
  modelValue?: string;
  /** Name for the screen readers, when there is no text next to it which says it (aria-labelledby) */
  label?: string;
}>();
const emit = defineEmits<{ "update:modelValue": [value: string] }>();

const TYPING_PAUSE = 700;
const id = useId();
const button = ref<HTMLButtonElement>();
const panel = ref<HTMLElement>();
const open = ref(false);
const active = ref(-1);
/** A list in the page would be out of reach for who uses a screen reader in a dialog */
const place = ref<HTMLElement | string>(".nf");
const selected = computed(() => props.options.findIndex(({ value }) => value === props.modelValue));
const { position } = useFloating(open, button, panel, close, { gap: 6, maxHeight: 340, matchWidth: true });
let typed = "";
let typedAt = 0;

defineExpose({ focus: () => button.value?.focus() });

const isEnabled = (index: number) => props.options[index] !== undefined && !props.options[index].disabled;

/** The next choice in that direction which can be chosen, or the same one when there are no more */
function step(from: number, by: 1 | -1): number {
  let index = from + by;
  while (props.options[index]?.disabled) index += by;
  return isEnabled(index) ? index : from;
}

/** Only the list scrolls, never the page behind it */
function reveal() {
  const item = panel.value?.children[active.value] as HTMLElement | undefined;
  if (!panel.value || !item) return;
  const { scrollTop, clientHeight } = panel.value;
  panel.value.scrollTop = Math.max(Math.min(scrollTop, item.offsetTop - 6), item.offsetTop + item.offsetHeight + 6 - clientHeight);
}

function show(index: number) {
  if (!isEnabled(index)) return;
  active.value = index;
  void nextTick(reveal);
}

function start() {
  if (open.value || button.value?.disabled) return;
  // Safari does not give the focus to a button which is clicked
  button.value?.focus();
  place.value = button.value?.closest<HTMLElement>("[role='dialog']") ?? ".nf";
  open.value = true;
  active.value = selected.value;
  // The choice is brought into view when the list has its height, not each time it moves: the person may have scrolled it
  const stop = watch(position, () => {
    stop();
    reveal();
  }, { flush: "post" });
}

function close() {
  open.value = false;
  active.value = -1;
}

function choose(index: number) {
  if (!isEnabled(index)) return;
  close();
  if (index !== selected.value) emit("update:modelValue", props.options[index].value);
}

function move(key: string): number | undefined {
  const { length } = props.options;
  const page = Math.max(1, Math.floor((panel.value?.clientHeight ?? 0) / 36) - 1);
  switch (key) {
    case "ArrowDown": return step(active.value, 1);
    case "ArrowUp": return step(active.value < 0 ? length : active.value, -1);
    case "Home": return step(-1, 1);
    case "End": return step(length, -1);
    case "PageDown": return step(Math.min(active.value + page, length) - 1, 1);
    case "PageUp": return step(Math.max(active.value - page, -1) + 1, -1);
  }
}

/** The choice which starts with the letters written so far. The same letter again goes to the next one */
function search(key: string) {
  const now = Date.now();
  typed = (now - typedAt < TYPING_PAUSE ? typed : "") + key.toLocaleLowerCase();
  typedAt = now;
  const { length } = props.options;
  const from = Math.max(0, open.value ? active.value : selected.value);
  for (let turn = typed.length === 1 ? 1 : 0; turn <= length; turn++) {
    const index = (from + turn) % length;
    if (!isEnabled(index) || !props.options[index].label.trim().toLocaleLowerCase().startsWith(typed)) continue;
    if (open.value) show(index);
    else choose(index);
    return;
  }
}

function onKeyDown(event: KeyboardEvent) {
  const { key } = event;
  // A space in the middle of a word is a letter, otherwise it opens the list or chooses
  const isLetter = key.length === 1 && !event.ctrlKey && !event.metaKey && !event.altKey && (key !== " " || (typed !== "" && Date.now() - typedAt < TYPING_PAUSE));
  if (isLetter) {
    event.preventDefault();
    search(key);
  } else if (!open.value) {
    if (!["ArrowDown", "ArrowUp", "Enter", " "].includes(key)) return;
    event.preventDefault();
    start();
  } else if (key === "Tab") {
    choose(active.value);
  } else if (key === "Enter" || key === " ") {
    event.preventDefault();
    if (active.value < 0) close();
    else choose(active.value);
  } else {
    const index = move(key);
    if (index === undefined) return;
    event.preventDefault();
    show(index);
  }
}
</script>

<template>
  <!-- mousedown is stopped because Safari would take the focus away from the button, and the list would close before the click -->
  <button
    :id="`${id}-button`" ref="button" type="button" class="nf-select" role="combobox" aria-haspopup="listbox" :aria-expanded="open" :aria-controls="open ? id : undefined"
    :aria-activedescendant="active < 0 ? undefined : `${id}-${active}`" :aria-label="label" v-bind="$attrs"
    @mousedown.prevent @click="open ? close() : start()" @blur="close" @keydown="onKeyDown"
  >
    <span>{{ options[selected]?.label }}</span><NfIcon name="down" :size="16" />
  </button>
  <Teleport v-if="open" :to="place">
    <div :id="id" ref="panel" class="nf-floating nf-select-list" role="listbox" :aria-label="label" :aria-labelledby="($attrs['aria-labelledby'] as string | undefined)" :style="position" @mousedown.prevent>
      <div
        v-for="(option, index) in options" :id="`${id}-${index}`" :key="option.value" role="option" :aria-selected="index === selected" :aria-disabled="option.disabled || undefined"
        :class="{ 'nf-select--active': index === active }" @click="choose(index)" @pointermove="isEnabled(index) && (active = index)"
      >
        <span>{{ option.label }}</span><NfIcon name="check" :size="16" />
      </div>
    </div>
  </Teleport>
</template>
