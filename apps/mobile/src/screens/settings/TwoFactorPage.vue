<script setup lang="ts">
import { onMounted, ref } from "vue";
import { NfNotice, NfProgress } from "@notefox/ui";
import CodeForm from "../../components/CodeForm.vue";
import ScreenHeader from "../../components/ScreenHeader.vue";
import { showMessage } from "../../app/messages";
import { back } from "../../app/navigation";
import { account } from "../../app/notefox";
import { text } from "../../texts";

const isOn = ref<boolean | null>(null);
const isFailed = ref(false);
onMounted(async () => {
  isOn.value = await account.getTwoFactor();
  isFailed.value = isOn.value === null;
});
function finish() {
  back();
  showMessage({ kind: "success", title: text(isOn.value ? "twoFactor.isOff" : "twoFactor.isOn") });
}
</script>

<template>
  <ScreenHeader :title="text('account.twoFactor')" back />
  <NfNotice v-if="isFailed" kind="warning" :title="text('error.network')">{{ text("error.networkText") }}</NfNotice>
  <NfProgress v-else-if="isOn === null" :label="text('plan.busy')" />
  <template v-else>
    <NfNotice :kind="isOn ? 'success' : 'info'" :title="text(isOn ? 'twoFactor.isOn' : 'twoFactor.isOff')">{{ text("twoFactor.onText") }}</NfNotice>
    <p v-if="isOn">{{ text("twoFactor.offText") }}</p>
    <CodeForm
      :key="String(isOn)" :password-label="text('twoFactor.password')" :confirm="text(isOn ? 'twoFactor.off' : 'twoFactor.on')" :danger="isOn"
      :request="(password) => (isOn ? account.requestTwoFactorOff(password) : account.enableTwoFactor(password))"
      :verify="isOn ? (password, _, code) => account.confirmTwoFactorOff(password, code) : undefined" @done="finish"
    />
  </template>
</template>
