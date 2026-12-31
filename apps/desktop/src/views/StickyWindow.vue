<script setup lang="ts">
/** A note kept on the desktop, or only its tab on the edge of the screen */
import { getNoteText } from "@notefox/core";
import { NfNoteText, NfPopover, NfStickyNote, NfStickyTab, NfTextColor, uiText, type NoteEditor, type StickyTheme } from "@notefox/ui";
import { computed, nextTick, onMounted, ref, shallowRef, watch } from "vue";
import { useApp } from "../app";
import type { CommandId } from "../commands";
import { undoOrRedo, useCommands } from "../composables";
import { STICKY_MIN, TAB_HEIGHT, TAB_WIDTH, keepOnScreen, type Sticky } from "../engine/stickies";
import { NoteSession } from "../note-session";
import Messages from "../parts/Messages.vue";
import { noteImages } from "../parts/note-images";
import { MESSAGES } from "../windows";

const app = useApp();
const { platform, notes, state } = app;
const images = noteImages(app);
const { window: win, params } = platform;
const note = { url: params.get("url") ?? "", id: params.get("id") ?? "" };
const session = shallowRef<NoteSession | null>(null);
const sticky = shallowRef<Sticky | null>(null);
const editor = shallowRef<NoteEditor | null>(null);
const text = ref<InstanceType<typeof NfNoteText>>();
const focused = ref(false);
const colorOpen = ref(false);
const title = computed(() => {
  const content = session.value?.note.value;
  return content?.title || (content && getNoteText(content).split("\n", 1)[0].slice(0, 60)) || uiText("nav.new");
});
watch(title, (value) => void win.setTitle(value), { immediate: true });

const update = (change: Partial<Sticky>) => {
  if (sticky.value) sticky.value = { ...sticky.value, ...change };
  return notes.updateSticky(note, change);
};

/** While the window is being moved by us, its new place is not a choice of the user */
let moving = false;
async function showTab(wanted?: Sticky["tab"]) {
  moving = true;
  const rect = await notes.reduceSticky(note, await win.getWorkArea(), wanted);
  if (rect) {
    await win.setResizable(false, { width: TAB_WIDTH, height: TAB_HEIGHT });
    await win.setRect(rect);
    await win.setOnTop(true);
    sticky.value = await notes.getSticky(note);
    // On the other edge it has the same size but not the same shape
    await nextTick();
    win.refreshShadow?.();
  }
  moving = false;
}
async function showNote() {
  if (!sticky.value) return;
  moving = true;
  await win.setResizable(true, STICKY_MIN);
  await win.setRect(keepOnScreen(sticky.value.rect, await win.getWorkArea()));
  await win.setOnTop(sticky.value.onTop);
  await update({ minimized: false });
  moving = false;
}

let timer: ReturnType<typeof setTimeout> | undefined;
win.onRect((rect) => {
  if (moving || !sticky.value || sticky.value.minimized) return;
  clearTimeout(timer);
  timer = setTimeout(() => { if (!sticky.value?.minimized) void update({ rect }); }, 400);
});
win.onFocus((value) => {
  focused.value = value;
  if (!value) void session.value?.save();
});

onMounted(async () => {
  [session.value, sticky.value] = await Promise.all([NoteSession.open(notes, note), notes.getSticky(note)]);
  if (!session.value || !sticky.value) return void win.close();
  session.value.flushEditor = () => editor.value?.flush();
  if (sticky.value.minimized) await showTab();
  focused.value = document.hasFocus();
  if (session.value.note.value.notes) return;
  // The text is drawn only now that the note is known
  await nextTick();
  text.value?.focusText();
});
watch(() => state.revision, async () => {
  const open = session.value;
  await open?.reload();
  // Deleted: if something was being written, it is now in a new note
  if (open && (open.missing.value || open.ref.value?.id !== note.id)) await win.close();
});

async function close() {
  await session.value?.save();
  await notes.closeSticky(note);
  await notes.removeEmptyNote(note);
}
win.onClose(async () => {
  await close();
  return true;
});
void platform.listen("sticky-restore", showNote);
void platform.listen(MESSAGES.beforeQuit, () => void session.value?.save());
function run(id: CommandId) {
  if (id === "close" || id === "sticky") void close();
  else if (id === "undo" || id === "redo") undoOrRedo(id, editor.value);
  else if (id === "open-window") void notes.openNoteWindow(note);
  else if (!["minimize", "maximize", "details", "archive", "delete", "open-page", "copy-link"].includes(id)) void notes.showMain(id);
}
useCommands(run);

// On macOS the page is told: the window of the tab is almost never the one in use
const over = ref(false);
void platform.listen<boolean>("pointer-over", (value) => { over.value = value; });
watch(() => (sticky.value?.minimized ? title.value : null), (tooltip) => void win.watchPointer?.(tooltip));

// The tab moves along its edge, and to the other one
let start: { x: number; y: number; top?: number } | null = null;
let moved = false;
let frame = 0;
async function press(event: PointerEvent) {
  (event.currentTarget as HTMLElement).setPointerCapture(event.pointerId);
  moved = false;
  // Known at once: a quick click ends before the place of the window arrives
  const pressed = start = { x: event.screenX, y: event.screenY } as NonNullable<typeof start>;
  pressed.top = (await win.getRect()).y;
}
function drag(event: PointerEvent) {
  if (!start) return;
  const distance = event.screenY - start.y;
  if (start.top === undefined || (!moved && Math.abs(distance) + Math.abs(event.screenX - start.x) < 5)) return;
  moved = true;
  const y = start.top + distance;
  cancelAnimationFrame(frame);
  frame = requestAnimationFrame(() => void win.setRect({ y }));
}
async function release(event: PointerEvent) {
  const from = start;
  start = null;
  if (!from || !sticky.value) return;
  if (!moved || from.top === undefined) return showNote();
  cancelAnimationFrame(frame);
  const area = await win.getWorkArea();
  const side = event.screenX < area.x + area.width / 2 ? "left" as const : "right" as const;
  await showTab({ y: from.top + event.screenY - from.y, side });
}
</script>

<template>
  <template v-if="session && sticky">
    <div
      v-if="sticky.minimized" class="app-tab" :class="`app-tab--${sticky.tab?.side ?? 'right'}`" :title="win.watchPointer ? undefined : title"
      @pointerdown="press" @pointermove="drag" @pointerup="release" @pointercancel="start = null" @keydown.enter.prevent="showNote" @keydown.space.prevent="showNote"
    >
      <NfStickyTab :class="{ 'nf-sticky-tab--open': over }" :title="title" :color="session.note.value['tag-colour']" />
    </div>
    <NfStickyNote
      v-else class="app-sticky" drag-region :title="title" :theme="sticky.theme" :opacity="sticky.opacity" :active="focused" :pinned="sticky.onTop" @update:theme="update({ theme: $event as StickyTheme })"
      @update:opacity="update({ opacity: $event })" @update:pinned="win.setOnTop($event); update({ onTop: $event })" @open="session.save().then(() => notes.showNote(note))" @minimize="showTab()" @close="close"
    >
      <NfNoteText
        ref="text" v-bind="images" hide-title :note-id="session.id" :html="session.note.value.notes ?? ''" :spellcheck="state.settings.spellcheck" @ready="editor = $event" @open-link="platform.openUrl"
        @update:html="session.type({ notes: $event })"
      />
      <div v-if="focused" class="app-sticky__color" @mousedown.prevent>
        <NfPopover v-model:open="colorOpen">
          <template #button="{ toggle }">
            <button type="button" :aria-label="uiText('format.color')" :title="uiText('format.color')" :aria-expanded="colorOpen" @click="toggle">A<i class="nf-ink-bar" :style="editor?.state.color ? { '--ink': `var(--ink-${editor.state.color})` } : {}" /></button>
          </template>
          <NfTextColor :model-value="editor?.state.color ?? null" @mousedown.prevent @update:model-value="colorOpen = false; editor?.setColor($event)" />
        </NfPopover>
      </div>
    </NfStickyNote>
    <Messages v-if="!sticky.minimized" />
  </template>
</template>
