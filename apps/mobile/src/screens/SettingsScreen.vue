<script setup lang="ts">
import { computed, onMounted, ref } from "vue";
import { NfEmptyState, NfSearchBar, NfSettingRow, NfSettingsGroup, formatNoteDate, uiText } from "@notefox/ui";
import { foldText } from "@notefox/core";
import ScreenHeader from "../components/ScreenHeader.vue";
import SyncButton from "../components/SyncButton.vue";
import { columns } from "../app/layout";
import { open, type SettingsPage } from "../app/navigation";
import { online, session, syncState } from "../app/notefox";
import { settings } from "../app/settings";
import { manageSubscription, subscription } from "../app/subscription";
import { showTutorial } from "../app/tutorial";
import { openAddress } from "../native/browser";
import { isAndroid, isNative } from "../native/platform";
import { native } from "../native/plugin";
import { formatDay, text } from "../texts";

interface Row { icon: string; name: string; help?: string; value?: string; press: () => void }

const query = ref("");
const safari = ref<boolean | null>(null);
onMounted(async () => {
  if (isNative && !isAndroid) safari.value = (await native.getSafariExtension().catch(() => ({ enabled: null }))).enabled;
});

const go = (page: SettingsPage) => () => open({ name: "settings-page", page });
const plan = computed(() => {
  const state = subscription.value;
  if (!state?.active || !state.expires) return text(state?.active ? "sync.on" : "plan.stateNone");
  return text(state.inTrial ? "plan.stateTrial" : state.willRenew ? "plan.stateActive" : "plan.stateEnding", { date: formatDay(state.expires, "short") });
});
const syncValue = computed(() => {
  if (!session.value && syncState.value.status !== "needs-login") return text("sync.off");
  if (!online.value) return text("sync.offline");
  if (["needs-login", "failed", "too-large"].includes(syncState.value.status)) return text("sync.stopped");
  return text("sync.on");
});

const groups = computed<{ title?: string; rows: Row[] }[]>(() => [
  {
    rows: [
      session.value
        ? { icon: "logout", name: session.value.username || session.value.email, help: session.value.email, press: go("account") }
        : { icon: "login", name: text("settings.signIn"), help: text("settings.signInText"), press: go("sign-in") },
    ],
  },
  {
    rows: [
      { icon: "clock", name: text("settings.subscription"), help: plan.value, press: () => void manageSubscription() },
      { icon: "sync", name: text("sync.title"), value: syncValue.value, help: session.value && syncState.value.lastSync ? text("sync.lastShort", { date: formatNoteDate(syncState.value.lastSync) }) : undefined, press: go("sync") },
      isAndroid
        ? { icon: "website", name: text("settings.firefox"), help: text("settings.firefoxText"), press: () => openAddress("https://addons.mozilla.org/firefox/addon/websites-notes/") }
        : { icon: "website", name: text("settings.safari"), value: text(safari.value === null ? "settings.safariUnknown" : safari.value ? "settings.safariOn" : "settings.safariOff"), press: go("safari") },
    ],
  },
  {
    title: text("settings.look"),
    rows: [
      { icon: "theme", name: text("settings.theme"), value: text(`theme.${settings.theme}`), press: go("theme") },
      { icon: "italic", name: text("settings.font"), value: settings.font, press: go("font") },
      { icon: "heading", name: text("settings.textSize"), value: text(`size.${settings.textSize}`), press: go("text-size") },
      { icon: "bold", name: text("settings.formats"), press: go("formats") },
      { icon: "website", name: text("settings.language"), value: text(`language.${settings.language}`), press: go("language") },
    ],
  },
  {
    title: text("settings.data"),
    rows: [
      { icon: "export", name: text("settings.export"), press: go("export") },
      { icon: "import", name: text("settings.import"), press: go("import") },
    ],
  },
  {
    title: text("settings.general"),
    rows: [
      { icon: "info", name: text("settings.tutorial"), press: showTutorial },
      { icon: "info", name: text("settings.about"), press: go("about") },
    ],
  },
]);
const found = computed(() => {
  const words = foldText(query.value.trim());
  return groups.value.map((group) => ({ ...group, rows: group.rows.filter((row) => foldText(`${row.name} ${row.help ?? ""}`).includes(words)) })).filter(({ rows }) => rows.length);
});
</script>

<template>
  <ScreenHeader :title="uiText('nav.settings')"><template #actions><SyncButton v-if="columns === 1" /></template></ScreenHeader>
  <div class="m-sticky"><NfSearchBar v-model="query" :placeholder="text('settings.search')" :label="text('settings.search')" /></div>
  <NfSettingsGroup v-for="(group, index) in found" :key="group.title ?? index" :title="group.title">
    <NfSettingRow v-for="row in group.rows" :key="row.name" :icon="row.icon" :name="row.name" :help="row.help" :value="row.value" opens @open="row.press" />
  </NfSettingsGroup>
  <NfEmptyState v-if="!found.length" icon="search" :title="text('settings.notFound')" class="m-empty">{{ text("notes.notFoundText") }}</NfEmptyState>
</template>
