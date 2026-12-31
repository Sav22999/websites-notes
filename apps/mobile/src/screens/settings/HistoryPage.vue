<script setup lang="ts">
import { onMounted, ref } from "vue";
import { NfButton, NfEmptyState, NfIcon, NfNotice, NfProgress, formatNoteDate } from "@notefox/ui";
import { applyBackup, parseServerSnapshot, parseSnapshotDate, planImport } from "@notefox/core";
import ScreenHeader from "../../components/ScreenHeader.vue";
import { showMessage } from "../../app/messages";
import { account, store } from "../../app/notefox";
import { text } from "../../texts";

/** Snapshots kept by the account. One of them is joined to the notes of now, it never replaces them */
const entries = ref<{ id: number; date: string }[] | null>(null);
const isFailed = ref(false);
const busy = ref<number | null>(null);
onMounted(async () => {
  entries.value = await account.listHistory();
  isFailed.value = entries.value === null;
});

async function restore(id: number) {
  busy.value = id;
  const { ok, data } = await account.readHistory(id);
  const snapshot = ok ? parseServerSnapshot(data?.data)?.snapshot : null;
  if (snapshot?.websites) {
    await applyBackup(store, undefined, planImport(store, snapshot), new Map(), "merge");
    showMessage({ kind: "success", title: text("sync.historyDone") });
  } else showMessage({ kind: "danger", title: text("sync.historyFailed") });
  busy.value = null;
}
</script>

<template>
  <ScreenHeader :title="text('sync.history')" back />
  <p>{{ text("sync.historyText") }}</p>
  <NfNotice v-if="isFailed" kind="warning" :title="text('error.network')">{{ text("error.networkText") }}</NfNotice>
  <NfProgress v-else-if="!entries" :label="text('plan.busy')" />
  <NfEmptyState v-else-if="!entries.length" icon="clock" :title="text('sync.historyEmpty')" class="m-empty" />
  <div v-else class="nf-rows">
    <div v-for="entry in entries" :key="entry.id" class="nf-row">
      <NfIcon name="clock" :size="20" /><span>{{ formatNoteDate(new Date(parseSnapshotDate(entry.date))) }}</span>
      <NfButton variant="secondary" :disabled="busy !== null" @click="restore(entry.id)">{{ text("sync.historyRestore") }}</NfButton>
    </div>
  </div>
</template>
