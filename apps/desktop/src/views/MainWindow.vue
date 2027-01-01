<script setup lang="ts">
import { NfButton, NfEmptyState, NfIcon, NfMessageDialog, NfNavigation, uiText, type Section } from "@notefox/ui";
import { computed, nextTick, onMounted, provide, ref, watch } from "vue";
import { useEngine } from "../app";
import { SHORTCUTS, showShortcut, type CommandId } from "../commands";
import { undoOrRedo, useCommands, useWindowWidth } from "../composables";
import Dialogs from "../dialogs/Dialogs.vue";
import { TEXT_SIZES } from "../engine/settings";
import { closeMainWindow } from "../desktop";
import { createMainState, mainKey } from "../main-state";
import { useServerMessages } from "../server-messages";
import FolderList from "./FolderList.vue";
import Messages from "../parts/Messages.vue";
import NoteList from "../parts/NoteList.vue";
import NotePane from "../parts/NotePane.vue";
import SyncBox from "../parts/SyncBox.vue";
import TitleBar from "../parts/TitleBar.vue";
import UpdateBar from "../parts/UpdateBar.vue";
import SettingsMenu from "./SettingsMenu.vue";
import SettingsPage from "./SettingsPage.vue";
import SiteList from "./SiteList.vue";
import SitePage from "./SitePage.vue";
import Welcome from "./Welcome.vue";
import { t } from "../texts";
import { MESSAGES } from "../windows";
import type { NoteRef } from "@notefox/core";

const app = useEngine();
const { platform, state, notes, engine } = app;
const main = createMainState(app);
provide(mainKey, main);
const { section, folder, site, archive, session, selected, selectedItems, showsNote, dialog, folders, sites, active } = main;

const { notice, important, close: closeMessage } = useServerMessages(app);

const width = useWindowWidth();
const shape = computed(() => (width.value < 720 ? "narrow" : width.value < 1000 ? "medium" : "wide"));
const narrow = computed(() => shape.value === "narrow");
const pane = ref<InstanceType<typeof NotePane>>();
const list = ref<{ focusSearch(): void }>();
const isMac = platform.os === "mac";

const counts = computed(() => ({ notes: active.value.length, sites: sites.value.filter((group) => group.site !== "").length }));
const title = computed(() => (section.value === "folders" && folder.value ? folder.value : archive.value ? t("list.archiveTitle") : uiText(`nav.${section.value}`)));
watch(title, (text) => void platform.window.setTitle(text === uiText("nav.notes") ? "Notefox" : `${text} - Notefox`), { immediate: true });
/** In a narrow window only one of the two is there */
const showsList = computed(() => !narrow.value || !showsNote.value);
const showsPane = computed(() => !narrow.value || showsNote.value);
const showsFolders = computed(() => section.value === "folders" && folder.value === null);
const usesNotes = computed(() => section.value === "notes" || section.value === "folders");

watch(main.focusRequest, async () => {
  await nextTick();
  pane.value?.focusText();
});

function select(next: Section) {
  main.goTo(next, next === "settings" && !narrow.value ? { page: main.settingsPage.value } : {});
}
function deleteSelected() {
  if (state.settings.confirmDelete) dialog.value = { kind: "delete", items: selectedItems.value };
  else engine.store.remove(selectedItems.value);
}
function archiveSelected() {
  const items = selectedItems.value;
  selected.value = new Set();
  engine.store.setArchived(items, !archive.value);
}
function setTextSize(step: number) {
  const at = TEXT_SIZES.indexOf(state.settings.textSize);
  const textSize = step === 0 ? 1 : TEXT_SIZES[Math.min(TEXT_SIZES.length - 1, Math.max(0, at + step))];
  void notes.changeSettings({ textSize });
}

async function run(id: CommandId) {
  const welcome = !state.settings.welcomed;
  if (id === "quit") return void platform.emit("main", "quit-request");
  if (id === "close") return narrow.value && showsNote.value && !isMac ? void (showsNote.value = false) : closeMainWindow(app);
  if (id === "minimize") return void platform.window.minimize();
  if (id === "maximize") return void platform.window.toggleMaximize();
  if (id === "website") return void platform.openUrl("https://www.notefox.eu/");
  // With a dialog open, or before the first choice, the rest waits
  if (id === "undo" || id === "redo") return void (pane.value ? pane.value.run(id) : undoOrRedo(id));
  if (welcome || dialog.value) return;
  switch (id) {
    case "new-note": return main.newNote();
    case "new-sticky": {
      const note = await notes.createNote("**global", "global", {});
      return notes.openSticky(note);
    }
    case "quick-note": return void platform.emit("main", MESSAGES.openQuick);
    case "open-window": {
      const note = session.value?.ref.value;
      return note ? notes.openNoteWindow(note) : undefined;
    }
    case "import": return void (dialog.value = { kind: "import" });
    case "export": return void (dialog.value = { kind: "export", keys: selected.value.size ? Array.from(selected.value) : undefined });
    case "notes": case "sites": case "folders": case "settings": return select(id);
    case "shortcuts": return main.goTo("settings", { page: "shortcuts" });
    case "about": return main.goTo("settings", { page: "about" });
    case "sync": return void engine.syncNow();
    case "larger": return setTextSize(1);
    case "smaller": return setTextSize(-1);
    case "actual-size": return setTextSize(0);
    case "find":
      if (narrow.value) showsNote.value = false;
      await nextTick();
      return list.value?.focusSearch();
    case "delete": case "archive":
      if (selected.value.size > 0) return id === "delete" ? deleteSelected() : archiveSelected();
  }
  // Backspace with the caret in a text takes away the words before it, not the note
  if (id === "delete" && !(platform.isNative && isMac) && (document.activeElement as HTMLElement | null)?.isContentEditable) return;
  pane.value?.run(id);
}
useCommands(run);
void platform.listen(MESSAGES.beforeQuit, () => void session.value?.close());
void platform.listen<NoteRef>(MESSAGES.showNote, main.revealNote);

onMounted(main.updates.start);
onMounted(async () => {
  const [first] = main.list.value;
  if (first && !narrow.value) await main.openNote(first, false);
});
const back = () => { showsNote.value = false; };
</script>

<template>
  <div class="app-window">
    <TitleBar v-if="!isMac" :title="title" menus @command="run" />
    <Welcome v-if="!state.settings.welcomed" />
    <div v-else class="app-main" :class="`app-main--${shape}`">
      <NfNavigation
        v-if="!narrow" :shape="shape === 'wide' ? 'sidebar' : 'rail'" :current="section" :counts="counts" :folders="folders" :folder="section === 'folders' ? folder : null"
        :folders-open="state.settings.foldersOpen" :shortcut="showShortcut(SHORTCUTS['new-note'], platform.os)" @select="select" @new="main.newNote()"
        @folder="main.goTo('folders', { folder: $event })" @update:folders-open="notes.changeSettings({ foldersOpen: $event })"
      >
        <template v-if="isMac" #top><div class="app-lights" data-tauri-drag-region /></template>
        <template #bottom>
          <div class="app-nav-bottom">
            <SyncBox :icon="shape !== 'wide'" />
            <button v-if="state.account && shape === 'wide'" type="button" class="app-account" :title="t('account.open')" @click="main.goTo('settings', { page: 'account' })">
              <NfIcon name="login" :size="20" /><span>{{ state.account.username || state.account.email }}</span><NfIcon name="right" :size="16" />
            </button>
          </div>
        </template>
      </NfNavigation>

      <header v-if="narrow" class="app-narrow-bar" :class="isMac && 'app-narrow-bar--mac'" data-tauri-drag-region>
        <button v-if="showsNote || (section === 'folders' && folder)" type="button" class="app-back" @click="showsNote ? back() : main.goTo('folders')"><NfIcon name="left" :size="16" />{{ showsNote ? title : uiText("nav.folders") }}</button>
        <strong v-else data-tauri-drag-region>{{ title }}</strong>
        <div class="app-actions">
          <template v-if="!showsNote">
            <SyncBox icon /><NfButton icon="plus" @click="main.newNote()">{{ uiText("nav.new") }}</NfButton>
          </template>
        </div>
      </header>

      <template v-if="showsList">
        <SiteList v-if="section === 'sites'" ref="list" :narrow="narrow" />
        <SettingsMenu v-else-if="section === 'settings'" ref="list" :narrow="narrow" />
        <FolderList v-else-if="showsFolders" :narrow="narrow" />
        <NoteList v-else ref="list" :narrow="narrow" :notice="notice" @close-notice="notice && closeMessage(notice)" />
      </template>

      <main v-if="showsPane" class="app-main__pane">
        <SettingsPage v-if="section === 'settings'" />
        <SitePage v-else-if="section === 'sites' && site !== null" :key="site" :site="site" />
        <NfEmptyState v-else-if="main.all.value.length === 0 && !(usesNotes && session)" icon="edit" :title="t('empty.first')">
          {{ t("empty.firstText") }}
          <template #actions>
            <NfButton icon="plus" @click="main.newNote()">{{ uiText("nav.new") }}</NfButton>
            <NfButton variant="secondary" icon="import" @click="dialog = { kind: 'import' }">{{ t("command.import") }}</NfButton>
          </template>
        </NfEmptyState>
        <template v-else-if="usesNotes">
          <NfEmptyState v-if="selected.size > 1" icon="all-notes" :title="t('list.selected', { count: selected.size })">
            {{ t("list.selectedText") }}
            <template #actions>
              <div class="app-buttons">
                <NfButton variant="secondary" icon="archive" @click="archiveSelected">{{ t(archive ? "command.unarchive" : "command.archive") }}</NfButton>
                <NfButton variant="secondary" icon="export" @click="dialog = { kind: 'export', keys: Array.from(selected) }">{{ t("list.exportSelected") }}</NfButton>
                <NfButton variant="danger-soft" icon="trash" @click="deleteSelected">{{ uiText("action.delete") }}</NfButton>
              </div>
              <button type="button" class="nf-link" @click="selected = new Set()">{{ t("list.unselect") }}</button>
            </template>
          </NfEmptyState>
          <NotePane
            v-else-if="session" ref="pane" :session="session" :compact="shape !== 'wide'" :overlay="width < 1200" :query="main.searches.value" @search="main.goTo('notes'); main.filters.tags = [$event]"
            @deleted="main.setSession(null); showsNote = false" @open="main.revealNote"
          />
          <NfEmptyState v-else icon="edit" :title="t('empty.choose')">
            {{ t("empty.chooseText") }}<template #actions><NfButton icon="plus" @click="main.newNote()">{{ uiText("nav.new") }}</NfButton></template>
          </NfEmptyState>
        </template>
        <NfEmptyState v-else icon="website" :title="t('command.sites')">{{ t("empty.sitesText") }}</NfEmptyState>
      </main>

      <NfNavigation v-if="narrow && !showsNote" shape="tabs" :current="section" @select="select" />
    </div>
    <UpdateBar v-if="state.settings.welcomed" />
    <Dialogs />
    <!-- Its id is already kept: closing it only takes it away -->
    <NfMessageDialog v-if="important && !dialog" :message="important" @close="important = null" @open="platform.openUrl" />
    <Messages />
  </div>
</template>
