<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, useId, watch } from "vue";
import { addSearchTerm, isSameTerm, readSearchTerm, type SearchMode, type SearchPlace, type SearchTerm } from "@notefox/core";
import NfButton from "./NfButton.vue";
import NfDialog from "./NfDialog.vue";
import NfIcon from "./NfIcon.vue";
import NfIconButton from "./NfIconButton.vue";
import NfPopover from "./NfPopover.vue";
import NfSearchRule from "./NfSearchRule.vue";
import NfSearchTerm from "./NfSearchTerm.vue";
import { uiText } from "../texts";

const props = withDefaults(defineProps<{
  modelValue: string;
  /** Search with more than one term, each one with its rule (v-model:terms): Enter turns the text into a term. Without it the field has only its text */
  terms?: SearchTerm[];
  /** With terms: how many notes are found, read aloud when a term is added, changed or taken away */
  found?: number;
  /** With terms: false when no note has a saved page to look in, see hasSavedPages() in @notefox/core */
  pages?: boolean;
  placeholder?: string;
  label?: string;
  /** Shows the filter button; `filters` is how many are active */
  filterable?: boolean;
  filters?: number;
  filterOpen?: boolean;
  /** Keyboard shortcut written in the empty field, for example "⌘F" */
  shortcut?: string;
}>(), { filters: 0, filterOpen: undefined, pages: true });
const emit = defineEmits<{ "update:modelValue": [value: string]; "update:terms": [terms: SearchTerm[]]; filter: [] }>();
/** v-model:rule, the text of the term whose rule is open: an app can close it, for example with the back button of Android */
const rule = defineModel<string | null>("rule", { default: null });

const root = ref<HTMLElement>();
const input = ref<HTMLInputElement>();
const focus = () => { input.value?.focus(); input.value?.select(); };
/** With the fingers the terms are under the field, larger, and their rule comes from the bottom of the screen */
const isTouch = ref(false);
onMounted(() => { isTouch.value = root.value?.closest<HTMLElement>("[data-density]")?.dataset.density === "touch"; });

const opened = computed(() => props.terms?.find(({ text }) => text === rule.value));
watch(opened, (term) => { if (!term) { rule.value = null; leave(); } });
const setRule = (name: string, isOpen: boolean) => {
  if (isOpen) rule.value = name;
  // Closing the panel of a term while another one opens
  else if (rule.value === name) rule.value = null;
};

function clear() {
  emit("update:modelValue", "");
  if (props.terms?.length) emit("update:terms", []);
  input.value?.focus();
}

const hint = useId();
/** The hint is there from the moment the field is chosen: nobody would guess that Enter adds a term */
const isUsed = ref(false);
let isPressing = false;
const press = () => { isPressing = true; };
const release = () => { isPressing = false; leave(); };
/** The notes under the field move when the hint goes away: not while one of them is being clicked */
let timer: ReturnType<typeof setTimeout> | undefined;
function leave() {
  clearTimeout(timer);
  timer = setTimeout(() => { if (!isPressing && !opened.value && !root.value?.contains(document.activeElement)) isUsed.value = false; }, 150);
}
const PRESSES = [["pointerdown", press], ["pointerup", release], ["pointercancel", release]] as const;
onMounted(() => PRESSES.forEach(([name, run]) => window.addEventListener(name, run, true)));
onBeforeUnmount(() => { clearTimeout(timer); PRESSES.forEach(([name, run]) => window.removeEventListener(name, run, true)); });
/** For who listens to the screen instead of looking at it */
const message = ref("");
async function change(terms: SearchTerm[], text: string) {
  emit("update:terms", terms);
  await nextTick();
  message.value = text + (props.found === undefined ? "" : ` ${uiText("search.found", { count: props.found })}`);
}
async function addTerm(event: KeyboardEvent) {
  // This Enter confirms a word written with an input method. In Safari the composition is already over: it only has the code 229
  if (!props.terms || event.isComposing || event.keyCode === 229) return;
  event.preventDefault();
  const text = props.modelValue;
  const added = readSearchTerm(text);
  emit("update:modelValue", "");
  if (!added) return;
  const old = props.terms.find(({ text }) => isSameTerm(text, added.text));
  if (old?.mode === added.mode) return;
  await change(addSearchTerm(props.terms, text), uiText(`search.${old ? "changed" : "added"}.${added.mode}`, { name: old?.text ?? added.text }));
  // With many terms the field scrolls: the place to write stays in sight
  if (!old) input.value?.parentElement?.scrollTo?.(0, 9999);
}
function changeTerm({ text }: SearchTerm, value: { mode: SearchMode } | { where: SearchPlace }) {
  void change(props.terms!.map((term) => (term.text === text ? { ...term, ...value } : term)), uiText("mode" in value ? `search.changed.${value.mode}` : `search.placed.${value.where}`, { name: text }));
}
function removeTerm({ text }: SearchTerm) {
  // With the keyboard the focus would get lost with the button. A click does not move it (see mousedown below), and a finger must not open the keyboard
  const isFocused = !isTouch.value && document.activeElement?.closest(".nf-term, .nf-rule");
  void change(props.terms!.filter((term) => term.text !== text), uiText("search.removed", { name: text }));
  if (isFocused) input.value?.focus();
}
function removeLastTerm(event: KeyboardEvent) {
  // Holding the key empties the text and stops there
  if (props.terms?.length && !input.value!.value && !event.repeat) removeTerm(props.terms.at(-1)!);
}
defineExpose({ focus });
</script>

<template>
  <div
    ref="root" class="nf-search" :class="{ 'nf-search--some': terms?.length && !isTouch, 'nf-search--writing': modelValue }" role="search"
    @focusin="isUsed = true" @focusout="leave"
  >
    <label>
      <NfIcon name="search" :size="20" />
      <span class="nf-search__terms" @mousedown="($event.target as Element).closest('.nf-term') && $event.preventDefault()">
        <template v-if="!isTouch">
          <NfPopover v-for="term in terms" :key="term.text" :open="rule === term.text" @update:open="setRule(term.text, $event)">
            <template #button="{ open, toggle }"><NfSearchTerm :term="term" :open="open" removable @edit="toggle" @remove="removeTerm(term)" /></template>
            <div class="nf-popover nf-rule-panel" role="dialog" :aria-label="uiText('rule.title', { name: term.text })">
              <strong>{{ uiText("rule.title", { name: term.text }) }}</strong>
              <NfSearchRule :term="term" :pages="pages" @change="changeTerm(term, $event)" />
            </div>
          </NfPopover>
        </template>
        <input
          ref="input" type="search" :value="modelValue" :placeholder="terms?.length ? uiText('search.add') : placeholder ?? uiText(terms ? 'search.placeholderTerms' : 'search.placeholder')"
          :aria-label="label ?? uiText('search.label')" :aria-describedby="terms && hint" autocomplete="off" spellcheck="false"
          :enterkeyhint="terms && 'enter'" :autocapitalize="terms && 'off'" :autocorrect="terms && 'off'"
          @input="$emit('update:modelValue', ($event.target as HTMLInputElement).value)"
          @keydown.esc.stop="$emit('update:modelValue', '')" @keydown.enter="addTerm" @keydown.delete="removeLastTerm"
        >
      </span>
      <button v-if="modelValue || terms?.length" type="button" class="nf-search__clear" :aria-label="uiText('search.clear')" :title="uiText('search.clear')" @click.prevent="clear">
        <NfIcon name="close" :size="16" />
      </button>
      <kbd v-else-if="shortcut" aria-hidden="true">{{ shortcut }}</kbd>
    </label>
    <NfIconButton
      v-if="filterable" icon="filter" filled :count="filters" :aria-expanded="filterOpen ?? undefined"
      :label="filters ? uiText('search.filterActive', { count: filters }) : uiText('search.filter')" @click="$emit('filter')"
    />
    <template v-if="terms">
      <div v-if="isTouch && terms.length" class="nf-search__below" @mousedown.prevent>
        <NfSearchTerm v-for="term in terms" :key="term.text" :term="term" :open="rule === term.text" @edit="rule = term.text" />
      </div>
      <p :id="hint" class="nf-search__hint" :hidden="!isUsed && !modelValue.trim()">{{ uiText(terms.length && !modelValue.trim() ? "search.hintTerms" : "search.hint") }}</p>
      <span class="nf-search__message" role="status">{{ message }}</span>
      <NfDialog v-if="isTouch && opened" :title="uiText('rule.title', { name: opened.text })" :width="440" @close="rule = null" @submit="rule = null">
        <NfSearchRule :term="opened" :pages="pages" @change="changeTerm(opened, $event)" />
        <div class="nf-rule__end">
          <NfButton variant="secondary" @click="removeTerm(opened)">{{ uiText("rule.remove") }}</NfButton>
          <NfButton type="submit">{{ uiText("rule.done") }}</NfButton>
        </div>
      </NfDialog>
    </template>
  </div>
</template>
