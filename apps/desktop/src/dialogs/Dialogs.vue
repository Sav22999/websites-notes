<script setup lang="ts">
import { computed } from "vue";
import { useEngine } from "../app";
import { getNoteTitle } from "../engine/service";
import { useMain } from "../main-state";
import { t } from "../texts";
import CodeDialog from "./CodeDialog.vue";
import ConfirmDialog from "./ConfirmDialog.vue";
import DeleteDialog from "./DeleteDialog.vue";
import ExportDialog from "./ExportDialog.vue";
import FolderDialog from "./FolderDialog.vue";
import ImportDialog from "./ImportDialog.vue";
import OtherAccountDialog from "./OtherAccountDialog.vue";
import RecentDialog from "./RecentDialog.vue";
import SignInDialog from "./SignInDialog.vue";
import SignOutDialog from "./SignOutDialog.vue";
import VersionsDialog from "./VersionsDialog.vue";

const { engine, state } = useEngine();
const main = useMain();
const { dialog } = main;
const close = () => { dialog.value = null; };
const name = computed(() => state.account?.username || state.account?.email || "");

async function removeNotes() {
  if (dialog.value?.kind !== "delete") return;
  const { items } = dialog.value;
  // What is still being written is part of the deleted notes
  await main.session.value?.save();
  engine.store.remove(items);
  main.selected.value = new Set();
  close();
}
function removeFolder() {
  if (dialog.value?.kind !== "delete-folder") return;
  engine.store.changeLabel("folder", dialog.value.name, null);
  main.goTo("folders");
  close();
}
async function removeData() {
  close();
  await main.setSession(null);
  if (state.account) await engine.signOut();
  else await engine.clearNotes();
}
</script>

<template>
  <OtherAccountDialog v-if="state.otherAccount" />
  <template v-else-if="dialog">
    <DeleteDialog v-if="dialog.kind === 'delete'" :count="dialog.items.length" :title="dialog.items[0] && getNoteTitle(dialog.items[0].note)" @close="close" @confirm="removeNotes" />
    <ExportDialog v-else-if="dialog.kind === 'export'" :keys="dialog.keys" :site="dialog.site" @close="close" />
    <ImportDialog v-else-if="dialog.kind === 'import'" @close="close" />
    <VersionsDialog v-else-if="dialog.kind === 'versions'" @close="close" />
    <RecentDialog v-else-if="dialog.kind === 'recent'" @close="close" />
    <FolderDialog v-else-if="dialog.kind === 'folder'" :name="dialog.name" @close="close" />
    <ConfirmDialog v-else-if="dialog.kind === 'delete-folder'" danger :title="t('folders.deleteTitle', { name: dialog.name })" :text="t('folders.deleteText')" :action="t('folders.delete')" @close="close" @confirm="removeFolder" />
    <SignInDialog v-else-if="dialog.kind === 'sign-in'" @close="close" />
    <SignOutDialog v-else-if="dialog.kind === 'sign-out'" @close="close" />
    <CodeDialog v-else-if="dialog.kind === 'password'" action="password" @close="close" />
    <CodeDialog v-else-if="dialog.kind === 'delete-account'" action="delete" @close="close" />
    <ConfirmDialog
      v-else-if="dialog.kind === 'delete-data'" danger :title="t('settings.deleteDataTitle')" :text="state.account ? t('settings.deleteDataSigned', { name }) : t('settings.deleteDataLocal')"
      :action="t('settings.deleteData')" @close="close" @confirm="removeData"
    />
  </template>
</template>
