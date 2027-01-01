<script setup lang="ts">
import { NfButton, NfIcon } from "@notefox/ui";
import { useApp } from "../app";
import { useMain } from "../main-state";
import { t } from "../texts";

const { platform } = useApp();
const { state, install, putOff } = useMain().updates;
</script>

<template>
  <!-- Under everything else, so that it never covers the notes -->
  <div v-if="(state.status === 'ready' && !state.isPutOff) || state.status === 'installing'" class="app-update" role="status">
    <NfIcon name="sync" :size="22" />
    <p><strong>{{ t("update.ready", { version: state.version ?? "" }) }}</strong>{{ t(platform.os === "linux" ? "update.readyText.linux" : "update.readyText") }}</p>
    <div>
      <NfButton v-if="state.status === 'ready'" variant="secondary" @click="putOff">{{ t("update.later") }}</NfButton>
      <NfButton :disabled="state.status === 'installing'" @click="install">{{ t(state.status === "installing" ? "update.installing" : "update.restart") }}</NfButton>
    </div>
  </div>
</template>
