<script setup lang="ts">
import { computed, ref } from "vue";
import ScreenHeader from "../../components/ScreenHeader.vue";
import SignInFlow from "../../components/SignInFlow.vue";
import DownloadPanel from "../../components/DownloadPanel.vue";
import { selectSection, type SettingsPage } from "../../app/navigation";
import { allNotes, syncState } from "../../app/notefox";
import { text } from "../../texts";

const props = defineProps<{ page: SettingsPage }>();

const isDone = ref(false);
// The ones which are here before the sign-in: after it they are together with the ones of the account
const before = allNotes.value.map(({ key }) => key);
const isSessionOver = computed(() => syncState.value.status === "needs-login");
</script>

<template>
  <template v-if="!isDone">
    <ScreenHeader back />
    <p v-if="isSessionOver" class="m-hint">{{ text("signIn.sessionOver") }}</p>
    <SignInFlow :start="props.page === 'sign-up' ? 'signup' : 'login'" :has-notes="before.length > 0" @done="isDone = true" />
  </template>
  <DownloadPanel v-else :before="before" @enter="selectSection('notes')" />
</template>
