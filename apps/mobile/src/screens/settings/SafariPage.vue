<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref } from "vue";
import { NfButton, NfNotice } from "@notefox/ui";
import ScreenHeader from "../../components/ScreenHeader.vue";
import { isNative } from "../../native/platform";
import { native } from "../../native/plugin";
import { text } from "../../texts";

const enabled = ref<boolean | null>(null);
async function check() {
  if (isNative) enabled.value = (await native.getSafariExtension().catch(() => ({ enabled: null }))).enabled;
}
onMounted(() => {
  void check();
  document.addEventListener("visibilitychange", check);
});
onBeforeUnmount(() => document.removeEventListener("visibilitychange", check));
</script>

<template>
  <ScreenHeader :title="text('safari.title')" back />
  <p>{{ text("safari.text") }}</p>
  <NfNotice v-if="enabled !== null" :kind="enabled ? 'success' : 'info'" :title="text(enabled ? 'safari.on' : 'safari.off')" />
  <ol class="nf-panel m-steps">
    <li><strong>{{ text("safari.1") }}</strong>{{ text("safari.1text") }}</li>
    <li><strong>{{ text("safari.2") }}</strong>{{ text("safari.2text") }}</li>
    <li><strong>{{ text("safari.3") }}</strong>{{ text("safari.3text") }}</li>
  </ol>
  <div class="m-bottom"><NfButton wide @click="native.openSystemSettings()">{{ text("safari.open") }}</NfButton></div>
</template>
