<script setup lang="ts">
/** A note to read and write: in the main window and in its own one */
import { getNoteScreenshots, getNoteTags, getNoteText, type Screenshot } from "@notefox/core";
import {
  NfButton, NfFormatBar, NfIcon, NfIconButton, NfLinkDialog, NfMenu, NfNoteColor, NfNoteText, NfNotice, NfPopover, NfTag, noteColorName, takePictures, toNoteColor, uiText,
  type NoteEditor,
} from "@notefox/ui";
import { computed, nextTick, onBeforeUnmount, onMounted, ref, shallowRef, watch } from "vue";
import { useApp } from "../app";
import { showShortcut, SHORTCUTS, type CommandId } from "../commands";
import { undoOrRedo } from "../composables";
import CaptureDialog from "../dialogs/CaptureDialog.vue";
import DeleteDialog from "../dialogs/DeleteDialog.vue";
import ShotDialog from "../dialogs/ShotDialog.vue";
import { getDisplayAddress, toOpenAddress, type Place } from "../engine/place";
import { getNoteTitle } from "../engine/service";
import type { NoteSession } from "../note-session";
import { showNoteDate } from "../notes";
import { notify } from "../notify";
import { markSearch } from "../search-marks";
import { t } from "../texts";
import FolderChoice from "./FolderChoice.vue";
import NoteDetails from "./NoteDetails.vue";
import PlaceEditor from "./PlaceEditor.vue";
import Popup from "./Popup.vue";
import { noteImages } from "./note-images";
import { addShot, shotSources, type ShotSource } from "./screenshots";
import Shot from "./Shot.vue";
import TagInput from "./TagInput.vue";

const props = defineProps<{
  session: NoteSession;
  /** There is no room for the details next to the text */
  compact?: boolean;
  /** The details cover the text instead of staying next to it */
  overlay?: boolean;
  /** Its own window: the title and the actions are in the bar at the top */
  alone?: boolean;
  /** What is looked for in the list: marked in the text */
  query?: string[];
}>();
const emit = defineEmits<{ search: [tag: string]; deleted: []; open: [note: { url: string; id: string }] }>();
const app = useApp();
const { platform, notes, state } = app;
const images = noteImages(app);

const editor = shallowRef<NoteEditor | null>(null);
const text = ref<InstanceType<typeof NfNoteText>>();
const scroller = ref<HTMLElement>();
const linkOpen = ref(false);
const shotMenu = ref(false);
const captureHelp = ref(false);
const deleting = ref(false);
const openShot = ref<Screenshot | null>(null);
const coverOpen = ref(false);
const sticky = ref(false);

const note = computed(() => props.session.note.value);
const place = computed(() => props.session.place);
const color = computed(() => toNoteColor(note.value["tag-colour"]));
const folder = computed(() => note.value["tag-folder"] ?? "");
const tags = computed(() => getNoteTags(note.value));
const shots = computed(() => getNoteScreenshots(note.value));
const isDraft = computed(() => props.session.isDraft.value);
const archived = computed(() => props.session.archived.value);
const covers = computed(() => props.compact || props.overlay);
const detailsOpen = computed(() => (covers.value ? coverOpen.value : state.settings.details));
const kindIcon = computed(() => ({ global: "all-notes", domain: "website", page: "page" } as const)[place.value.kind]);

const toggleDetails = () => {
  if (covers.value) coverOpen.value = !coverOpen.value;
  else void notes.changeSettings({ details: !state.settings.details });
};
/** The last change of a note may arrive when another one is already open: it goes to its own note */
let previous = props.session;
watch(() => props.session, (session) => { session.flushEditor = () => editor.value?.flush(); }, { immediate: true });
const saveText = (html: string, id: string) => (id === props.session.id ? props.session : previous).type({ notes: html });
const setTags = (list: string[]) => void props.session.change({ "tags-text": list });

/** With only one note for each type, an address that already has one leads to it */
const other = shallowRef<{ url: string; id: string } | null>(null);
async function move(next: Place) {
  other.value = null;
  if (!state.settings.multipleNotes) {
    const mine = props.session.ref.value;
    const [found] = (await notes.findNotesAt(next.url)).filter((item) => !mine || item.id !== mine.id);
    if (found) {
      other.value = found;
      return;
    }
  }
  await props.session.move(next.url, next.kind);
}

async function toggleSticky() {
  const note = await props.session.ensureNote();
  if (await notes.getSticky(note)) await notes.closeSticky(note);
  else await notes.openSticky(note);
  await readSticky();
}
async function readSticky() {
  const { value } = props.session.ref;
  sticky.value = value !== null && (await notes.getSticky(value)) !== null;
}
watch(() => [props.session.ref.value, state.revision], readSticky, { immediate: true });

function openPage() {
  const address = toOpenAddress(place.value.url);
  if (address) void platform.openUrl(address);
}
async function copyLink() {
  const address = toOpenAddress(place.value.url);
  if (!address) return;
  await platform.writeClipboard(address);
  notify(t("note.copied"));
}
async function toggleArchive() {
  const { value } = props.session.ref;
  if (value) await notes.setArchived([value], !archived.value);
}
function askDelete() {
  if (isDraft.value) emit("deleted");
  else if (state.settings.confirmDelete) deleting.value = true;
  else void remove();
}
async function remove() {
  deleting.value = false;
  const { value } = props.session.ref;
  if (!value) return;
  // What is still being written is part of the deleted note
  await props.session.save();
  await notes.removeNotes([value]);
  emit("deleted");
}

async function chooseShot(source: string) {
  shotMenu.value = false;
  if (source === "in-text") return chooseImage();
  const { session } = props;
  const result = await addShot(app, session, source as ShotSource);
  if (result === "not-allowed") captureHelp.value = true;
  else if (result === "attached") await showLastShot(session);
}
/** The new image is under the text, which can be long. If another note is open by now, a message says where it went */
async function showLastShot(session: NoteSession) {
  if (session !== props.session) return notify(t("shots.added", { title: getNoteTitle(session.note.value) || uiText("note.untitled") }));
  await nextTick();
  Array.from(scroller.value?.querySelectorAll(".app-shot:not(.app-shot--add)") ?? []).pop()?.scrollIntoView({ block: "nearest" });
}
/** Next to the attachments: a picture among the words, where the caret is */
const attachItems = computed(() => [...shotSources(app), { id: "in-text", label: uiText("format.image"), icon: "image", separated: true }]);
async function chooseImage() {
  const { session } = props;
  const blob = await platform.pickImage().catch(() => { images.onImageProblem("not-valid"); return null; });
  if (!blob) return;
  if (session !== props.session) return images.onImageProblem("gone");
  await editor.value?.insertImages([blob]);
}
/** Below the text there is still the note: a picture dropped there goes at its end */
function dropBelow(event: DragEvent) {
  if (event.defaultPrevented || !editor.value) return;
  const pictures = takePictures(event.dataTransfer);
  if (pictures.length === 0) return;
  event.preventDefault();
  editor.value.focusEnd();
  void editor.value.insertImages(pictures);
}
async function removeShot(id: string) {
  openShot.value = null;
  const { value } = props.session.ref;
  if (value) await notes.detachScreenshot(value, id);
  await props.session.reload();
}

function run(id: CommandId): boolean {
  if (id === "undo" || id === "redo") undoOrRedo(id, editor.value);
  else if (id === "sticky") void toggleSticky();
  else if (id === "open-page") openPage();
  else if (id === "copy-link") void copyLink();
  else if (id === "archive") void toggleArchive();
  else if (id === "delete") askDelete();
  else if (id === "details") toggleDetails();
  else return false;
  return true;
}
const focusText = () => (note.value.title || note.value.notes ? text.value?.focusText() : text.value?.focusTitle());
defineExpose({ run, focusText, detailsOpen });

const shortcut = (id: CommandId) => showShortcut(SHORTCUTS[id], platform.os);
watch(() => props.session, (_, before) => {
  previous = before;
  other.value = null;
  coverOpen.value = false;
  scroller.value?.scrollTo(0, 0);
});
const mark = () => markSearch(scroller.value?.querySelector(".nf-note__text"), props.query ?? []);
// In a narrow window the pane is born with the note: its text is there only once it is mounted
onMounted(mark);
const unmark = watch(() => [props.query, props.session.id, note.value.notes], mark, { flush: "post" });
onBeforeUnmount(() => {
  unmark();
  markSearch(null, []);
  void props.session.save();
});
</script>

<template>
  <div class="app-pane" :class="{ 'app-pane--details': detailsOpen && !covers }">
    <header v-if="!alone" class="app-pane__bar" data-tauri-drag-region>
      <slot name="start" />
      <div class="app-where">
        <Popup :title="t('note.where')" wide>
          <template #button="{ toggle, open }">
            <button type="button" class="app-where__kind" :aria-expanded="open" :title="t('note.where')" @click="toggle">
              <NfIcon :name="kindIcon" :size="16" />{{ uiText(`scope.${place.kind}`) }}
            </button>
          </template>
          <template #default="{ close }"><PlaceEditor :place="place" :confirm="!isDraft" @change="move($event); isDraft || close()" /></template>
        </Popup>
        <button v-if="place.kind !== 'global' && !compact" type="button" class="nf-link app-where__link" :title="toOpenAddress(place.url)" @click="openPage">
          <span>{{ getDisplayAddress(place.url) }}</span><NfIcon name="external-link" :size="16" />
        </button>
      </div>
      <div class="app-actions">
        <NfIconButton v-if="compact && place.kind !== 'global'" icon="external-link" :label="t('command.open-page')" @click="openPage" />
        <NfIconButton :icon="sticky ? 'sticky-close' : 'sticky-open'" :label="`${t(sticky ? 'note.unsticky' : 'note.sticky')} (${shortcut('sticky')})`" :disabled="isDraft" @click="toggleSticky" />
        <template v-if="!compact">
          <NfIconButton icon="archive" :label="t(archived ? 'command.unarchive' : 'command.archive')" :active="archived" :disabled="isDraft" @click="toggleArchive" />
          <NfIconButton icon="trash" :label="uiText('action.delete')" :disabled="isDraft" @click="askDelete" />
        </template>
        <NfIconButton icon="panel" :label="t('note.details')" :active="detailsOpen" :aria-expanded="detailsOpen" @click="toggleDetails" />
      </div>
    </header>

    <div v-if="!(covers && detailsOpen)" class="app-pane__main">
      <div ref="scroller" class="app-pane__scroll" @drop="dropBelow">
        <div class="app-pane__text" :class="alone && 'app-pane__text--alone'">
          <NfNotice v-if="archived" icon="archive" :title="t('note.archived')">
            {{ t("note.archivedText") }}
            <template #action><NfButton variant="secondary" @click="toggleArchive">{{ t("command.unarchive") }}</NfButton></template>
          </NfNotice>
          <NfNotice v-if="other" :title="t('note.exists')">
            {{ t("note.existsText") }}
            <template #action><NfButton variant="secondary" @click="emit('open', other)">{{ t("note.existsOpen") }}</NfButton></template>
          </NfNotice>
          <NfNoteText
            ref="text" v-bind="images" :note-id="session.id" :title="note.title" :html="note.notes ?? ''" :spellcheck="state.settings.spellcheck" @ready="editor = $event" @link="linkOpen = true"
            @open-link="platform.openUrl" @update:title="session.type({ title: $event })" @update:html="saveText"
          >
            <div v-if="!alone" class="app-meta">
              <Popup :title="t('note.colorTitle')">
                <template #button="{ toggle }"><NfTag :color="color ?? undefined" @click="toggle"><i v-if="!color" class="nf-swatch nf-swatch--none" />{{ color ? noteColorName(color) : t("note.color") }}</NfTag></template>
                <template #default="{ close }"><NfNoteColor :model-value="color" @update:model-value="session.change({ 'tag-colour': $event ?? 'none' }); close()" /></template>
              </Popup>
              <Popup :title="t('note.folder')">
                <template #button="{ toggle }"><NfTag icon="folder" @click="toggle">{{ folder || t("note.folder") }}</NfTag></template>
                <template #default="{ close }"><FolderChoice :model-value="folder" @update:model-value="session.change({ 'tag-folder': $event }); close()" /></template>
              </Popup>
              <NfPopover v-for="tag in tags" :key="tag">
                <template #button="{ toggle }"><NfTag icon="tag" @click="toggle">{{ tag }}</NfTag></template>
                <template #default="{ close }">
                  <NfMenu
                    :label="tag" :items="[{ id: 'search', label: t('note.tagSearch', { name: tag }), icon: 'search' }, { id: 'remove', label: t('note.tagRemove'), icon: 'close' }]"
                    @select="close(); $event === 'search' ? emit('search', tag) : setTags(tags.filter((item) => item !== tag))"
                  />
                </template>
              </NfPopover>
              <Popup>
                <template #button="{ toggle }"><NfTag add @click="toggle" /></template>
                <TagInput :tags="tags" autofocus @add="setTags([...tags, $event])" />
              </Popup>
              <time v-if="!isDraft">{{ t("note.updated", { date: showNoteDate(note) }) }}</time>
            </div>
          </NfNoteText>
          <div v-if="!alone || shots.length" class="app-shots">
            <button v-for="shot in shots" :key="shot.id" type="button" class="app-shot" :title="t('shots.open')" @click="openShot = shot"><Shot :id="shot.id" :alt="t('shots.title')" /></button>
            <NfPopover v-if="!alone">
              <template #button="{ toggle }"><button type="button" class="app-shot app-shot--add" @click="toggle"><NfIcon name="camera" :size="22" />{{ t("shots.attach") }}</button></template>
              <template #default="{ close }"><NfMenu :items="attachItems" :label="t('shots.attachLong')" @select="close(); chooseShot($event)" /></template>
            </NfPopover>
          </div>
        </div>
      </div>
      <div class="app-format">
        <NfPopover v-model:open="shotMenu">
          <template #button><NfFormatBar :editor="editor" image screenshot @link="linkOpen = true" @image="chooseImage" @screenshot="shotMenu = true" @spellcheck="notes.changeSettings({ spellcheck: $event })" /></template>
          <NfMenu :items="shotSources(app)" :label="t('shots.attachLong')" @select="chooseShot" />
        </NfPopover>
      </div>
    </div>

    <NoteDetails
      v-if="detailsOpen" :session="session" :actions="compact && !alone" @move="move" @open-page="openPage" @copy-link="copyLink" @open-shot="openShot = $event" @remove-shot="openShot = $event"
      @attach="chooseShot" @archive="toggleArchive" @delete="askDelete"
    />

    <NfLinkDialog v-if="linkOpen && editor" :editor="editor" @close="linkOpen = false" />
    <ShotDialog v-if="openShot" :shot="openShot" @close="openShot = null" @delete="removeShot(openShot.id)" />
    <CaptureDialog v-if="captureHelp" @close="captureHelp = false" />
    <DeleteDialog v-if="deleting" :count="1" :title="note.title || getNoteText(note).split('\n', 1)[0].slice(0, 60)" @close="deleting = false" @confirm="remove" />
  </div>
</template>
