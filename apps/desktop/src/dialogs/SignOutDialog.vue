<script setup lang="ts">
import { NfButton, NfDialog, NfNotice, NfProgress, uiText } from "@notefox/ui";
import { computed, ref } from "vue";
import { useEngine } from "../app";
import { t } from "../texts";

const emit = defineEmits<{ close: [] }>();
const { engine, state } = useEngine();
const busy = ref(false);
const pending = ref(engine.store.countPending());
const name = computed(() => state.account?.username || state.account?.email || "");
async function sync() {
  busy.value = true;
  await engine.syncNow();
  pending.value = engine.store.countPending();
  busy.value = false;
}
async function signOut() {
  busy.value = true;
  await engine.signOut();
  emit("close");
}
</script>

<template>
  <NfDialog :width="520" :title="t('account.signOutTitle', { name })" :busy="busy" @close="emit('close')" @submit="signOut">
    <p>{{ t("account.signOutText") }}</p>
    <NfNotice v-if="pending" kind="warning" :title="t('account.signOutPending', { count: pending })">
      <template #action><NfButton variant="secondary" :disabled="busy" @click="sync">{{ t("account.syncFirst") }}</NfButton></template>
    </NfNotice>
    <NfProgress v-if="busy" :label="t('sync.syncing')" />
    <template #actions>
      <NfButton variant="secondary" :disabled="busy" @click="emit('close')">{{ uiText("action.cancel") }}</NfButton>
      <NfButton type="submit" :variant="pending ? 'danger' : 'primary'" icon="logout" :disabled="busy">{{ t("account.signOutConfirm") }}</NfButton>
    </template>
  </NfDialog>
</template>
