<script setup lang="ts">
import { onMounted, ref } from "vue";
import { NfButton, NfChoiceList, NfNotice, NfSettingRow, NfSettingsGroup, uiText } from "@notefox/ui";
import AppSheet from "../../components/AppSheet.vue";
import ScreenHeader from "../../components/ScreenHeader.vue";
import { showMessage } from "../../app/messages";
import { back, open } from "../../app/navigation";
import { account, clearDevice, online, pendingCount, session, sync } from "../../app/notefox";
import { openAddress } from "../../native/browser";
import { text } from "../../texts";
import { describeError } from "../../texts/errors";

const twoFactor = ref<boolean | null>(null);
const isLinked = ref<boolean | null>(null);
const devices = ref<number | null>(null);
onMounted(async () => {
  [twoFactor.value, isLinked.value, devices.value] = await Promise.all([account.getTwoFactor(), account.isSavAccountLinked(), account.listSessions().then((list) => list?.length ?? null)]);
});

const signingOut = ref<"this" | "all" | null>(null);
const keepNotes = ref<"keep" | "remove">("keep");
const isBusy = ref(false);
const error = ref("");

async function signOut() {
  isBusy.value = true;
  error.value = "";
  // What is still here only goes to the server first, when there is a connection
  if (online.value && pendingCount.value) await sync();
  const answer = await account.signOut(signingOut.value === "all");
  isBusy.value = false;
  if (signingOut.value === "all" && !answer.ok) {
    error.value = describeError(answer.code).title;
    return;
  }
  if (keepNotes.value === "remove") await clearDevice();
  signingOut.value = null;
  back();
  showMessage({ kind: "success", title: text("signOut.done") });
}
</script>

<template>
  <ScreenHeader :title="text('account.title')" back />
  <template v-if="session">
    <NfSettingsGroup>
      <NfSettingRow icon="login" :name="text('account.username')" :value="session.username" />
      <NfSettingRow icon="info" :name="text('account.email')" :value="session.email" />
    </NfSettingsGroup>
    <NfSettingsGroup :title="text('account.access')">
      <NfSettingRow icon="edit" :name="text('account.password')" opens @open="open({ name: 'settings-page', page: 'password' }, true)" />
      <NfSettingRow
        icon="check" :name="text('account.twoFactor')" :help="text('account.twoFactorText')" :value="twoFactor === null ? '' : text(twoFactor ? 'sync.on' : 'sync.off')" opens
        @open="open({ name: 'settings-page', page: 'two-factor' }, true)"
      />
      <NfSettingRow
        v-if="isLinked !== null" icon="link" :name="text('account.savaccount')" :value="text(isLinked ? 'account.linked' : 'account.notLinked')" opens @open="openAddress('https://www.notefox.eu/my/')"
      />
      <NfSettingRow icon="phone" :name="text('account.devices')" :value="devices === null ? '' : String(devices)" opens @open="open({ name: 'settings-page', page: 'devices' }, true)" />
    </NfSettingsGroup>
    <NfSettingsGroup>
      <NfSettingRow icon="logout" :name="text('account.signOut')" :help="text('account.signOutText')" opens @open="signingOut = 'this'" />
      <NfSettingRow icon="logout" :name="text('account.signOutAll')" opens @open="signingOut = 'all'" />
    </NfSettingsGroup>
    <NfSettingsGroup><NfSettingRow icon="trash" :name="text('account.delete')" danger opens @open="open({ name: 'settings-page', page: 'delete-account' }, true)" /></NfSettingsGroup>
  </template>
  <AppSheet v-if="signingOut" :title="signingOut === 'all' ? `${text('account.signOutAll')}?` : text('signOut.title')" :busy="isBusy" @close="signingOut = null" @submit="signOut">
    <NfNotice v-if="error" kind="danger" :title="text('signOut.failed')">{{ error }}</NfNotice>
    <NfChoiceList
      v-model="keepNotes" :label="text('signOut.title')"
      :options="[{ value: 'keep', title: text('signOut.keep'), text: text('signOut.keepText') }, { value: 'remove', title: text('signOut.remove'), text: text('signOut.removeText') }]"
    />
    <NfNotice v-if="keepNotes === 'remove' && pendingCount" kind="warning" :title="text('notes.pending')">{{ text("signOut.pending", { count: pendingCount }) }}</NfNotice>
    <template #actions>
      <NfButton variant="secondary" :disabled="isBusy" @click="signingOut = null">{{ uiText("action.cancel") }}</NfButton>
      <NfButton type="submit" :disabled="isBusy">{{ text(isBusy ? "signOut.busy" : "signOut.confirm") }}</NfButton>
    </template>
  </AppSheet>
</template>
