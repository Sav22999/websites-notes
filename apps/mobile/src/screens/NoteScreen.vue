<script setup lang="ts">
import { computed, onUnmounted, ref, shallowRef, watch } from "vue";
import {
  NfButton, NfEmptyState, NfFormatBar, NfIcon, NfIconButton, NfLinkDialog, NfNoteText, NfTag, formatNoteDate, noteColorName, toNoteColor, uiText, type NoteEditor,
} from "@notefox/ui";
import { getDisplayAddress, getNoteFolder, getNoteScreenshots, getNoteTags, getNoteText, parseSnapshotDate, type NoteItem, type NoteRef } from "@notefox/core";
import AddressSheet from "../components/AddressSheet.vue";
import ColorSheet from "../components/ColorSheet.vue";
import FolderPicker from "../components/FolderPicker.vue";
import NoteDetails from "../components/NoteDetails.vue";
import ScreenshotImage from "../components/ScreenshotImage.vue";
import ScreenshotViewer from "../components/ScreenshotViewer.vue";
import { useAttachments } from "../app/images";
import { columns } from "../app/layout";
import { showMessage } from "../app/messages";
import { useNotePictures } from "../app/note-pictures";
import { back, leavePage, open, replace } from "../app/navigation";
import { allNotes, registerEditor, removeIfEmpty, saveFailed, store } from "../app/notefox";
import { settings } from "../app/settings";
import { openAddress } from "../native/browser";
import { shareText } from "../native/share";
import { text } from "../texts";

const props = defineProps<{ note: NoteRef }>();

const editor = shallowRef<NoteEditor>();
const item = shallowRef<NoteItem | undefined>(store.get(props.note));
watch([allNotes, () => props.note], () => { item.value = store.get(props.note); });
const noteId = computed(() => `${props.note.url}\n${props.note.id}`);
const images = computed(() => (item.value ? getNoteScreenshots(item.value.note) : []));
const color = computed(() => toNoteColor(item.value?.note["tag-colour"]));
const folder = computed(() => (item.value ? getNoteFolder(item.value.note) : ""));
const updated = computed(() => formatNoteDate(new Date(parseSnapshotDate(item.value?.note["last-update"]))));
const sheet = ref<"details" | "address" | "link" | "color" | "folder" | null>(null);
const viewer = ref<number | null>(null);
const { input, isBusy, attach, choose } = useAttachments(() => props.note);
const { picker, hasRoomFor, onProblem, insert, choosePicture } = useNotePictures(() => editor.value);

/** `id` is the note the text belongs to: the last change can come when another one is already open */
function saveHtml(html: string, id: string) {
  const [url, noteId] = id.split("\n");
  store.update({ url, id: noteId }, { notes: html });
}

onUnmounted(registerEditor(() => editor.value?.flush()));

function leaveNote(note: NoteRef) {
  // After the editor has given back its last change
  removeIfEmpty(note);
}
watch(() => props.note, (_, previous) => leaveNote(previous), { flush: "post" });
let isMoved = false;
onUnmounted(() => { if (!isMoved) leaveNote(props.note); });

function moved(next: NoteItem) {
  replace({ name: "note", note: { url: next.url, id: next.id } });
}
function archive() {
  const { archived } = item.value!;
  const refs = [props.note];
  store.setArchived(refs, !archived);
  showMessage({ title: text(archived ? "note.unarchived" : "note.archived"), action: { label: text("note.restore"), run: () => store.setArchived(refs, archived) } });
  leavePage();
}
function remove() {
  editor.value?.flush();
  const removed = store.remove([props.note]);
  isMoved = true;
  showMessage({ title: text("note.deleted"), action: { label: text("note.restore"), run: () => store.undoRemove(removed) } });
  leavePage();
}
</script>

<template>
  <header class="m-header m-note-header">
    <NfIconButton v-if="columns !== 3" icon="left" filled :label="uiText('action.back')" @click="back()" />
    <span v-if="item" class="m-saved" role="status">{{ text(saveFailed ? "note.notSaved" : "note.saved") }}</span>
    <div v-if="item" class="m-header__actions">
      <NfIconButton icon="undo" filled :label="text('note.undo')" :disabled="!editor?.state.canUndo" @click="editor?.undo()" />
      <NfIconButton icon="redo" filled :label="text('note.redo')" :disabled="!editor?.state.canRedo" @click="editor?.redo()" />
      <NfIconButton icon="camera" filled :label="text('note.attach')" :disabled="isBusy" @click="choose" />
      <NfIconButton icon="more" filled :label="text('note.more')" @click="sheet = 'details'" />
    </div>
  </header>
  <NfEmptyState v-if="!item" icon="trash" :title="text('note.gone')" class="m-empty">{{ text("note.goneText") }}</NfEmptyState>
  <template v-else>
    <div class="m-note">
      <div class="m-where">
        <button type="button" @click="sheet = 'address'">
          <NfIcon :name="item.kind === 'global' ? 'all-notes' : item.kind === 'page' ? 'page' : 'website'" :size="20" /><span>{{ item.kind === "global" ? text("note.everywhere") : getDisplayAddress(item.url) }}</span>
        </button>
        <NfButton v-if="item.kind !== 'global'" variant="plain" @click="openAddress(item.url.replace(/\/\*$/, ''))">{{ text("note.open") }}<NfIcon name="external-link" :size="16" /></NfButton>
      </div>
      <NfNoteText
        :note-id="noteId" :title="item.note.title" :html="item.note.notes ?? ''" :spellcheck="settings.spellcheck" :has-room-for="hasRoomFor" @image-problem="onProblem" @ready="editor = $event" @link="sheet = 'link'" @open-link="openAddress"
        @update:title="store.update(note, { title: $event })" @update:html="saveHtml"
      >
      </NfNoteText>
      <div class="m-tags m-note__tags">
        <NfTag :color="color ?? undefined" @click="sheet = 'color'"><i v-if="!color" class="nf-swatch nf-swatch--none" />{{ color ? noteColorName(color) : uiText("color.none") }}</NfTag>
        <NfTag icon="folder" @click="sheet = 'folder'">{{ folder || text("filters.noFolder") }}</NfTag>
        <NfTag v-for="tag in getNoteTags(item.note)" :key="tag" icon="tag" @click="open({ name: 'tag', tag }, true)">{{ tag }}</NfTag>
        <NfTag add @click="sheet = 'details'" />
      </div>
      <div class="m-images">
        <button v-for="(image, index) in images" :key="image.id" type="button" :aria-label="text('image.open', { index: index + 1 })" @click="viewer = index">
          <ScreenshotImage :id="image.id" alt="" /><i v-if="image.anchor"><NfIcon name="link" :size="14" /></i>
        </button>
        <button type="button" class="m-images__add" :disabled="isBusy" @click="choose"><NfIcon name="camera" :size="24" />{{ text("note.attachShort") }}</button>
      </div>
      <p class="m-hint">{{ text("note.updated", { date: updated }) }}</p>
    </div>
    <div class="m-format"><NfFormatBar :editor="editor" hide-history image :hidden="settings.hiddenFormats" @link="sheet = 'link'" @image="choosePicture" @spellcheck="settings.spellcheck = $event" /></div>
    <input ref="input" type="file" accept="image/*" multiple hidden @change="attach">
    <input ref="picker" type="file" accept="image/*" multiple hidden @change="insert">
    <NoteDetails
      v-if="sheet === 'details'" :item="item" @close="sheet = null" @address="sheet = 'address'" @archive="archive" @remove="remove" @versions="open({ name: 'conflict', note }, true)"
      @share="shareText(item.note.title ?? '', [item.note.title, getNoteText(item.note)].filter(Boolean).join('\n\n'))"
    />
    <AddressSheet v-if="sheet === 'address'" :item="item" @close="sheet = null" @moved="moved" />
    <ColorSheet v-if="sheet === 'color'" :model-value="item.note['tag-colour']" @close="sheet = null" @update:model-value="store.update(note, { 'tag-colour': $event })" />
    <FolderPicker v-if="sheet === 'folder'" :model-value="folder" @close="sheet = null" @update:model-value="store.update(note, { 'tag-folder': $event })" />
    <NfLinkDialog v-if="sheet === 'link' && editor" :editor="editor" @close="sheet = null" />
    <ScreenshotViewer v-if="viewer !== null" :note="note" :images="images" :start="viewer" @close="viewer = null" />
  </template>
</template>
