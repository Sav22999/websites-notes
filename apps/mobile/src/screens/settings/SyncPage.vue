<script setup lang="ts">
import { computed, onMounted, ref } from "vue";
import { NfButton, NfConnectedDevices, NfNotice, NfProgress, NfSettingRow, NfSettingsGroup, formatNoteDate, type ConnectedDevice } from "@notefox/ui";
import { API_MAX_DATA_SIZE } from "@notefox/core";
import ScreenHeader from "../../components/ScreenHeader.vue";
import { showMessage } from "../../app/messages";
import { open } from "../../app/navigation";
import { account, allNotes, imageProgress, online, pendingCount, screenshotSpaceFull, session, store, sync, syncState } from "../../app/notefox";
import { formatSize, text, thisDevice } from "../../texts";
import { describeError } from "../../texts/errors";

const devices = ref<ConnectedDevice[] | null>(null);
const hasHistory = ref(false);
const space = ref<{ used: number; quota: number } | null>(null);
const busyDevice = ref<string>();
const notesSize = computed(() => {
  void allNotes.value;
  return new TextEncoder().encode(JSON.stringify(store.buildSnapshot())).length;
});

async function load() {
  if (!session.value) return;
  const [sessions, services, used] = await Promise.all([account.listSessions(), account.getServices(), account.getScreenshotSpace()]);
  if (sessions) devices.value = sessions.map(({ id, current, since, ip }) => ({ id, current, date: since ?? undefined, ip: ip ?? undefined }));
  hasHistory.value = services?.history ?? false;
  space.value = used;
}
onMounted(load);

async function disconnect(ids: string[], busy: string) {
  busyDevice.value = busy;
  for (const id of ids) {
    const answer = await account.revokeSession(id);
    if (!answer.ok) showMessage({ kind: "danger", ...toMessage(answer.code) });
  }
  await load();
  busyDevice.value = undefined;
}
const toMessage = (code: number) => {
  const { title, help } = describeError(code);
  return { title, text: help };
};
const others = () => devices.value?.filter(({ current }) => !current).map(({ id }) => id) ?? [];

const notice = computed((): { kind: "info" | "success" | "warning" | "danger"; icon?: string; title: string; text: string } => {
  const { status, code, lastSync } = syncState.value;
  if (status === "needs-login") return { kind: "danger", icon: "login", title: text("sync.expired"), text: text("sync.expiredText") };
  if (!session.value) return { kind: "info", icon: "phone", title: text("sync.localOnly"), text: text("sync.localOnlyText") };
  if (status === "syncing") return { kind: "info", icon: "sync", title: text("sync.syncing"), text: imageProgress.value ? `${text("sync.images")}: ${imageProgress.value.done}/${imageProgress.value.total}` : "" };
  if (!online.value) return { kind: "info", icon: "offline", title: text("sync.offline"), text: pendingCount.value ? text("sync.pending", { count: pendingCount.value }) : text("sync.offlineText") };
  if (status === "offline") return { kind: "warning", icon: "sync-error", title: text("sync.unreachable"), text: text("sync.unreachableText") };
  if (status === "waiting") return { kind: "warning", icon: "clock", title: text("sync.waiting"), text: text("sync.waitingText") };
  if (status === "too-large") return { kind: "warning", title: text("sync.tooLarge"), text: text("sync.tooLargeText") };
  if (status === "failed") return { kind: "danger", icon: "sync-error", title: text("sync.failed"), text: text("sync.failedText", { code: code ?? 0 }) };
  if (!lastSync) return { kind: "info", icon: "sync", title: text("sync.never"), text: "" };
  return { kind: "success", title: text("sync.synced"), text: text("sync.last", { date: formatNoteDate(lastSync) }) };
});
</script>

<template>
  <ScreenHeader :title="text('sync.title')" back />
  <NfNotice :kind="notice.kind" :icon="notice.icon" :title="notice.title">{{ notice.text }}</NfNotice>
  <NfButton v-if="session" wide icon="sync" :disabled="syncState.status === 'syncing'" @click="sync">{{ text("sync.now") }}</NfButton>
  <NfButton v-else wide icon="login" @click="open({ name: 'settings-page', page: 'sign-in' }, true)">{{ text("sync.signIn") }}</NfButton>
  <NfNotice v-if="screenshotSpaceFull" kind="warning" :title="text('sync.imagesFull')">{{ text("sync.imagesFullText") }}</NfNotice>
  <template v-if="session">
    <section class="nf-group">
      <h2>{{ text("sync.space") }}</h2>
      <div class="nf-panel m-space">
        <div v-for="part in [{ name: text('sync.spaceNotes'), used: notesSize, max: API_MAX_DATA_SIZE }, ...(space ? [{ name: text('sync.spaceImages'), used: space.used, max: space.quota }] : [])]" :key="part.name" class="nf-progress">
          <span>{{ part.name }}<b>{{ text("sync.spaceOf", { used: formatSize(part.used), max: formatSize(part.max) }) }}</b></span>
          <progress :value="part.used" :max="part.max" :aria-label="part.name" />
        </div>
      </div>
    </section>
    <NfConnectedDevices v-if="devices" :devices="devices" :this-device="thisDevice()" icon="phone" :busy="busyDevice" @disconnect="disconnect([$event], $event)" @disconnect-others="disconnect(others(), 'others')" />
    <NfProgress v-else-if="online" :label="text('account.devices')" />
    <NfSettingsGroup v-if="hasHistory"><NfSettingRow icon="clock" :name="text('sync.history')" opens @open="open({ name: 'settings-page', page: 'history' }, true)" /></NfSettingsGroup>
  </template>
</template>
