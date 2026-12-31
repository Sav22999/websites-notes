<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref, shallowRef } from "vue";
import { NfButton, NfFormatBar, NfIconButton, NfLinkDialog, NfNoteText, NfTag, noteColorName, toNoteColor, uiText, type NoteEditor } from "@notefox/ui";
import { prepareImage, type PreparedImage } from "@notefox/core";
import AddressFields from "../components/AddressFields.vue";
import ColorSheet from "../components/ColorSheet.vue";
import FolderPicker from "../components/FolderPicker.vue";
import AppSheet from "../components/AppSheet.vue";
import TagEditor from "../components/TagEditor.vue";
import { readAddress, textToHtml } from "../app/address";
import { ask, showMessage } from "../app/messages";
import { useNotePictures } from "../app/note-pictures";
import { leavePage, openLayer, replace, type NewNote } from "../app/navigation";
import { screenshots, store } from "../app/notefox";
import { settings } from "../app/settings";
import { openAddress } from "../native/browser";
import { text } from "../texts";

/** The note is created with Salva: until then it is only on this screen */
const props = defineProps<{ from?: NewNote }>();

const kind = ref<"global" | "domain" | "page">("page");
const address = ref(props.from?.address ?? "");
const error = ref("");
const title = ref(props.from?.title ?? "");
const html = ref(textToHtml(props.from?.text ?? ""));
const color = ref("none");
const folder = ref(props.from?.folder ?? "");
const tags = ref(props.from?.tag ? [props.from.tag] : []);
const editor = shallowRef<NoteEditor>();
const tagEditor = ref<InstanceType<typeof TagEditor>>();
const sheet = ref<"color" | "folder" | "tags" | "link" | null>(null);
const scroller = ref<HTMLElement>();
const input = ref<HTMLInputElement>();
/** Pictures chosen before the note exists */
const images = shallowRef<PreparedImage[]>([]);
const { picker, hasRoomFor, onProblem, insert, choosePicture } = useNotePictures(() => editor.value);

async function addImages(event: Event) {
  const field = event.target as HTMLInputElement;
  const files = Array.from(field.files ?? []);
  field.value = "";
  for (const file of files) {
    const image = await prepareImage(file).catch(() => null);
    if (image) images.value = [...images.value, image];
    else showMessage({ kind: "warning", title: text("image.notValid") });
  }
}

// The site page passes the address of the site
if (/^https?:\/\/[^/]+\/?$/.test(address.value)) kind.value = "domain";

async function save() {
  editor.value?.flush();
  if (!title.value.trim() && !html.value && !images.value.length) {
    showMessage({ title: text("new.empty") });
    return;
  }
  const key = readAddress(kind.value, address.value);
  if (key === null) {
    error.value = text("new.addressError");
    scroller.value?.scrollTo({ top: 0 });
    return;
  }
  const { url, id } = store.create(key, kind.value, { title: title.value.trim(), notes: html.value, "tag-colour": color.value, "tag-folder": folder.value, "tags-text": tags.value });
  isLeaving = true;
  for (const image of images.value) await screenshots.attach({ url, id }, image);
  replace({ name: "note", note: { url, id } });
}

let isLeaving = false;
let release: (() => void) | undefined;
const hasText = () => {
  editor.value?.flush();
  return title.value.trim() !== "" || html.value !== "" || images.value.length > 0;
};
/** The back gesture asks before losing what was written */
function cancel() {
  if (isLeaving || !hasText()) return leave();
  ask({ title: text("new.discard"), text: text("new.discardText"), confirm: text("new.discardConfirm"), danger: true, run: leave });
  guard();
}
function leave() {
  isLeaving = true;
  release?.();
  leavePage();
}
function guard() {
  release?.();
  release = openLayer(cancel);
}
onMounted(guard);
onBeforeUnmount(() => release?.());
</script>

<template>
  <header class="m-header">
    <NfButton variant="plain" @click="cancel">{{ uiText("action.cancel") }}</NfButton>
    <div class="m-header__actions"><NfIconButton icon="camera" filled :label="text('note.attach')" @click="input?.click()" /><NfButton @click="save">{{ text("new.save") }}</NfButton></div>
  </header>
  <div ref="scroller" class="m-note">
    <h1 class="m-page-title">{{ text("new.title") }}</h1>
    <AddressFields v-model:kind="kind" v-model:address="address" :error="error" @update:address="error = ''" @update:kind="error = ''" />
    <NfNoteText
      note-id="new" :title="title" :html="html" :spellcheck="settings.spellcheck" :has-room-for="hasRoomFor" @image-problem="onProblem" @ready="editor = $event" @link="sheet = 'link'" @open-link="openAddress" @update:title="title = $event"
      @update:html="html = $event"
    />
    <div class="m-tags">
      <NfTag :color="toNoteColor(color) ?? undefined" @click="sheet = 'color'"><i v-if="!toNoteColor(color)" class="nf-swatch nf-swatch--none" />{{ toNoteColor(color) ? noteColorName(toNoteColor(color)!) : uiText("color.none") }}</NfTag>
      <NfTag icon="folder" @click="sheet = 'folder'">{{ folder || text("filters.noFolder") }}</NfTag>
      <NfTag v-for="tag in tags" :key="tag" icon="tag" :removable="tag" @remove="tags = tags.filter((other) => other !== tag)">{{ tag }}</NfTag>
      <NfTag add @click="sheet = 'tags'" />
    </div>
    <div v-if="images.length" class="m-images"><img v-for="(image, index) in images" :key="index" :src="image.data" alt="" class="m-images__waiting"></div>
  </div>
  <input ref="input" type="file" accept="image/*" multiple hidden @change="addImages">
  <input ref="picker" type="file" accept="image/*" multiple hidden @change="insert">
  <div class="m-format"><NfFormatBar :editor="editor" hide-history image :hidden="settings.hiddenFormats" @link="sheet = 'link'" @image="choosePicture" @spellcheck="settings.spellcheck = $event" /></div>
  <ColorSheet v-if="sheet === 'color'" v-model="color" @close="sheet = null" />
  <FolderPicker v-if="sheet === 'folder'" v-model="folder" @close="sheet = null" />
  <AppSheet v-if="sheet === 'tags'" :title="text('tags.title')" @close="tagEditor?.finish(); sheet = null" @submit="tagEditor?.finish(); sheet = null">
    <TagEditor ref="tagEditor" v-model="tags" />
    <template #actions><NfButton type="submit">{{ text("note.tagAdd") }}</NfButton></template>
  </AppSheet>
  <NfLinkDialog v-if="sheet === 'link' && editor" :editor="editor" @close="sheet = null" />
</template>
