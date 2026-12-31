<script setup lang="ts">
import { computed, ref } from "vue";
import { NfSettingRow, NfSettingsGroup } from "@notefox/ui";
import logo from "@notefox/ui/logos/logo-orange.svg";
import BuyButtons from "../components/BuyButtons.vue";
import DeleteAccountPage from "./settings/DeleteAccountPage.vue";
import { useExport } from "../app/export";
import { openLayer } from "../app/navigation";
import { allNotes, session } from "../app/notefox";
import { subscription } from "../app/subscription";
import { deviceName, formatDay, text } from "../texts";

/** The subscription is over: the notes stay here and can be taken away */
const isDeleting = ref(false);
const { isBusy, run } = useExport();
const device = deviceName();
const expired = computed(() => (subscription.value?.expires ? text("plan.expiredOn", { date: formatDay(subscription.value.expires) }) : ""));

function openDeletion() {
  isDeleting.value = true;
  // DeleteAccountPage goes back twice when it has finished: from itself and from the page of the account
  openLayer(() => { isDeleting.value = false; });
}
</script>

<template>
  <main class="m-single">
    <DeleteAccountPage v-if="isDeleting && session" />
    <template v-else>
      <img :src="logo" alt="Notefox" height="40" class="m-logo">
      <h1 class="m-page-title">{{ text("plan.expired") }}</h1>
      <p>{{ expired }} {{ allNotes.length ? text("plan.expiredNotes", { count: allNotes.length, device }) : "" }}</p>
      <BuyButtons renew />
      <div class="m-bottom">
        <NfSettingsGroup v-if="allNotes.length || session" :title="text('plan.without')">
          <NfSettingRow v-if="allNotes.length" icon="export" :name="isBusy ? text('export.busy') : text('plan.export')" :help="text('plan.exportText', { device })" opens @open="run" />
          <NfSettingRow v-if="session" icon="trash" :name="text('plan.deleteAccount')" :help="session.email" danger opens @open="openDeletion" />
        </NfSettingsGroup>
      </div>
    </template>
  </main>
</template>
