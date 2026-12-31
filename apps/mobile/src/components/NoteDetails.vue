<script setup lang="ts">
import { computed, onBeforeUnmount, ref } from "vue";
import { NfIcon, NfNoteColor, noteColorName, toNoteColor, uiText } from "@notefox/ui";
import { getNoteFolder, getNoteTags, type NoteItem } from "@notefox/core";
import AppSheet from "./AppSheet.vue";
import FolderPicker from "./FolderPicker.vue";
import TagEditor from "./TagEditor.vue";
import { store } from "../app/notefox";
import { text } from "../texts";

const props = defineProps<{ item: NoteItem }>();
const emit = defineEmits<{ close: []; address: []; archive: []; remove: []; share: []; versions: [] }>();

const tagEditor = ref<InstanceType<typeof TagEditor>>();
const isChoosingFolder = ref(false);
const note = computed(() => ({ url: props.item.url, id: props.item.id }));
const color = computed(() => toNoteColor(props.item.note["tag-colour"]));
const versions = computed(() => store.versions(props.item).length);

onBeforeUnmount(() => tagEditor.value?.finish());
function leave(event: "address" | "archive" | "remove" | "share" | "versions") {
  tagEditor.value?.finish();
  emit("close");
  emit(event as "address");
}
</script>

<template>
  <AppSheet :title="text('note.more')" @close="$emit('close')">
    <section class="m-filter">
      <h3>{{ text("note.color") }}<span>{{ color ? noteColorName(color) : uiText("color.none") }}</span></h3>
      <NfNoteColor class="m-color-dots" :model-value="color" @update:model-value="store.update(note, { 'tag-colour': $event ?? 'none' })" />
    </section>
    <section class="m-filter">
      <h3>{{ text("tags.title") }}</h3>
      <TagEditor ref="tagEditor" :model-value="getNoteTags(item.note)" @update:model-value="store.update(note, { 'tags-text': $event })" />
    </section>
    <div class="nf-rows">
      <button type="button" class="nf-row" @click="isChoosingFolder = true">
        <NfIcon name="folder" :size="20" /><span>{{ text("note.folder") }}</span><em>{{ getNoteFolder(item.note) || text("note.noFolder") }}</em><NfIcon name="right" :size="16" />
      </button>
      <button type="button" class="nf-row" @click="leave('address')">
        <NfIcon :name="item.kind === 'global' ? 'all-notes' : item.kind === 'page' ? 'page' : 'website'" :size="20" /><span>{{ text("note.address") }}</span>
        <em>{{ uiText(`scope.${item.kind === "subdomain" ? "domain" : item.kind}`) }}</em><NfIcon name="right" :size="16" />
      </button>
      <button v-if="versions" type="button" class="nf-row" @click="leave('versions')">
        <NfIcon name="clock" :size="20" /><span>{{ text("note.versions") }}</span><em>{{ versions }}</em><NfIcon name="right" :size="16" />
      </button>
    </div>
    <div class="nf-rows">
      <button type="button" class="nf-row" @click="leave('share')"><NfIcon name="export" :size="20" /><span>{{ text("note.share") }}</span></button>
      <button type="button" class="nf-row" @click="leave('archive')"><NfIcon name="archive" :size="20" /><span>{{ text(item.archived ? "note.unarchive" : "note.archive") }}</span></button>
      <button type="button" class="nf-row nf-row--danger" @click="leave('remove')"><NfIcon name="trash" :size="20" /><span>{{ text("note.delete") }}</span></button>
    </div>
  </AppSheet>
  <FolderPicker v-if="isChoosingFolder" :model-value="getNoteFolder(item.note)" @close="isChoosingFolder = false" @update:model-value="store.update(note, { 'tag-folder': $event })" />
</template>
