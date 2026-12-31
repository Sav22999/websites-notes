<script setup lang="ts">
/** macOS does not let Notefox capture the screen: why it is needed, where to allow it, and how to do without */
import { NfButton, NfDialog, uiText } from "@notefox/ui";
import { useApp } from "../app";
import { t } from "../texts";

const emit = defineEmits<{ close: [] }>();
const { platform } = useApp();
</script>

<template>
  <NfDialog :title="t('capture.title')" @close="emit('close')" @submit="platform.capture?.openSettings()">
    <p>{{ t("capture.text") }}</p>
    <ol class="app-steps"><li>{{ t("capture.open") }}</li><li>{{ t("capture.allow") }}</li><li>{{ t("capture.restart") }}</li></ol>
    <p>{{ t("capture.without", { paste: t("shots.paste") }) }}</p>
    <template #actions>
      <NfButton variant="secondary" @click="emit('close')">{{ uiText("action.close") }}</NfButton>
      <NfButton type="submit" autofocus>{{ t("capture.settings") }}</NfButton>
    </template>
  </NfDialog>
</template>
