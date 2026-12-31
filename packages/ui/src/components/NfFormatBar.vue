<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref } from "vue";
import type { TextColor } from "@notefox/core";
import NfIcon from "./NfIcon.vue";
import NfMenu, { type MenuItem } from "./NfMenu.vue";
import NfPopover from "./NfPopover.vue";
import NfTextColor from "./NfTextColor.vue";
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

const shown = computed(() => {
  const optional = LEAVE_ORDER.filter((item) => (item !== "screenshot" || props.screenshot) && (item !== "image" || props.image));
  for (let hidden = 0; hidden <= optional.length; hidden++) {
    const visible = new Set(optional.slice(hidden));
    const lists = 1 + Number(visible.has("bullets")) + Number(visible.has("numbers"));
    const groups = [props.hideHistory ? 0 : 2, 5, lists, Number(visible.has("link")), Number(visible.has("image")) + Number(visible.has("screenshot")), 1].filter(Boolean);
    const needed = groups.reduce((total, count) => total + count * itemSize.value, 0) + (groups.length - 1) * GAP + PADDING;
    if (needed <= width.value || hidden === optional.length) return visible;
  }
  return new Set<Optional>();
});

const moreItems = computed<MenuItem[]>(() => {
  const items: MenuItem[] = [];
  if (!shown.value.has("link")) items.push({ id: "link", label: uiText("format.link"), icon: "link" });
  if (props.image && !shown.value.has("image")) items.push({ id: "image", label: uiText("format.image"), icon: "image" });
  if (props.screenshot && !shown.value.has("screenshot")) items.push({ id: "screenshot", label: uiText("format.screenshot"), icon: "camera" });
  items.push({ id: "heading", label: uiText("format.heading"), icon: "heading", checked: state.value?.heading ?? false });
  if (!shown.value.has("bullets")) items.push({ id: "bullets", label: uiText("format.bullets"), icon: "bullet-list", checked: state.value?.bullets ?? false });
  if (!shown.value.has("numbers")) items.push({ id: "numbers", label: uiText("format.numbers"), icon: "numbered-list", checked: state.value?.numbers ?? false });
  items.push(
    { id: "code", label: uiText("format.code"), icon: "code", checked: state.value?.code ?? false },
    { id: "spellcheck", label: uiText("format.spellcheck"), icon: "spellcheck", checked: state.value?.spellcheck ?? false },
    { id: "clear", label: uiText("format.clear"), icon: "clear-format" },
  );
  return items;
});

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
    <div class="nf-format" role="toolbar" :aria-label="uiText('format.label')" @mousedown.prevent>
      <div v-if="!hideHistory" class="nf-format__group">
        <button type="button" :aria-label="uiText('format.undo')" :title="uiText('format.undo')" :disabled="!state?.canUndo" @click="editor?.undo()"><NfIcon name="undo" /></button>
        <button type="button" :aria-label="uiText('format.redo')" :title="uiText('format.redo')" :disabled="!state?.canRedo" @click="editor?.redo()"><NfIcon name="redo" /></button>
      </div>
      <div class="nf-format__group">
        <button
          v-for="format in SIMPLE_FORMATS.slice(0, 4)" :key="format" type="button" :aria-label="uiText(`format.${format}`)" :title="uiText(`format.${format}`)"
          :aria-pressed="state?.[format] ?? false" @click="editor?.toggle(format)"
        ><NfIcon :name="FORMAT_ICONS[format]" /></button>
        <NfPopover v-model:open="colorOpen">
          <template #button="{ toggle }">
            <button type="button" :aria-label="uiText('format.color')" :title="uiText('format.color')" :aria-expanded="colorOpen" @click="toggle">
              A<i class="nf-ink-bar" :style="state?.color ? { '--ink': `var(--ink-${state.color})` } : {}" />
            </button>
          </template>
          <NfTextColor :model-value="state?.color ?? null" @mousedown.prevent @update:model-value="setColor" />
        </NfPopover>
      </div>
      <div class="nf-format__group">
        <button type="button" :aria-label="uiText('format.highlight')" :title="uiText('format.highlight')" :aria-pressed="state?.highlight ?? false" @click="editor?.toggle('highlight')"><NfIcon name="highlighter" /></button>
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
      <div class="nf-format__group">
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
