<script setup lang="ts">
import { computed, ref } from "vue";
import { NfButton, NfChoiceList, NfEmptyState, formatNoteDate } from "@notefox/ui";
import { getNoteText, mergeTwoNotes, parseSnapshotDate, type NoteRef, type NoteVersion } from "@notefox/core";
import ScreenHeader from "../components/ScreenHeader.vue";
import { markDifferences } from "../app/difference";
import { showMessage } from "../app/messages";
import { back } from "../app/navigation";
import { allNotes, markConflictSeen, store } from "../app/notefox";
import { text, thisDevice } from "../texts";

/** The version in use and the ones put aside: the user can take one back or join it to the note */
const props = defineProps<{ note: NoteRef }>();

const current = store.get(props.note);
const versions = computed(() => {
  void allNotes.value;
  return store.versions(props.note);
});
const isConflict = versions.value[0]?.reason === "conflict";
const chosen = ref("current");
const title = current?.note.title || (current ? getNoteText(current.note).split("\n", 1)[0] : "");
const date = (value?: string) => formatNoteDate(new Date(parseSnapshotDate(value)));

function describe(version: NoteVersion): string {
  if (version.reason === "replaced") return text("version.replaced");
  return version.origin === "this-device" ? thisDevice() : version.origin === "other-device" ? text("conflict.other") : text("version.conflict");
}
const options = computed(() => [
  { value: "current", title: isConflict && versions.value[0].origin !== "other-device" ? text("conflict.other") : thisDevice(), text: text("conflict.inUse", { date: date(current?.note["last-update"]) }) },
  ...versions.value.map((version, index) => ({ value: String(index), title: describe(version), text: date(version.note["last-update"]) })),
]);

function getText(value: string) {
  const { note } = value === "current" ? current! : versions.value[Number(value)];
  const other = value === "current" ? versions.value[0]?.note : current!.note;
  return markDifferences(getNoteText(note), other ? getNoteText(other) : "");
}

function finish(message: string) {
  store.versions(props.note).filter(({ reason }) => reason === "conflict").forEach(markConflictSeen);
  showMessage({ kind: "success", title: message });
  back();
}
function keep() {
  if (chosen.value === "current") {
    versions.value.filter(({ reason }) => reason === "conflict").forEach(markConflictSeen);
    back();
    return;
  }
  const version = versions.value[Number(chosen.value)];
  markConflictSeen(version);
  store.restoreVersion(version);
  finish(text("conflict.done"));
}
function merge() {
  const version = versions.value[chosen.value === "current" ? 0 : Number(chosen.value)];
  const item = store.get(props.note)!;
  const { title: joinedTitle, notes } = mergeTwoNotes(item.note, version.note);
  markConflictSeen(version);
  store.update(props.note, { title: joinedTitle, notes });
  finish(text("conflict.merged"));
}
</script>

<template>
  <ScreenHeader back />
  <NfEmptyState v-if="!current || !versions.length" icon="clock" :title="text('note.gone')" class="m-empty">{{ text("note.versionsText") }}</NfEmptyState>
  <template v-else>
    <h1 class="m-page-title">{{ isConflict ? text("conflict.title", { title }) : text("note.versions") }}</h1>
    <p>{{ isConflict ? text("conflict.text") : text("note.versionsText") }}</p>
    <NfChoiceList v-model="chosen" :label="text('note.versions')" :options="options">
      <template #option="{ value }"><p class="m-version"><template v-for="(part, index) in getText(value)" :key="index"><mark v-if="part.changed">{{ part.text }}</mark><template v-else>{{ part.text }}</template></template></p></template>
    </NfChoiceList>
    <div class="m-bottom">
      <NfButton wide @click="keep">{{ text("conflict.keep") }}</NfButton>
      <NfButton variant="secondary" wide @click="merge">{{ text("conflict.merge") }}</NfButton>
    </div>
  </template>
</template>
