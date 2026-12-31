<script setup lang="ts">
/** A few words written without opening Notefox: from the menu bar or with the shortcut */
import { cleanNoteHtml } from "@notefox/core";
import {
  formatNoteDate, NfButton, NfIcon, NfIconButton, NfNoteColor, NfNoteText, NfPopover, NfScopeSwitch, NfTag, NfTextColor, noteColorName, noteColorStyle, toNoteColor, uiText, type NoteColorName, type NoteEditor,
} from "@notefox/ui";
import { parseSnapshotDate, type NoteRef } from "@notefox/core";
import { computed, onMounted, reactive, ref, shallowRef } from "vue";
import { useApp } from "../app";
import { showShortcut, type CommandId } from "../commands";
import { undoOrRedo, useCommands } from "../composables";
import { completeAddress, getDisplayAddress, toPlace, type PlaceKind } from "../engine/place";
import type { RecentNote } from "../engine/service";
import FolderChoice from "../parts/FolderChoice.vue";
import Messages from "../parts/Messages.vue";
import { noteImages } from "../parts/note-images";
import Popup from "../parts/Popup.vue";
import TagInput from "../parts/TagInput.vue";
import type { Rect } from "../platform";
import { t } from "../texts";
import { MESSAGES } from "../windows";

const app = useApp();
const { platform, notes, state } = app;
const images = noteImages(app);
const editor = shallowRef<NoteEditor | null>(null);
const text = ref<InstanceType<typeof NfNoteText>>();
const draft = reactive({ id: 1, html: "", color: null as NoteColorName | null, folder: "", tags: [] as string[], kind: "global" as PlaceKind, address: "" });
const copied = ref("");
const recent = shallowRef<RecentNote[]>([]);
const colorOpen = ref(false);
const invalid = ref(false);
let settings: Record<string, unknown> = {};
const place = computed(() => toPlace(draft.kind, draft.address, settings));
const isEmpty = computed(() => draft.html.replace(/<(?!img)[^>]*>|&nbsp;|\s/g, "") === "");

/** The link just copied is the page the note is about, unless something has already been written */
async function prepare() {
  settings = await notes.getSharedSettings();
  recent.value = await notes.getRecentNotes(3);
  const link = (await platform.readClipboard()).trim();
  if (isEmpty.value && link.length < 2000 && /^https?:\/\//i.test(link) && completeAddress(link) && link !== copied.value) {
    copied.value = link;
    Object.assign(draft, { kind: "page", address: link });
  }
  text.value?.focusText();
}
onMounted(prepare);
void platform.listen<Rect>(MESSAGES.quickShown, async (rect) => {
  await platform.window.setRect(rect);
  await prepare();
});

const hide = () => platform.window.hide();
/** Something open above the window (a list, the picker of the emoji) must not hide it */
platform.window.onFocus((focused) => { if (!focused && platform.isNative) void hide(); });

async function save(): Promise<NoteRef | null> {
  editor.value?.flush();
  if (isEmpty.value) return null;
  if (!place.value) {
    invalid.value = true;
    return null;
  }
  const { url, kind } = place.value;
  const html = cleanNoteHtml(draft.html);
  let note: NoteRef;
  const [existing] = state.settings.multipleNotes ? [] : await notes.findNotesAt(url);
  const data = existing && await notes.getNote(existing);
  if (data) {
    // Only one note for each address: the new words go under the ones already there
    await notes.updateNote(existing, { notes: `${data.note.notes ?? ""}<br>${html}` });
    note = existing;
  } else {
    const { url: address, id } = await notes.createNote(url, kind, { notes: html, "tags-text": draft.tags, "tag-folder": draft.folder, "tag-colour": draft.color ?? "none" });
    note = { url: address, id };
  }
  Object.assign(draft, { id: draft.id + 1, html: "", color: null, folder: "", tags: [], kind: "global", address: "" });
  invalid.value = false;
  return note;
}
async function saveAndClose() {
  if (await save()) await hide();
}
async function saveAsSticky() {
  const note = await save();
  if (!note) return;
  await hide();
  await notes.openSticky(note);
}
async function show(note: NoteRef) {
  await hide();
  await notes.showNote(note);
}
async function showMain(action?: string) {
  await hide();
  await notes.showMain(action);
}
function onKey(event: KeyboardEvent) {
  const mod = platform.os === "mac" ? event.metaKey : event.ctrlKey;
  if (event.key === "Escape") void hide();
  else if (mod && event.key === "Enter") void saveAndClose();
  else if (mod && event.key.toLowerCase() === "o") void showMain();
  else return;
  event.preventDefault();
}
function run(id: CommandId) {
  if (id === "close") void hide();
  else if (id === "undo" || id === "redo") undoOrRedo(id, editor.value);
  else if (!["minimize", "maximize", "details", "sticky", "archive", "delete", "open-page", "copy-link"].includes(id)) void showMain(id);
}
useCommands(run);
</script>

<template>
  <section class="app-quick nf-panel" :aria-label="t('quick.title')" @keydown="onKey">
    <header data-tauri-drag-region>
      <h1 data-tauri-drag-region>{{ t("quick.title") }}</h1>
      <NfIconButton icon="search" :label="t('quick.search')" @click="showMain('find')" /><NfIconButton icon="sticky-open" :label="t('quick.sticky')" :disabled="isEmpty" @click="saveAsSticky" />
    </header>
    <NfScopeSwitch v-model="draft.kind" />
    <label v-if="draft.kind !== 'global'" class="app-quick__address" :class="invalid && !place && 'app-quick__address--error'">
      <NfIcon name="link" :size="16" /><input v-model="draft.address" type="text" inputmode="url" spellcheck="false" autocomplete="off" :placeholder="t('note.addressPlaceholder')" :aria-label="t('note.address')" :aria-invalid="invalid && !place" :title="getDisplayAddress(draft.address)">
      <NfTag v-if="copied && draft.address === copied" read>{{ t("quick.copied") }}</NfTag>
    </label>
    <div class="app-quick__text" @click.self="text?.focusText()">
      <NfNoteText ref="text" v-bind="images" hide-title :note-id="String(draft.id)" :html="draft.html" :spellcheck="state.settings.spellcheck" @ready="editor = $event" @open-link="platform.openUrl" @update:html="(html, id) => { if (id === String(draft.id)) draft.html = html; }" />
      <div class="app-sticky__color" @mousedown.prevent>
        <NfPopover v-model:open="colorOpen">
          <template #button="{ toggle }"><button type="button" :aria-label="uiText('format.color')" :title="uiText('format.color')" :aria-expanded="colorOpen" @click="toggle">A<i class="nf-ink-bar" :style="editor?.state.color ? { '--ink': `var(--ink-${editor.state.color})` } : {}" /></button></template>
          <NfTextColor :model-value="editor?.state.color ?? null" @mousedown.prevent @update:model-value="colorOpen = false; editor?.setColor($event)" />
        </NfPopover>
      </div>
    </div>
    <div class="app-meta">
      <Popup :title="t('note.colorTitle')">
        <template #button="{ toggle }"><NfTag :color="draft.color ?? undefined" @click="toggle"><i v-if="!draft.color" class="nf-swatch nf-swatch--none" />{{ draft.color ? noteColorName(draft.color) : t("note.color") }}</NfTag></template>
        <template #default="{ close }"><NfNoteColor v-model="draft.color" @click="close()" /></template>
      </Popup>
      <Popup :title="t('note.folder')">
        <template #button="{ toggle }"><NfTag icon="folder" @click="toggle">{{ draft.folder || t("note.folder") }}</NfTag></template>
        <template #default="{ close }"><FolderChoice :model-value="draft.folder" @update:model-value="draft.folder = $event; close()" /></template>
      </Popup>
      <NfTag v-for="tag in draft.tags" :key="tag" :removable="tag" @remove="draft.tags = draft.tags.filter((item) => item !== tag)">{{ tag }}</NfTag>
      <Popup><template #button="{ toggle }"><NfTag add @click="toggle" /></template><TagInput :tags="draft.tags" autofocus @add="draft.tags.push($event)" /></Popup>
    </div>
    <p v-if="invalid && !place" class="app-error" role="alert">{{ t("note.addressError") }}</p>
    <NfButton wide :disabled="isEmpty" @click="saveAndClose">{{ t("quick.save") }}<kbd aria-hidden="true">{{ showShortcut("Mod+Enter", platform.os) }}</kbd></NfButton>
    <div v-if="recent.length" class="app-quick__recent">
      <h2>{{ t("quick.recent") }}</h2>
      <button v-for="note in recent" :key="`${note.url}${note.id}`" type="button" @click="show(note)">
        <i class="nf-swatch" :class="!toNoteColor(note.color) && 'nf-swatch--none'" :style="noteColorStyle(note.color)" /><span>{{ note.title || uiText("note.untitled") }}</span><time>{{ formatNoteDate(parseSnapshotDate(note.date) || null) }}</time>
      </button>
    </div>
    <NfButton variant="secondary" wide class="app-quick__open" @click="showMain()">{{ t("command.open-app") }}<kbd aria-hidden="true">{{ showShortcut("Mod+O", platform.os) }}</kbd></NfButton>
    <Messages />
  </section>
</template>
