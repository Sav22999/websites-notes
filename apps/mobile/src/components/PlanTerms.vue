<script setup lang="ts">
import { openAddress } from "../native/browser";
import { isAndroid } from "../native/platform";
import { text } from "../texts";

/** What the stores ask to write next to a subscription */
defineProps<{ price: string; trial?: boolean }>();
</script>

<template>
  <p class="m-terms">{{ text(trial ? (isAndroid ? "plan.trialTermsAndroid" : "plan.trialTermsIos") : isAndroid ? "plan.termsAndroid" : "plan.termsIos", { price }) }}</p>
  <p class="m-terms m-terms__links">
    <button type="button" class="nf-link" @click="openAddress('https://www.notefox.eu/terms/')">{{ text("plan.terms") }}</button>
    <button type="button" class="nf-link" @click="openAddress('https://www.notefox.eu/privacy/')">{{ text("plan.privacy") }}</button>
  </p>
</template>
