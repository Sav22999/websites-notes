<script setup lang="ts">
import { computed } from "vue";
import { NfIcon } from "@notefox/ui";
import logo from "@notefox/ui/logos/logo-orange.svg";
import BuyButtons from "../components/BuyButtons.vue";
import { subscription } from "../app/subscription";
import { isAndroid } from "../native/platform";
import { formatDay, text } from "../texts";

const DAY = 24 * 60 * 60 * 1000;
const hasTrial = computed(() => subscription.value?.trialAvailable === true);
const price = computed(() => subscription.value?.price);
const points = computed(() => [
  ...(hasTrial.value
    ? [
        { icon: "check", title: text("plan.today"), text: text("plan.todayText") },
        { icon: "clock", title: text("plan.charge", { date: formatDay(Date.now() + 7 * DAY) }), text: text("plan.chargeText", { date: formatDay(Date.now() + 6 * DAY) }) },
      ]
    : []),
  { icon: "phone", title: text("plan.one"), text: text(isAndroid ? "plan.oneTextAndroid" : "plan.oneTextIos") },
]);
</script>

<template>
  <main class="m-single">
    <img :src="logo" alt="Notefox" height="40" class="m-logo">
    <h1 class="m-page-title">{{ text(hasTrial ? "plan.trialTitle" : "plan.title") }}</h1>
    <!-- The yearly price is always larger than the trial -->
    <p v-if="price" class="m-price"><span v-if="hasTrial">{{ text("plan.trial") }}</span><strong>{{ price }}</strong> {{ text("plan.year") }}</p>
    <p v-if="price && !hasTrial">{{ text("plan.used") }}</p>
    <ul class="m-points"><li v-for="point in points" :key="point.title"><NfIcon :name="point.icon" :size="24" /><span><strong>{{ point.title }}</strong>{{ point.text }}</span></li></ul>
    <p class="nf-panel m-small"><strong>{{ text("plan.account") }}</strong><br>{{ text(isAndroid ? "plan.accountTextAndroid" : "plan.accountTextIos") }}</p>
    <div class="m-bottom"><BuyButtons /></div>
  </main>
</template>
