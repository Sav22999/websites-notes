<script setup lang="ts">
import { parseSnapshotDate, type NoteVersion } from "@notefox/core";
import { NfButton, NfDialog, formatNoteDate, noteColorStyle, uiText } from "@notefox/ui";
import { computed } from "vue";
import { useEngine } from "../app";
import { getNoteTitle } from "../engine/service";
import { t, type AppText } from "../texts";

const emit = defineEmits<{ close: [] }>();
const { engine, state } = useEngine();
const versions = computed(() => (state.revision, [...engine.store.versions()].sort((a, b) => b.at.localeCompare(a.at))));
const REASONS: Record<NoteVersion["reason"], AppText> = { conflict: "recent.conflict", removed: "recent.removed", replaced: "recent.replaced" };
</script>

<template>
  <NfDialog :title="t('recent.title')" @close="emit('close')" @submit="emit('close')">
    <p>{{ t(versions.length ? "recent.text" : "recent.none") }}</p>
    <div v-if="versions.length" class="nf-choices">
      <div v-for="version in versions" :key="`${version.url}${version.id}${version.at}`" class="app-conflict" :style="noteColorStyle(version.note['tag-colour'])">
        <span><strong>{{ getNoteTitle(version.note) || uiText("note.untitled") }}</strong><small>{{ t(REASONS[version.reason]) }} · {{ formatNoteDate(parseSnapshotDate(version.at)) }}</small></span>
        <NfButton variant="secondary" @click="engine.store.restoreVersion(version)">{{ t("recent.restore") }}</NfButton>
      </div>
    </div>
    <template #actions><NfButton type="submit">{{ uiText("action.close") }}</NfButton></template>
  </NfDialog>
</template>
