<script setup lang="ts">
import { computed, ref } from "vue";
import { NfButton, NfNotice } from "@notefox/ui";
import PlanTerms from "./PlanTerms.vue";
import { buy, checkSubscription, restore, subscription } from "../app/subscription";
import { text, type AppText } from "../texts";

/** Buy and restore, the same at the first start and when the subscription is over */
const props = defineProps<{ renew?: boolean }>();

const busy = ref(false);
const message = ref<{ kind: "warning" | "danger"; title: AppText; text: AppText } | null>(null);
const price = computed(() => subscription.value?.price ?? "");
const hasTrial = computed(() => !props.renew && subscription.value?.trialAvailable === true);
const label = computed(() => text(props.renew ? "plan.renew" : hasTrial.value ? "plan.startTrial" : "plan.subscribe", { price: price.value }));

async function run(action: () => Promise<void>) {
  busy.value = true;
  message.value = null;
  await action();
  busy.value = false;
}
const purchase = () => run(async () => {
  const result = await buy();
  if (result === "failed") message.value = { kind: "danger", title: "plan.failed", text: "plan.failedText" };
  if (result === "pending") message.value = { kind: "warning", title: "plan.pending", text: "plan.pendingText" };
});
const recover = () => run(async () => {
  const result = await restore();
  if (result === "none") message.value = { kind: "warning", title: "plan.nothing", text: "plan.nothingText" };
  if (result === "unreachable") message.value = { kind: "warning", title: "plan.unreachable", text: "plan.unreachableText" };
});
</script>

<template>
  <NfNotice v-if="message" :kind="message.kind" :title="text(message.title)">{{ text(message.text) }}</NfNotice>
  <!-- Without the price of the store nothing can be sold -->
  <NfNotice v-else-if="!price" kind="warning" :title="text('plan.unreachable')">
    {{ text("plan.unreachableText") }}<template #action><NfButton variant="secondary" :disabled="busy" @click="run(checkSubscription)">{{ text("app.retry") }}</NfButton></template>
  </NfNotice>
  <NfButton v-if="price" wide :disabled="busy" @click="purchase">{{ busy ? text("plan.busy") : label }}</NfButton>
  <NfButton variant="secondary" wide :disabled="busy" @click="recover">{{ text("plan.restore") }}</NfButton>
  <PlanTerms v-if="price" :price="price" :trial="hasTrial" />
</template>
