<script setup lang="ts">
import { computed } from "vue";
import { NfButton, NfNotice } from "@notefox/ui";
import { getNoteText } from "@notefox/core";
import { conflicts, online, pendingCount, saveFailed, session, store, syncState } from "../app/notefox";
import { open } from "../app/navigation";
import { text } from "../texts";

/** One notice above the notes, only when there is something to say */
const conflict = computed(() => {
  const version = conflicts.value[0];
  const item = version && store.get(version);
  return item ? { ref: { url: item.url, id: item.id }, title: item.note.title || getNoteText(item.note).split("\n", 1)[0] } : null;
});
</script>

<template>
  <NfNotice v-if="saveFailed" kind="danger" :title="text('app.saveFailed')">{{ text("app.saveFailedText") }}</NfNotice>
  <NfNotice v-else-if="syncState.status === 'needs-login'" kind="danger" icon="login" :title="text('sync.expired')">
    {{ text("sync.expiredText") }}
    <template #action><NfButton variant="secondary" @click="open({ name: 'settings-page', page: 'sign-in' }, true)">{{ text("sync.signIn") }}</NfButton></template>
  </NfNotice>
  <NfNotice v-else-if="syncState.status === 'too-large'" kind="warning" :title="text('sync.tooLarge')">{{ text("sync.tooLargeText") }}</NfNotice>
  <NfNotice v-else-if="conflict" icon="all-notes" :title="text('conflict.notice')">
    {{ text("conflict.noticeText", { title: conflict.title }) }}
    <template #action><NfButton variant="secondary" @click="open({ name: 'conflict', note: conflict.ref })">{{ text("conflict.see") }}</NfButton></template>
  </NfNotice>
  <NfNotice v-else-if="session && !online" icon="offline" :title="text('sync.offline')">
    {{ pendingCount ? text("sync.pending", { count: pendingCount }) : text("sync.offlineText") }}
  </NfNotice>
</template>
