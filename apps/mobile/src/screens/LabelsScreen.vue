<script setup lang="ts">
import { computed, ref } from "vue";
import { NfIcon, NfIconButton, NfSettingsGroup, uiText } from "@notefox/ui";
import type { LabelKind } from "@notefox/core";
import LabelDialog from "../components/LabelDialog.vue";
import ScreenHeader from "../components/ScreenHeader.vue";
import { ask } from "../app/messages";
import { allNotes, store } from "../app/notefox";
import { text } from "../texts";

/** Names of the folders and of the labels: add, rename, delete */
const editing = ref<{ kind: LabelKind; name?: string } | null>(null);
const groups = computed(() => {
  void allNotes.value;
  return [
    { kind: "folder" as const, title: uiText("nav.folders"), icon: "folder", add: text("folders.new"), labels: store.labels("folder") },
    { kind: "tag" as const, title: text("tags.title"), icon: "tag", add: text("tags.new"), labels: store.labels("tag") },
  ];
});

function remove(kind: LabelKind, name: string) {
  ask({
    title: text(kind === "tag" ? "labels.deleteTag" : "labels.deleteFolder", { name }), text: text("labels.deleteText"), confirm: uiText("action.delete"), danger: true,
    run: () => store.changeLabel(kind, name, null),
  });
}
</script>

<template>
  <ScreenHeader :title="text('labels.title')" back />
  <NfSettingsGroup v-for="group in groups" :key="group.kind" :title="group.title">
    <div v-for="label in group.labels" :key="label.name" class="nf-row">
      <NfIcon :name="group.icon" :size="20" /><span>{{ label.name }}<small>{{ text("notes.count", { count: label.count }) }}</small></span>
      <NfIconButton icon="edit" :label="`${text('labels.rename')} ${label.name}`" @click="editing = { kind: group.kind, name: label.name }" />
      <NfIconButton icon="trash" :label="`${uiText('action.delete')} ${label.name}`" @click="remove(group.kind, label.name)" />
    </div>
    <button type="button" class="nf-row" @click="editing = { kind: group.kind }"><NfIcon name="plus" :size="20" /><span>{{ group.add }}</span></button>
  </NfSettingsGroup>
  <LabelDialog v-if="editing" :kind="editing.kind" :name="editing.name" @close="editing = null" />
</template>
