<script setup lang="ts">
import { NfButton } from "@notefox/ui";
import ScreenHeader from "../../components/ScreenHeader.vue";
import { useExport } from "../../app/export";
import { allNotes } from "../../app/notefox";
import { text } from "../../texts";

const { isBusy, run } = useExport();
</script>

<template>
  <ScreenHeader :title="text('export.title')" back />
  <p>{{ text("export.text") }}</p>
  <NfButton wide icon="export" :disabled="isBusy" @click="run">{{ isBusy ? text("export.busy") : `${text("export.run")} (${text("notes.count", { count: allNotes.length })})` }}</NfButton>
</template>
