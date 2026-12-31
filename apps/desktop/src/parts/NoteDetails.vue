<script setup lang="ts">
import { getNoteScreenshots, getNoteTags, type Screenshot } from "@notefox/core";
import { NfButton, NfIcon, NfIconButton, NfMenu, NfNoteColor, NfPopover, NfTag, noteColorName, noteColorStyle, toNoteColor, uiText } from "@notefox/ui";
import { computed } from "vue";
import { useApp } from "../app";
import type { Place } from "../engine/place";
import type { NoteSession } from "../note-session";
import { showNoteDate } from "../notes";
import { t } from "../texts";
import FolderChoice from "./FolderChoice.vue";
import PlaceEditor from "./PlaceEditor.vue";
import Popup from "./Popup.vue";
import { shotName, shotSources } from "./screenshots";
import Shot from "./Shot.vue";
import TagInput from "./TagInput.vue";

/** `actions`: in a narrow window Archive and Delete are here */
const props = defineProps<{ session: NoteSession; actions?: boolean }>();
const emit = defineEmits<{
  move: [place: Place]; "open-page": []; "copy-link": []; "open-shot": [shot: Screenshot]; "remove-shot": [shot: Screenshot]; attach: [source: string]; archive: []; delete: [];
}>();
const app = useApp();
const note = computed(() => props.session.note.value);
const color = computed(() => toNoteColor(note.value["tag-colour"]));
const folder = computed(() => note.value["tag-folder"] ?? "");
const tags = computed(() => getNoteTags(note.value));
const shots = computed(() => getNoteScreenshots(note.value));
const isDraft = computed(() => props.session.isDraft.value);
</script>

<template>
  <aside class="app-details nf-panel" :aria-label="t('note.details')">
    <h2>{{ t("note.where") }}</h2>
    <PlaceEditor :key="session.id" :place="session.place" :confirm="!isDraft" @change="emit('move', $event)" />
    <div v-if="session.place.kind !== 'global'" class="app-details__row">
      <NfButton icon="external-link" @click="emit('open-page')">{{ t("note.openPage") }}</NfButton>
      <NfButton variant="secondary" icon="copy" @click="emit('copy-link')">{{ t("note.copyLink") }}</NfButton>
    </div>

    <h2>{{ t("note.color") }}</h2>
    <Popup :title="t('note.colorTitle')">
      <template #button="{ toggle, open }">
        <button type="button" class="app-pick" :aria-expanded="open" @click="toggle"><i class="nf-swatch" :class="!color && 'nf-swatch--none'" :style="noteColorStyle(color)" /><span>{{ color ? noteColorName(color) : uiText("color.none") }}</span><NfIcon name="down" :size="16" /></button>
      </template>
      <template #default="{ close }"><NfNoteColor :model-value="color" @update:model-value="session.change({ 'tag-colour': $event ?? 'none' }); close()" /></template>
    </Popup>

    <h2>{{ t("note.folder") }}</h2>
    <Popup>
      <template #button="{ toggle, open }">
        <button type="button" class="app-pick" :aria-expanded="open" @click="toggle"><NfIcon name="folder" :size="18" /><span>{{ folder || t("note.noFolder") }}</span><NfIcon name="down" :size="16" /></button>
      </template>
      <template #default="{ close }"><FolderChoice :model-value="folder" @update:model-value="session.change({ 'tag-folder': $event }); close()" /></template>
    </Popup>

    <h2>{{ t("note.tags") }}</h2>
    <div class="app-tags">
      <NfTag v-for="tag in tags" :key="tag" :removable="tag" @remove="session.change({ 'tags-text': tags.filter((item) => item !== tag) })">{{ tag }}</NfTag>
      <TagInput :tags="tags" @add="session.change({ 'tags-text': [...tags, $event] })" @remove-last="session.change({ 'tags-text': tags.slice(0, -1) })" />
    </div>

    <h2>{{ t("shots.title") }}</h2>
    <div v-for="shot in shots" :key="shot.id" class="app-shot-row">
      <button type="button" class="app-shot" :title="t('shots.open')" @click="emit('open-shot', shot)"><Shot :id="shot.id" :alt="shotName(shot)" /></button>
      <div>
        <strong>{{ shotName(shot) }}</strong>
        <small><NfIcon v-if="shot.anchor" name="link" :size="14" />{{ t(shot.anchor ? "shots.linked" : "shots.notLinked") }}</small>
        <button type="button" class="nf-link" @click="emit('open-shot', shot)">{{ t("shots.open") }}</button>
      </div>
      <NfIconButton icon="trash" :label="t('shots.delete')" @click="emit('remove-shot', shot)" />
    </div>
    <NfPopover>
      <template #button="{ toggle }"><NfButton variant="secondary" icon="camera" wide @click="toggle">{{ t("shots.attachLong") }}</NfButton></template>
      <template #default="{ close }"><NfMenu :items="shotSources(app)" :label="t('shots.attachLong')" @select="close(); emit('attach', $event)" /></template>
    </NfPopover>

    <div v-if="actions && !isDraft" class="app-details__row">
      <NfButton variant="secondary" icon="archive" @click="emit('archive')">{{ t(session.archived.value ? "command.unarchive" : "command.archive") }}</NfButton>
      <NfButton variant="danger-soft" icon="trash" @click="emit('delete')">{{ uiText("action.delete") }}</NfButton>
    </div>
    <p v-if="!isDraft" class="app-details__date">{{ t("note.lastUpdate", { date: showNoteDate(note) }) }}</p>
  </aside>
</template>
