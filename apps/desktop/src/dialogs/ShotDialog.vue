<script setup lang="ts">
import type { Screenshot } from "@notefox/core";
import { NfButton, NfDialog, formatNoteDate, uiText } from "@notefox/ui";
import { parseSnapshotDate } from "@notefox/core";
import { ref } from "vue";
import { useApp } from "../app";
import { shotName } from "../parts/screenshots";
import Shot from "../parts/Shot.vue";
import { t } from "../texts";

const props = defineProps<{ shot: Screenshot }>();
const emit = defineEmits<{ close: []; delete: [] }>();
const { platform } = useApp();
const deleting = ref(false);
const date = formatNoteDate(parseSnapshotDate(props.shot.created) || null);
</script>

<template>
  <NfDialog
    :width="deleting ? 440 : 780" :title="deleting ? t('shots.deleteTitle') : shotName(shot)" :back="deleting" @back="deleting = false" @close="emit('close')"
    @submit="deleting ? emit('delete') : emit('close')"
  >
    <p>{{ deleting ? t("shots.deleteText") : date }}</p>
    <div v-if="!deleting" class="app-shot-large"><Shot :id="shot.id" :alt="shotName(shot)" /></div>
    <template #actions>
      <template v-if="deleting">
        <NfButton variant="secondary" @click="deleting = false">{{ uiText("action.cancel") }}</NfButton>
        <NfButton type="submit" variant="danger" icon="trash">{{ uiText("action.delete") }}</NfButton>
      </template>
      <template v-else>
        <NfButton variant="danger-soft" class="nf-first" icon="trash" @click="deleting = true">{{ uiText("action.delete") }}</NfButton>
        <NfButton v-if="shot.page" variant="secondary" icon="external-link" @click="platform.openUrl(shot.page)">{{ t("shots.page") }}</NfButton>
        <NfButton type="submit">{{ uiText("action.close") }}</NfButton>
      </template>
    </template>
  </NfDialog>
</template>
