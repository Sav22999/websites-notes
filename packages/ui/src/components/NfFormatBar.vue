<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref } from "vue";
import type { TextColor } from "@notefox/core";
import NfIcon from "./NfIcon.vue";
import NfMenu, { type MenuItem } from "./NfMenu.vue";
import NfPopover from "./NfPopover.vue";
import NfTextColor from "./NfTextColor.vue";
import type { FormatButton } from "../format-buttons";
import { SIMPLE_FORMATS, type NoteEditor, type SimpleFormat } from "../editor/NoteEditor";
import { uiText } from "../texts";

const props = defineProps<{
  editor?: NoteEditor | null;
  /** The device can take or attach a screenshot. Never on the website. */
  screenshot?: boolean;
  /** The device can choose a picture to put in the text */
  image?: boolean;
  /** Undo and Redo are somewhere else, for example at the top of a phone */
  hideHistory?: boolean;
  /** The buttons taken out in the settings */
  hidden?: readonly FormatButton[];
}>();
const emit = defineEmits<{ link: []; screenshot: []; image: []; spellcheck: [active: boolean] }>();

const GAP = 8;
const PADDING = 12;
const FORMAT_ICONS: Record<SimpleFormat, string> = { bold: "bold", italic: "italic", underline: "underline", strike: "strikethrough", highlight: "highlighter" };
type Optional = "link" | "screenshot" | "image" | "numbers" | "bullets";
/** What moves into "Altri formati" when there is no room, in this order */
const LEAVE_ORDER: Optional[] = ["link", "screenshot", "image", "numbers", "bullets"];

const place = ref<HTMLElement>();
const width = ref(Number.POSITIVE_INFINITY);
const itemSize = ref(32);
const colorOpen = ref(false);
const moreOpen = ref(false);
const state = computed(() => props.editor?.state);
const has = (button: FormatButton) => !props.hidden?.includes(button);
const hasHistory = computed(() => !props.hideHistory && has("history"));
/** Always in "Altri formati" */
const inMore = computed(() => (["heading", "code", "spellcheck", "clear"] as const).filter(has));

const shown = computed(() => {
  const optional = LEAVE_ORDER.filter((item) => has(item) && (item !== "screenshot" || props.screenshot) && (item !== "image" || props.image));
  for (let left = 0; left <= optional.length; left++) {
    const visible = new Set(optional.slice(left));
    const lists = Number(has("highlight")) + Number(visible.has("bullets")) + Number(visible.has("numbers"));
    const groups = [hasHistory.value ? 2 : 0, (has("styles") ? 4 : 0) + Number(has("color")), lists, Number(visible.has("link")), Number(visible.has("image")) + Number(visible.has("screenshot")), Number(inMore.value.length + left > 0)].filter(Boolean);
    const needed = groups.reduce((total, count) => total + count * itemSize.value, 0) + (groups.length - 1) * GAP + PADDING;
    if (needed <= width.value || left === optional.length) return visible;
  }
  return new Set<Optional>();
});

const moreItems = computed<MenuItem[]>(() => {
  const items: MenuItem[] = [];
  if (has("link") && !shown.value.has("link")) items.push({ id: "link", label: uiText("format.link"), icon: "link" });
  if (props.image && has("image") && !shown.value.has("image")) items.push({ id: "image", label: uiText("format.image"), icon: "image" });
  if (props.screenshot && has("screenshot") && !shown.value.has("screenshot")) items.push({ id: "screenshot", label: uiText("format.screenshot"), icon: "camera" });
  if (has("heading")) items.push({ id: "heading", label: uiText("format.heading"), icon: "heading", checked: state.value?.heading ?? false });
  if (has("bullets") && !shown.value.has("bullets")) items.push({ id: "bullets", label: uiText("format.bullets"), icon: "bullet-list", checked: state.value?.bullets ?? false });
  if (has("numbers") && !shown.value.has("numbers")) items.push({ id: "numbers", label: uiText("format.numbers"), icon: "numbered-list", checked: state.value?.numbers ?? false });
  if (has("code")) items.push({ id: "code", label: uiText("format.code"), icon: "code", checked: state.value?.code ?? false });
  if (has("spellcheck")) items.push({ id: "spellcheck", label: uiText("format.spellcheck"), icon: "spellcheck", checked: state.value?.spellcheck ?? false });
  if (has("clear")) items.push({ id: "clear", label: uiText("format.clear"), icon: "clear-format" });
  return items;
});
const hasLists = computed(() => has("highlight") || shown.value.has("bullets") || shown.value.has("numbers"));
/** Nothing is left: there is no bar */
const isEmpty = computed(() => !hasHistory.value && !has("styles") && !has("color") && !hasLists.value && shown.value.size === 0 && moreItems.value.length === 0);

function run(id: string) {
  moreOpen.value = false;
  const { editor } = props;
  if (!editor) return;
  if (id === "link") emit("link");
  else if (id === "screenshot") emit("screenshot");
  else if (id === "image") emit("image");
  else if (id === "heading") editor.toggleHeading();
  else if (id === "bullets" || id === "numbers") editor.toggleList(id);
  else if (id === "code") editor.toggleCode();
  else if (id === "clear") editor.clearFormatting();
  else if (id === "spellcheck") {
    editor.setSpellcheck(!editor.state.spellcheck);
    emit("spellcheck", editor.state.spellcheck);
  }
}

function setColor(color: TextColor | null) {
  colorOpen.value = false;
  props.editor?.setColor(color);
}

let observer: ResizeObserver | undefined;
onMounted(() => {
  const measure = () => {
    if (!place.value) return;
    width.value = place.value.clientWidth;
    itemSize.value = place.value.querySelector("button")?.offsetWidth || 32;
  };
  observer = new ResizeObserver(measure);
  observer.observe(place.value!);
  measure();
});
onBeforeUnmount(() => observer?.disconnect());
</script>

<template>
  <!-- mousedown is stopped so that the text keeps its selection -->
  <div ref="place" class="nf-format-place">
    <div v-if="!isEmpty" class="nf-format" role="toolbar" :aria-label="uiText('format.label')" @mousedown.prevent>
      <div v-if="hasHistory" class="nf-format__group">
        <button type="button" :aria-label="uiText('format.undo')" :title="uiText('format.undo')" :disabled="!state?.canUndo" @click="editor?.undo()"><NfIcon name="undo" /></button>
        <button type="button" :aria-label="uiText('format.redo')" :title="uiText('format.redo')" :disabled="!state?.canRedo" @click="editor?.redo()"><NfIcon name="redo" /></button>
      </div>
      <div v-if="has('styles') || has('color')" class="nf-format__group">
        <button
          v-for="format in has('styles') ? SIMPLE_FORMATS.slice(0, 4) : []" :key="format" type="button" :aria-label="uiText(`format.${format}`)" :title="uiText(`format.${format}`)"
          :aria-pressed="state?.[format] ?? false" @click="editor?.toggle(format)"
        ><NfIcon :name="FORMAT_ICONS[format]" /></button>
        <NfPopover v-if="has('color')" v-model:open="colorOpen">
          <template #button="{ toggle }">
            <button type="button" :aria-label="uiText('format.color')" :title="uiText('format.color')" :aria-expanded="colorOpen" @click="toggle">
              A<i class="nf-ink-bar" :style="state?.color ? { '--ink': `var(--ink-${state.color})` } : {}" />
            </button>
          </template>
          <NfTextColor :model-value="state?.color ?? null" @mousedown.prevent @update:model-value="setColor" />
        </NfPopover>
      </div>
      <div v-if="hasLists" class="nf-format__group">
        <button v-if="has('highlight')" type="button" :aria-label="uiText('format.highlight')" :title="uiText('format.highlight')" :aria-pressed="state?.highlight ?? false" @click="editor?.toggle('highlight')"><NfIcon name="highlighter" /></button>
        <button v-if="shown.has('bullets')" type="button" :aria-label="uiText('format.bullets')" :title="uiText('format.bullets')" :aria-pressed="state?.bullets ?? false" @click="run('bullets')"><NfIcon name="bullet-list" /></button>
        <button v-if="shown.has('numbers')" type="button" :aria-label="uiText('format.numbers')" :title="uiText('format.numbers')" :aria-pressed="state?.numbers ?? false" @click="run('numbers')"><NfIcon name="numbered-list" /></button>
      </div>
      <div v-if="shown.has('link')" class="nf-format__group">
        <button type="button" :aria-label="uiText('format.link')" :title="uiText('format.link')" :aria-pressed="state?.link ?? false" @click="run('link')"><NfIcon name="link" /></button>
      </div>
      <div v-if="shown.has('image') || shown.has('screenshot')" class="nf-format__group">
        <button v-if="shown.has('image')" type="button" :aria-label="uiText('format.image')" :title="uiText('format.image')" @click="run('image')"><NfIcon name="image" /></button>
        <button v-if="shown.has('screenshot')" type="button" :aria-label="uiText('format.screenshot')" :title="uiText('format.screenshot')" @click="run('screenshot')"><NfIcon name="camera" /></button>
      </div>
      <div v-if="moreItems.length" class="nf-format__group">
        <NfPopover v-model:open="moreOpen">
          <template #button="{ toggle }">
            <button type="button" :aria-label="uiText('format.more')" :title="uiText('format.more')" :aria-expanded="moreOpen" @click="toggle"><NfIcon name="more" /></button>
          </template>
          <NfMenu :items="moreItems" :label="uiText('format.more')" @select="run" />
        </NfPopover>
      </div>
    </div>
  </div>
</template>
