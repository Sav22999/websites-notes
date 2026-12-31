<script setup lang="ts">
import { ref, watch } from "vue";
import { NfButton } from "@notefox/ui";
import logo from "@notefox/ui/logos/logo-orange.svg";
import DownloadPanel from "../components/DownloadPanel.vue";
import SignInFlow from "../components/SignInFlow.vue";
import PlanScreen from "./PlanScreen.vue";
import TutorialScreen from "./TutorialScreen.vue";
import { allNotes, session } from "../app/notefox";
import { savAccountResult } from "../app/savaccount";
import { settings } from "../app/settings";
import { isUnlocked } from "../app/subscription";
import { deviceName, text } from "../texts";

/** Tutorial, subscription, account (optional), notes of the account. Who already has a subscription skips it */
const step = ref<"tutorial" | "plan" | "account" | "download">("tutorial");
const before = allNotes.value.map(({ key }) => key);

function goOn() {
  step.value = isUnlocked.value ? (session.value ? "download" : "account") : "plan";
}
const finish = () => { settings.started = true; };
watch(isUnlocked, (unlocked) => { if (unlocked && step.value === "plan") goOn(); });
// Back from the browser after the system had closed the app: the first steps were already done
watch(savAccountResult, (result) => { if (result && step.value === "tutorial") goOn(); }, { immediate: true });
</script>

<template>
  <TutorialScreen v-if="step === 'tutorial'" @done="goOn" />
  <PlanScreen v-else-if="step === 'plan'" />
  <main v-else class="m-single">
    <img :src="logo" alt="Notefox" height="40" class="m-logo">
    <DownloadPanel v-if="step === 'download'" :before="before" @enter="finish" />
    <template v-else>
      <SignInFlow @done="step = 'download'" />
      <div class="m-bottom m-later">
        <NfButton variant="plain" @click="finish">{{ text("first.later") }}</NfButton>
        <p class="m-terms">{{ text("first.laterText", { device: deviceName() }) }}</p>
      </div>
    </template>
  </main>
</template>
