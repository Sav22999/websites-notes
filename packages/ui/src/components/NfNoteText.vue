<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref, shallowRef, watch } from "vue";
import { takePictures } from "../editor/images";
import { NoteEditor, type ImageProblem } from "../editor/NoteEditor";
import { uiText } from "../texts";

const props = withDefaults(defineProps<{
  /** Changes when another note is opened: the history of the changes starts again */
  noteId: string;
  title?: string;
  html: string;
  readonly?: boolean;
  hideTitle?: boolean;
  spellcheck?: boolean;
  /** Whether so many more characters can still be synchronised, asked before a picture goes in the text */
  hasRoomFor?: (length: number) => boolean | Promise<boolean>;
}>(), { title: "", spellcheck: true });
const emit = defineEmits<{
  "update:title": [title: string];
  /** `noteId` is the note the text belongs to: when another one is opened, the last change comes after */
  "update:html": [html: string, noteId: string];
  "open-link": [url: string];
  /** The user asked for a link from the keyboard */
  link: [];
  /** The editor to pass to NfFormatBar */
  ready: [editor: NoteEditor];
  /** A picture which was pasted, dropped or chosen is not in the text: the user has to know why */
  "image-problem": [problem: ImageProblem];
}>();

const text = ref<HTMLElement>();
const titleField = ref<HTMLTextAreaElement>();
const editor = shallowRef<NoteEditor>();
const empty = ref(true);
let editedNote = props.noteId;

function setTitle(event: Event) {
  emit("update:title", (event.target as HTMLTextAreaElement).value.replace(/\n/g, " "));
}

/** The title has only words: a picture pasted there goes in the text */
function pasteInTitle(event: ClipboardEvent) {
  const pictures = takePictures(event.clipboardData);
  if (pictures.length === 0) return;
  event.preventDefault();
  void editor.value?.insertImages(pictures);
}

/** Below the text there is still the note: a picture dropped there goes at its end */
function allowBelow(event: DragEvent) {
  if (event.defaultPrevented || props.readonly || !event.dataTransfer?.types.includes("Files")) return;
  event.preventDefault();
  event.dataTransfer.dropEffect = "copy";
}
function dropBelow(event: DragEvent) {
  if (event.defaultPrevented || props.readonly || !event.dataTransfer?.types.includes("Files")) return;
  event.preventDefault();
  const pictures = takePictures(event.dataTransfer);
  if (pictures.length === 0) return emit("image-problem", "not-valid");
  editor.value?.focusEnd();
  void editor.value?.insertImages(pictures);
}

onMounted(() => {
  editor.value = new NoteEditor(text.value!, {
    onChange: (html) => emit("update:html", html, editedNote),
    onOpenLink: (url) => emit("open-link", url),
    onLinkRequest: () => emit("link"),
    onImageProblem: (problem) => emit("image-problem", problem),
    hasRoomFor: (length) => props.hasRoomFor?.(length) ?? true,
  });
  editor.value.setHtml(props.html);
  editor.value.setSpellcheck(props.spellcheck);
  empty.value = editor.value.isEmpty;
  emit("ready", editor.value);
});
onBeforeUnmount(() => editor.value?.destroy());

watch(() => [props.noteId, props.html] as const, ([noteId, html]) => {
  if (noteId !== editedNote) {
    editor.value?.flush();
    editedNote = noteId;
    editor.value?.setHtml(html);
  } else editor.value?.updateHtml(html);
  empty.value = editor.value?.isEmpty ?? true;
});
watch(() => props.spellcheck, (active) => editor.value?.setSpellcheck(active));

defineExpose({ editor, allowBelow, dropBelow, focusTitle: () => titleField.value?.focus(), focusText: () => editor.value?.focusEnd() });
</script>

<template>
  <article class="nf-note" @dragover="allowBelow" @drop="dropBelow">
    <template v-if="!hideTitle">
      <h1 v-if="readonly">{{ title || uiText("note.untitled") }}</h1>
      <div v-else class="nf-note__title" :data-value="title || uiText('note.title')">
        <textarea
          ref="titleField" rows="1" :value="title" :placeholder="uiText('note.title')" :aria-label="uiText('note.title')" :spellcheck="spellcheck"
          @input="setTitle" @paste="pasteInTitle" @keydown.enter.prevent="editor?.focus()"
        />
      </div>
    </template>
    <!-- Between the title and the text: colour, folder and labels of the note -->
    <slot />
    <div
      ref="text" class="nf-note__text" :contenteditable="!readonly" role="textbox" aria-multiline="true" :aria-label="uiText('note.text')"
      :aria-readonly="readonly || undefined" :data-placeholder="empty && !readonly ? uiText('note.empty') : undefined"
      @input="empty = editor?.isEmpty ?? true"
    />
  </article>
</template>
