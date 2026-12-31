<script setup lang="ts">
import { getNoteTags, type NoteVersion } from "@notefox/core";
import { NfButton, NfDialog, NfIconButton, NfScopeSwitch, NfTag, noteColorName, toNoteColor, uiText } from "@notefox/ui";
import type { Note } from "@notefox/core";
import { computed, ref, watch } from "vue";
import { useEngine } from "../app";
import { getNoteTitle } from "../engine/service";
import { showNoteDate } from "../notes";
import Compare from "../parts/Compare.vue";
import { t } from "../texts";

const emit = defineEmits<{ close: [] }>();
const { engine, state } = useEngine();
const versions = computed<NoteVersion[]>(() => (state.revision, state.conflicts, engine.listConflicts()));
const index = ref(0);
const view = ref<"side" | "lines">("side");
const choice = ref<"current" | "other" | "merge">("current");
const version = computed(() => versions.value[Math.min(index.value, versions.value.length - 1)]);
const current = computed<Note | null>(() => (version.value ? engine.store.get(version.value)?.note ?? null : null));
watch(version, (value) => {
  choice.value = "current";
  if (!value) emit("close");
}, { immediate: true });
const fromHere = computed(() => version.value?.origin === "this-device");
const options = computed(() => [
  { id: "current" as const, title: t("versions.current"), note: current.value!, other: version.value.note, from: t(fromHere.value ? "versions.otherDevice" : "versions.thisDevice") },
  { id: "other" as const, title: t("versions.other"), note: version.value.note, other: current.value!, from: t(fromHere.value ? "versions.thisDevice" : "versions.otherDevice") },
]);
const save = () => engine.solveConflict(version.value, choice.value);
const move = (step: number) => { index.value = (index.value + step + versions.value.length) % versions.value.length; };
</script>

<template>
  <NfDialog v-if="version && current" :width="780" :title="t('versions.title', { title: getNoteTitle(current) || uiText('note.untitled') })" @close="emit('close')" @submit="save">
    <p>{{ t("versions.text") }}</p>
    <div class="app-versions__head">
      <template v-if="versions.length > 1">
        <strong>{{ t("versions.position", { index: versions.indexOf(version) + 1, total: versions.length }) }}</strong>
        <NfIconButton icon="left" :size="16" :label="t('versions.previous')" @click="move(-1)" /><NfIconButton icon="right" :size="16" :label="t('versions.next')" @click="move(1)" />
      </template>
      <NfScopeSwitch v-model="view" :label="t('versions.view')" :options="[{ value: 'side', label: t('versions.side') }, { value: 'lines', label: t('versions.lines') }]" />
    </div>
    <div class="nf-choices app-versions" role="radiogroup" :aria-label="t('versions.title', { title: getNoteTitle(current) })">
      <label v-for="option in options" :key="option.id" class="nf-choice">
        <input v-model="choice" type="radio" name="version" :value="option.id">
        <span class="nf-choice__text">
          <strong>{{ option.title }}</strong><span>{{ option.from }} · {{ showNoteDate(option.note) }}</span>
          <Compare v-if="view === 'side'" :note="option.note" :other="option.other" side />
          <span class="app-versions__tags">
            <NfTag v-if="toNoteColor(option.note['tag-colour'])" read :color="toNoteColor(option.note['tag-colour'])!">{{ noteColorName(toNoteColor(option.note["tag-colour"])!) }}</NfTag>
            <NfTag v-if="option.note['tag-folder']" read icon="folder">{{ option.note["tag-folder"] }}</NfTag>
            <NfTag v-for="tag in getNoteTags(option.note)" :key="tag" read>{{ tag }}</NfTag>
          </span>
        </span>
      </label>
      <Compare v-if="view === 'lines'" class="app-versions__lines" :note="current" :other="version.note" />
      <label class="nf-choice app-versions__merge">
        <input v-model="choice" type="radio" name="version" value="merge">
        <span class="nf-choice__text"><strong>{{ t("versions.merge") }}</strong><span>{{ t("versions.mergeText") }}</span></span>
      </label>
    </div>
    <p class="app-small">{{ t("versions.kept") }}</p>
    <template #actions>
      <NfButton variant="secondary" @click="emit('close')">{{ uiText("action.cancel") }}</NfButton>
      <NfButton type="submit">{{ t(choice === "merge" ? "versions.join" : "versions.keep") }}</NfButton>
    </template>
  </NfDialog>
</template>
