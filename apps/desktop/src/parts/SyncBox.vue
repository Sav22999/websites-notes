<script setup lang="ts">
import type { AccountSession } from "@notefox/core";
import { NfButton, NfConnectedDevices, NfIcon, NfNotice, NfPopover, NfSettingRow, NfSettingsGroup } from "@notefox/ui";
import { computed, onBeforeUnmount, onMounted, ref, watch } from "vue";
import { useEngine } from "../app";
import ConfirmDialog from "../dialogs/ConfirmDialog.vue";
import { useMain } from "../main-state";
import { describeSync } from "../sync-view";
import { t } from "../texts";
import { useDevices } from "./devices";

/** State of the synchronisation at the bottom of the navigation, with its panel */
defineProps<{ icon?: boolean }>();
const { state, engine } = useEngine();
const main = useMain();
const open = ref(false);
const now = ref(Date.now());
const online = ref(navigator.onLine);
const setOnline = () => { online.value = navigator.onLine; };
let timer: ReturnType<typeof setInterval>;
onMounted(() => {
  timer = setInterval(() => { now.value = Date.now(); }, 30_000);
  addEventListener("online", setOnline);
  addEventListener("offline", setOnline);
});
onBeforeUnmount(() => {
  clearInterval(timer);
  removeEventListener("online", setOnline);
  removeEventListener("offline", setOnline);
});
const view = computed(() => describeSync(state, online.value, now.value));

const devices = useDevices(engine);
watch(open, (value) => { if (value && state.account && state.sync.status !== "needs-login") void devices.load(); });

function act(close: () => void) {
  if (view.value.action === "retry") return void engine.syncNow();
  close();
  if (view.value.action === "versions") main.dialog.value = { kind: "versions" };
  else if (view.value.action === "sign-in") main.dialog.value = { kind: "sign-in" };
}
const toSession = (session: AccountSession) => ({ id: session.id, current: session.current, date: session.since ?? undefined, ip: session.ip ?? undefined });
</script>

<template>
  <div class="app-sync"><NfPopover v-model:open="open">
    <template #button="{ toggle }">
      <button type="button" class="app-sync__button" :class="[icon && 'app-sync__button--icon', `app-sync--${view.kind}`]" :aria-label="`${t('sync.status')}: ${view.title}`" :title="icon ? view.title : undefined" :aria-expanded="open" @click="toggle">
        <NfIcon :name="view.icon" :size="20" :class="state.sync.status === 'syncing' && 'app-turning'" />
        <span v-if="!icon" aria-live="polite"><strong>{{ view.title }}</strong><small>{{ view.text }}</small></span>
      </button>
    </template>
    <template #default="{ close }">
      <div class="nf-popover app-sync-panel">
        <div class="app-sync-panel__head">
          <i :class="`app-sync--${view.kind}`"><NfIcon :name="view.icon" :size="24" /></i>
          <span><strong>{{ view.title }}</strong><small>{{ view.text }}</small></span>
          <NfButton v-if="view.action" @click="act(close)">{{ view.actionLabel }}</NfButton>
          <NfButton v-else-if="state.account" icon="sync" :disabled="state.sync.status === 'syncing'" @click="engine.syncNow()">{{ t("sync.now") }}</NfButton>
        </div>
        <template v-if="state.account && state.sync.status !== 'needs-login'">
          <NfConnectedDevices v-if="devices.list.value.length" :devices="devices.list.value.map(toSession)" :busy="devices.busy.value" @disconnect="devices.asking.value = $event" @disconnect-others="devices.asking.value = 'others'" />
          <NfNotice v-else-if="devices.failed.value" kind="warning" :title="t('account.devicesError')" />
        </template>
        <NfSettingsGroup>
          <NfSettingRow v-if="state.account" icon="login" :name="state.account.username || state.account.email" :help="t('account.open')" opens @open="close(); main.goTo('settings', { page: 'account' })" />
          <NfSettingRow icon="settings" :name="t('sync.data')" opens @open="close(); main.goTo('settings', { page: 'data' })" />
        </NfSettingsGroup>
      </div>
    </template>
  </NfPopover></div>
  <ConfirmDialog
    v-if="devices.asking.value" danger :title="t(devices.asking.value === 'others' ? 'account.disconnectOthersTitle' : 'account.disconnectTitle')" :text="t('account.disconnectText')"
    :action="t('account.disconnect')" @close="devices.asking.value = null" @confirm="devices.disconnect()"
  />
</template>
