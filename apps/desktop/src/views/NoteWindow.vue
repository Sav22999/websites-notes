<script setup lang="ts">
/** A note in its own window */
import { getNoteText } from "@notefox/core";
import { NfIconButton, uiText } from "@notefox/ui";
import { computed, onMounted, ref, shallowRef, watch } from "vue";
import { useApp } from "../app";
import type { CommandId } from "../commands";
import { useCommands, useWindowWidth } from "../composables";
import { NoteSession } from "../note-session";
import Messages from "../parts/Messages.vue";
import NotePane from "../parts/NotePane.vue";
import TitleBar from "../parts/TitleBar.vue";
import { t } from "../texts";
import { MESSAGES } from "../windows";

const { platform, notes, state } = useApp();
const session = shallowRef<NoteSession | null>(null);
const pane = ref<InstanceType<typeof NotePane>>();
const width = useWindowWidth();
const isMac = platform.os === "mac";
const title = computed(() => {
  const note = session.value?.note.value;
  return note?.title || (note && getNoteText(note).split("\n", 1)[0].slice(0, 80)) || uiText("note.untitled");
});
watch(title, (text) => void platform.window.setTitle(text), { immediate: true });

onMounted(async () => {
  const { params } = platform;
  session.value = await NoteSession.open(notes, { url: params.get("url") ?? "", id: params.get("id") ?? "" });
  if (!session.value) await platform.window.close();
});
watch(() => state.revision, async () => {
  await session.value?.reload();
  if (session.value?.missing.value) await platform.window.close();
});
async function close() {
  await session.value?.close();
  await platform.window.close();
}
platform.window.onClose(async () => {
  await session.value?.close();
  return true;
});
void platform.listen(MESSAGES.beforeQuit, () => void session.value?.save());
async function open(note: { url: string; id: string }) {
  const next = await NoteSession.open(notes, note);
  if (!next) return;
  const previous = session.value;
  session.value = next;
  await previous?.close();
}

function run(id: CommandId) {
  if (id === "close") void close();
  else if (id === "minimize") void platform.window.minimize();
  else if (id === "maximize") void platform.window.toggleMaximize();
  else if (!pane.value?.run(id)) void notes.showMain(id);
}
useCommands(run);
</script>

<template>
  <div class="app-window app-window--note">
    <TitleBar v-if="!isMac" :title="title" @command="run" />
    <header class="app-note-bar" :class="isMac && 'app-note-bar--mac'" data-tauri-drag-region>
      <strong v-if="isMac" data-tauri-drag-region>{{ title }}</strong>
      <div class="app-actions">
        <NfIconButton icon="sticky-open" :label="t('note.sticky')" @click="run('sticky')" />
        <NfIconButton icon="archive" :label="t(session?.archived.value ? 'command.unarchive' : 'command.archive')" :active="session?.archived.value" @click="run('archive')" />
        <NfIconButton icon="trash" :label="uiText('action.delete')" @click="run('delete')" />
        <NfIconButton icon="panel" :label="t('note.details')" :active="pane?.detailsOpen" @click="run('details')" />
      </div>
    </header>
    <NotePane v-if="session" ref="pane" alone :session="session" :compact="width < 760" @deleted="platform.window.close()" @open="open" />
    <Messages />
  </div>
</template>
