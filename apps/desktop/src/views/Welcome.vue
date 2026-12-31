<script setup lang="ts">
import { NfIcon } from "@notefox/ui";
import lockupDark from "@notefox/ui/logos/notefox-lockup-dark.svg";
import lockup from "@notefox/ui/logos/logo-orange.svg";
import { onBeforeUnmount, onMounted } from "vue";
import { useEngine } from "../app";
import SignInFlow from "../parts/SignInFlow.vue";
import { useMain } from "../main-state";
import { t } from "../texts";

const { platform, notes } = useEngine();
const main = useMain();
const done = () => void notes.changeSettings({ welcomed: true });
async function importFile() {
  await notes.changeSettings({ welcomed: true });
  main.dialog.value = { kind: "import" };
}
/** "<b>words</b>" of the translated sentence */
const parts = () => t("welcome.sentence").split(/<\/?b>/).map((text, index) => ({ text, bold: index % 2 === 1 }));
const POINTS = [
  { icon: "website", title: "welcome.sameNotes", text: "welcome.sameNotesText" },
  { icon: "sticky-open", title: "welcome.stickies", text: "welcome.stickiesText" },
  { icon: "login", title: "welcome.encrypted", text: "welcome.encryptedText" },
] as const;
const onDrag = (event: DragEvent) => event.preventDefault();
onMounted(() => addEventListener("dragstart", onDrag));
onBeforeUnmount(() => removeEventListener("dragstart", onDrag));
</script>

<template>
  <div class="app-welcome">
    <section data-tauri-drag-region>
      <div v-if="platform.os === 'mac'" class="app-lights" data-tauri-drag-region />
      <picture class="app-welcome__logo"><img class="app-on-light" :src="lockup" alt="Notefox"><img class="app-on-dark" :src="lockupDark" alt="Notefox"></picture>
      <h1><component :is="part.bold ? 'b' : 'span'" v-for="(part, index) in parts()" :key="index">{{ part.text }}</component></h1>
      <ul><li v-for="point in POINTS" :key="point.title"><NfIcon :name="point.icon" :size="22" /><div><strong>{{ t(point.title) }}</strong><span>{{ t(point.text) }}</span></div></li></ul>
    </section>
    <main>
      <SignInFlow later @done="done" @later="done" />
      <p>{{ t("welcome.haveFile") }} <button type="button" class="nf-link" @click="importFile">{{ t("command.import") }}</button></p>
    </main>
  </div>
</template>
