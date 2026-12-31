<script setup lang="ts">
import { computed, onMounted, ref } from "vue";
import { NfButton, NfIcon, NfNotice, NfProgress } from "@notefox/ui";
import { getNoteScreenshots } from "@notefox/core";
import { open } from "../app/navigation";
import { allNotes, imageProgress, notes, session, sync } from "../app/notefox";
import { text } from "../texts";

/** After the sign-in: the notes arrive all together, the screenshots one by one while the app is already usable */
const props = defineProps<{ before: string[] }>();
const emit = defineEmits<{ enter: [] }>();

const state = ref<"running" | "done" | "failed">("running");
async function run() {
  state.value = "running";
  const { status } = await sync();
  state.value = status === "synced" ? "done" : "failed";
}
onMounted(run);

// The same number as the list which opens next: without the archive
const added = computed(() => notes.value.filter(({ key }) => props.before.includes(key)).length);
const downloaded = computed(() => notes.value.length - added.value);
const images = computed(() => allNotes.value.reduce((total, { note }) => total + getNoteScreenshots(note).length, 0));
const isEmpty = computed(() => state.value === "done" && allNotes.value.length === 0);
const title = computed(() => text(state.value === "running" ? "download.title" : state.value === "failed" ? "download.failedTitle" : isEmpty.value ? "download.emptyTitle" : "download.doneTitle"));
const count = (key: "download.fromAccount" | "download.added", value: number) => text(key, { count: value });

function writeFirst() {
  emit("enter");
  open({ name: "new-note" });
}
</script>

<template>
  <h1 class="m-page-title">{{ title }}</h1>
  <template v-if="state === 'running'">
    <p>{{ text("download.as", { name: session?.username || session?.email || "" }) }}</p>
    <div class="nf-panel"><NfProgress :label="text('sync.spaceNotes')" /></div>
  </template>
  <template v-else-if="state === 'failed'">
    <p>{{ text("download.failedText") }}</p>
  </template>
  <template v-else-if="isEmpty">
    <p>{{ text("download.emptyText", { email: session?.email ?? "" }) }}</p>
  </template>
  <template v-else>
    <p>{{ text(added && downloaded ? "download.mergedText" : "download.doneText") }}</p>
    <ul class="nf-panel m-numbers">
      <li v-if="downloaded"><NfIcon name="all-notes" :size="24" /><strong>{{ downloaded }}</strong>{{ count("download.fromAccount", downloaded) }}</li>
      <li v-if="added"><NfIcon name="phone" :size="24" /><strong>{{ added }}</strong>{{ count("download.added", added) }}</li>
      <li v-if="images"><NfIcon name="camera" :size="24" /><strong>{{ images }}</strong>{{ text("download.images") }}</li>
    </ul>
    <NfProgress v-if="imageProgress && imageProgress.done < imageProgress.total" :label="text('sync.images')" :value="imageProgress.done" :max="imageProgress.total" :note="text('download.imagesText')" />
  </template>
  <div class="m-bottom">
    <template v-if="state === 'failed'">
      <NfButton wide @click="emit('enter')">{{ text("download.enter") }}</NfButton>
      <NfButton variant="secondary" wide @click="run">{{ text("download.retry") }}</NfButton>
    </template>
    <template v-else-if="isEmpty">
      <NfButton wide @click="writeFirst">{{ text("download.first") }}</NfButton>
      <NfButton variant="secondary" wide @click="emit('enter')">{{ text("download.enter") }}</NfButton>
    </template>
    <NfButton v-else-if="state === 'done'" wide @click="emit('enter')">{{ notes.length ? text("download.go", { count: notes.length }) : text("download.enter") }}</NfButton>
  </div>
</template>
