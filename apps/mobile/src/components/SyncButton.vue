<script setup lang="ts">
import { computed } from "vue";
import { NfIconButton } from "@notefox/ui";
import { online, pendingCount, session, sync, syncState } from "../app/notefox";
import { open } from "../app/navigation";
import { text } from "../texts";

/** Synchronises. The number says how many notes are waiting; when something needs the user it opens its page */
const needsUser = computed(() => ["needs-login", "too-large", "failed"].includes(syncState.value.status));
const isOffline = computed(() => !online.value || syncState.value.status === "offline");
const icon = computed(() => (needsUser.value ? "sync-error" : isOffline.value ? "offline" : "sync"));
const waiting = computed(() => (isOffline.value && session.value ? pendingCount.value : 0));

function press() {
  if (needsUser.value || isOffline.value || !session.value) open({ name: "settings-page", page: session.value || needsUser.value ? "sync" : "sign-in" }, true);
  else void sync();
}
</script>

<template>
  <span class="m-sync" :class="{ 'm-sync--running': syncState.status === 'syncing' }">
    <NfIconButton :icon="icon" filled :label="text('sync.now')" @click="press" />
    <span v-if="waiting" class="m-badge">{{ waiting }}</span>
  </span>
</template>
