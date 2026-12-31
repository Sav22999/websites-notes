<script setup lang="ts">
import { computed } from "vue";
import { NfChoiceList, NfFormatChoice, NfSettingRow, NfSettingsGroup, NfThemeChoice, setLocale } from "@notefox/ui";
import { NOTEFOX_VERSION } from "@notefox/core";
import AccountPage from "./settings/AccountPage.vue";
import DeleteAccountPage from "./settings/DeleteAccountPage.vue";
import ExportPage from "./settings/ExportPage.vue";
import HistoryPage from "./settings/HistoryPage.vue";
import ImportPage from "./settings/ImportPage.vue";
import PasswordPage from "./settings/PasswordPage.vue";
import SafariPage from "./settings/SafariPage.vue";
import SignInPage from "./settings/SignInPage.vue";
import SyncPage from "./settings/SyncPage.vue";
import TwoFactorPage from "./settings/TwoFactorPage.vue";
import ScreenHeader from "../components/ScreenHeader.vue";
import type { SettingsPage } from "../app/navigation";
import { NOTE_FONTS, TEXT_SIZES, settings, type Settings } from "../app/settings";
import { openAddress } from "../native/browser";
import { text } from "../texts";

const props = defineProps<{ page: SettingsPage }>();

const PAGES = {
  account: AccountPage, sync: SyncPage, devices: SyncPage, "sign-in": SignInPage, "sign-up": SignInPage, password: PasswordPage, "two-factor": TwoFactorPage,
  "delete-account": DeleteAccountPage, history: HistoryPage, export: ExportPage, import: ImportPage, safari: SafariPage,
} as const;
const component = computed(() => PAGES[props.page as keyof typeof PAGES]);

/** The pages which are only a choice in a list */
const choice = computed(() => {
  switch (props.page) {
    case "font": return { key: "font", title: text("settings.font"), options: NOTE_FONTS.map((value) => ({ value, title: value })) };
    case "text-size": return { key: "textSize", title: text("settings.textSize"), options: (Object.keys(TEXT_SIZES) as Settings["textSize"][]).map((value) => ({ value, title: text(`size.${value}`) })) };
    case "language": return { key: "language", title: text("settings.language"), options: (["system", "it", "en"] as const).map((value) => ({ value, title: text(`language.${value}`) })) };
    default: return null;
  }
});
/** "auto" is the name of the common parts for the theme of the system */
const themes = computed(() => (["auto", "light", "dark"] as const).map((value) => ({ value, title: text(`theme.${value === "auto" ? "system" : value}`) })));
const theme = computed({
  get: () => (settings.theme === "system" ? "auto" : settings.theme),
  set: (value) => { settings.theme = value === "auto" ? "system" : value; },
});
function choose(value: string) {
  Object.assign(settings, { [choice.value!.key]: value });
  if (choice.value!.key === "language" && value !== "system") setLocale(value);
}
const sampleStyle = (value: string) => (props.page === "font" ? { fontFamily: `"${value}"` } : { fontSize: `${TEXT_SIZES[value as Settings["textSize"]]}px`, fontFamily: "var(--font-note)" });
const LINKS = [
  { icon: "website", name: "about.site", url: "https://www.notefox.eu" }, { icon: "code", name: "about.source", url: "https://github.com/Sav22999/websites-notes" },
  { icon: "info", name: "about.privacy", url: "https://www.notefox.eu/privacy/" }, { icon: "info", name: "about.terms", url: "https://www.notefox.eu/terms/" },
] as const;
</script>

<template>
  <component :is="component" v-if="component" :key="page" :page="page" />
  <template v-else-if="page === 'theme'">
    <ScreenHeader :title="text('settings.theme')" back />
    <NfThemeChoice v-model="theme" :label="text('settings.theme')" :options="themes" />
  </template>
  <template v-else-if="page === 'formats'">
    <ScreenHeader :title="text('settings.formats')" back />
    <NfFormatChoice v-model="settings.hiddenFormats" :without="['history', 'screenshot']" />
  </template>
  <template v-else-if="choice">
    <ScreenHeader :title="choice.title" back />
    <NfChoiceList :model-value="(settings[choice.key as keyof Settings] as string)" :label="choice.title" :options="choice.options" @update:model-value="choose">
      <template v-if="page === 'font' || page === 'text-size'" #option="{ value }"><span class="m-sample" :style="sampleStyle(value)">{{ text("font.sample") }}</span></template>
    </NfChoiceList>
  </template>
  <template v-else>
    <ScreenHeader :title="text('settings.about')" back />
    <p>{{ text("about.version", { version: NOTEFOX_VERSION }) }}<br>{{ text("about.text") }}</p>
    <NfSettingsGroup><NfSettingRow v-for="link in LINKS" :key="link.name" :icon="link.icon" :name="text(link.name)" opens @open="openAddress(link.url)" /></NfSettingsGroup>
  </template>
</template>
