<script setup lang="ts">
import { NfButton, NfChoiceList, NfDialog, NfNotice, NfProgress, NfSelect, uiText } from "@notefox/ui";
import { computed, ref } from "vue";
import { useEngine } from "../app";
import { useMain } from "../main-state";
import { notify } from "../notify";
import { t } from "../texts";

const props = defineProps<{ keys?: string[]; site?: string }>();
const emit = defineEmits<{ close: [] }>();
const { platform, engine } = useEngine();
const { folders, active, archivedCount, all } = useMain();
type Scope = "all" | "folder" | "selection";
const scope = ref<Scope>(props.keys?.length ? "selection" : "all");
const folder = ref(folders.value[0]?.name ?? "");
const busy = ref(false);
const failed = ref(false);
const copied = ref(false);

const options = computed(() => [
  { value: "all" as Scope, title: t("export.all"), text: t("export.allText", { notes: t("list.count", { count: active.value.length }), archived: t("export.archived", { count: archivedCount.value }) }) },
  { value: "folder" as Scope, title: t("export.folder"), text: t(folders.value.length ? "export.folderText" : "export.noFolders"), disabled: folders.value.length === 0 },
  {
    value: "selection" as Scope, title: props.site ? `${t("export.site")}: ${props.site}` : t("export.selection"),
    text: props.keys?.length ? t("list.count", { count: props.keys.length }) : t("export.none"), disabled: !props.keys?.length,
  },
]);
const keys = computed(() => (scope.value === "all" ? null
  : scope.value === "folder" ? all.value.filter((item) => item.note["tag-folder"] === folder.value).map(({ key }) => key) : props.keys ?? []));

async function during(task: () => Promise<void>) {
  busy.value = true;
  failed.value = false;
  try {
    await task();
  } catch (error) {
    console.error("[export]", error);
    failed.value = true;
  } finally {
    busy.value = false;
  }
}
const save = () => during(async () => {
  const name = await engine.exportNotes(keys.value);
  if (name === null) return;
  notify(t("export.done"), t("export.doneText", { name }));
  emit("close");
});
const copy = () => during(async () => {
  await platform.writeClipboard(await engine.buildBackup(keys.value));
  copied.value = true;
});
</script>

<template>
  <NfDialog :title="t('export.title')" :busy="busy" @close="emit('close')" @submit="save">
    <NfChoiceList v-model="scope" :label="t('export.title')" :options="options">
      <template #option="{ value }">
        <NfSelect v-if="value === 'folder' && scope === 'folder'" v-model="folder" class="app-select--wide" :label="t('note.folder')" :options="folders.map(({ name, count }) => ({ value: name, label: `${name} (${count})` }))" />
      </template>
    </NfChoiceList>
    <p class="app-small">{{ t("export.note") }}</p>
    <NfNotice v-if="failed" kind="danger" :title="t('export.error')">{{ t("export.errorText") }}</NfNotice>
    <NfProgress v-if="busy" :label="t('export.busy')" />
    <template #actions>
      <NfButton variant="plain" class="nf-first" :icon="copied ? 'check' : 'copy'" :disabled="busy" @click="copy">{{ t(copied ? "export.copied" : "export.copy") }}</NfButton>
      <NfButton variant="secondary" :disabled="busy" @click="emit('close')">{{ uiText("action.cancel") }}</NfButton>
      <NfButton type="submit" icon="export" :disabled="busy">{{ t("export.submit") }}</NfButton>
    </template>
  </NfDialog>
</template>
