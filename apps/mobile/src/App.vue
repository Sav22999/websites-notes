<script setup lang="ts">
import { computed, ref, watch } from "vue";
import { NfButton, NfEmptyState, NfMessageDialog, NfNavigation, NfNotice, uiText } from "@notefox/ui";
import { getNoteFolder } from "@notefox/core";
import logo from "@notefox/ui/logos/logo-orange.svg";
import AppSheet from "./components/AppSheet.vue";
import SyncButton from "./components/SyncButton.vue";
import FirstRunScreen from "./screens/FirstRunScreen.vue";
import FoldersScreen from "./screens/FoldersScreen.vue";
import LabelsScreen from "./screens/LabelsScreen.vue";
import LockedScreen from "./screens/LockedScreen.vue";
import NewNoteScreen from "./screens/NewNoteScreen.vue";
import NoteScreen from "./screens/NoteScreen.vue";
import NotesScreen from "./screens/NotesScreen.vue";
import PlanScreen from "./screens/PlanScreen.vue";
import SettingsPageScreen from "./screens/SettingsPageScreen.vue";
import SettingsScreen from "./screens/SettingsScreen.vue";
import SitesScreen from "./screens/SitesScreen.vue";
import SiteScreen from "./screens/SiteScreen.vue";
import TutorialScreen from "./screens/TutorialScreen.vue";
import VersionsScreen from "./screens/VersionsScreen.vue";
import { columns, navigationShape } from "./app/layout";
import { hideMessage, message, question } from "./app/messages";
import { detailPage, isFirstDetail, listPage, open, openLayer, page, section, selectSection, type Page } from "./app/navigation";
import { allNotes, notes, session, store } from "./app/notefox";
import { importantMessage } from "./app/server-messages";
import { settings } from "./app/settings";
import { startUp, startState } from "./app/start";
import { isExpired, isUnlocked } from "./app/subscription";
import { isTutorialOpen } from "./app/tutorial";
import { openAddress } from "./native/browser";
import { isAndroid } from "./native/platform";
import { text } from "./texts";

void startUp();

const isPhone = computed(() => columns.value === 1);
const isReady = computed(() => startState.value === "ready");
/** With three columns the list and the open note are both on the screen */
const shownList = computed(() => (columns.value === 3 || !detailPage.value ? listPage.value : null));
/** Without the archived notes, as in Cartelle */
const folders = computed(() => {
  void allNotes.value;
  const names = isReady.value ? store.labels("folder").map(({ name }) => name) : [];
  return names.map((name) => ({ name, count: notes.value.filter(({ note }) => getNoteFolder(note) === name).length }));
});
const counts = computed(() => ({
  notes: notes.value.length, sites: new Set(notes.value.filter(({ site }) => site).map(({ site }) => site)).size, folders: folders.value.length,
}));
const listKey = computed(() => JSON.stringify(shownList.value));
const detailKey = computed(() => {
  const detail = detailPage.value;
  // The editor stays when another note is opened next to the list, so its last change is saved
  return detail?.name === "note" ? "note" : JSON.stringify(detail);
});

function writeNote() {
  const current: Page = listPage.value;
  const from = current.name === "folder" ? { folder: current.folder } : current.name === "tag" ? { tag: current.tag }
    : current.name === "site" ? { address: notes.value.find(({ site }) => site === current.site)?.url.match(/^[^:]+:\/\/[^/]+/)?.[0] } : undefined;
  open({ name: "new-note", from });
}

const list = ref<HTMLElement>();
/** Going back to a list finds it where it was */
const positions = new Map<string, number>();
watch(listKey, (next, previous) => {
  if (list.value && previous) positions.set(previous, list.value.scrollTop);
}, { flush: "pre" });
watch(listKey, (next) => { if (list.value) list.value.scrollTop = positions.get(next) ?? 0; }, { flush: "post" });

let releaseMessage: (() => void) | undefined;
watch(importantMessage, (message) => {
  releaseMessage?.();
  releaseMessage = message ? openLayer(() => { importantMessage.value = null; }) : undefined;
});

function confirm() {
  const { run } = question.value!;
  question.value = null;
  run();
}
</script>

<template>
  <div class="m-app" :class="[`m-app--${columns}`, isAndroid ? 'm-app--android' : 'm-app--ios']">
    <main v-if="startState === 'loading'" class="m-splash"><img :src="logo" alt="Notefox" height="56"></main>
    <main v-else-if="startState === 'failed'" class="m-single">
      <NfEmptyState icon="warning" :title="text('app.startFailed')" class="m-empty">{{ text("app.startFailedText") }}<template #actions><NfButton @click="startUp">{{ text("app.retry") }}</NfButton></template></NfEmptyState>
    </main>
    <FirstRunScreen v-else-if="!settings.started" />
    <LockedScreen v-else-if="!isUnlocked && isExpired" />
    <PlanScreen v-else-if="!isUnlocked" />
    <TutorialScreen v-else-if="isTutorialOpen" @done="isTutorialOpen = false" />
    <template v-else>
      <NfNavigation
        v-if="!isPhone" v-model:folders-open="settings.foldersOpen" class="m-side" :shape="navigationShape" :current="section" :counts="counts"
        :folders="folders" :folder="listPage.name === 'folder' ? listPage.folder : null"
        @select="selectSection" @new="writeNote" @folder="selectSection('folders'); open({ name: 'folder', folder: $event })"
      >
        <template v-if="navigationShape === 'sidebar'" #top><img :src="logo" alt="Notefox" height="44" class="m-side__logo"></template>
        <template v-if="navigationShape === 'sidebar'" #bottom>
          <div class="m-side__account">
            <button v-if="session" type="button" @click="selectSection('settings'); open({ name: 'settings-page', page: 'account' })"><strong>{{ session.username }}</strong><small>{{ session.email }}</small></button>
            <button v-else type="button" @click="selectSection('settings'); open({ name: 'settings-page', page: 'sign-in' })"><strong>{{ text("settings.signIn") }}</strong></button>
            <SyncButton />
          </div>
        </template>
      </NfNavigation>
      <main v-if="shownList" ref="list" class="m-list" :key="columns">
        <div :key="listKey" class="m-list__content">
          <NotesScreen v-if="shownList.name === 'notes'" kind="all" />
          <NotesScreen v-else-if="shownList.name === 'folder'" kind="folder" :name="shownList.folder" />
          <NotesScreen v-else-if="shownList.name === 'tag'" kind="tag" :name="shownList.tag" />
          <NotesScreen v-else-if="shownList.name === 'archive'" kind="archive" />
          <SitesScreen v-else-if="shownList.name === 'sites'" />
          <SiteScreen v-else-if="shownList.name === 'site'" :site="shownList.site" />
          <SiteScreen v-else-if="shownList.name === 'globals'" site="" />
          <FoldersScreen v-else-if="shownList.name === 'folders'" />
          <LabelsScreen v-else-if="shownList.name === 'labels'" />
          <SettingsScreen v-else-if="shownList.name === 'settings'" />
        </div>
      </main>
      <section v-if="detailPage" :key="detailKey" class="m-detail" :class="{ 'm-detail--first': isFirstDetail }">
        <NoteScreen v-if="detailPage.name === 'note'" :note="detailPage.note" />
        <NewNoteScreen v-else-if="detailPage.name === 'new-note'" :from="detailPage.from" />
        <div v-else class="m-list__content m-detail__content">
          <VersionsScreen v-if="detailPage.name === 'conflict'" :note="detailPage.note" />
          <SettingsPageScreen v-else-if="detailPage.name === 'settings-page'" :page="detailPage.page" />
        </div>
      </section>
      <section v-else-if="columns === 3" class="m-detail">
        <NfEmptyState v-if="section !== 'settings'" icon="all-notes" :title="text('notes.choose')" class="m-empty m-empty--center">{{ text("notes.chooseText") }}</NfEmptyState>
      </section>
      <div v-if="isPhone && !detailPage" class="m-tabs">
        <NfNavigation shape="tabs" :current="section" @select="selectSection" />
        <button v-if="page.name !== 'settings'" type="button" class="nf-button m-new" :aria-label="uiText('nav.new')" @click="writeNote"><svg viewBox="0 0 24 24" width="28" height="28" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" aria-hidden="true"><path d="M12 5v14M5 12h14" /></svg></button>
      </div>
    </template>
    <div v-if="message" class="m-message" aria-live="polite">
      <NfNotice :kind="message.kind" :title="message.title">
        {{ message.text }}
        <template v-if="message.action" #action><NfButton variant="secondary" @click="message.action.run(); hideMessage()">{{ message.action.label }}</NfButton></template>
      </NfNotice>
    </div>
    <NfMessageDialog v-if="importantMessage" :message="importantMessage" @open="openAddress" @close="importantMessage = null" />
    <AppSheet v-if="question" :title="question.title" :width="440" @close="question = null" @submit="confirm">
      <p>{{ question.text }}</p>
      <template #actions>
        <NfButton variant="secondary" @click="question = null">{{ uiText("action.cancel") }}</NfButton>
        <NfButton type="submit" :variant="question.danger ? 'danger' : 'primary'">{{ question.confirm }}</NfButton>
      </template>
    </AppSheet>
  </div>
</template>
