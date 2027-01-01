<script setup lang="ts">
import { foldText } from "@notefox/core";
import { NfIcon, NfSearchBar } from "@notefox/ui";
import { computed, ref } from "vue";
import { useApp } from "../app";
import { SHORTCUTS, showShortcut } from "../commands";
import { useMain } from "../main-state";
import { PAGE_ICONS, SETTINGS_PAGES, type SettingsPage } from "../settings-pages";
import { t, type AppText } from "../texts";

defineProps<{ narrow?: boolean }>();
const { platform } = useApp();
const main = useMain();
const query = ref("");
const search = ref<InstanceType<typeof NfSearchBar>>();
defineExpose({ focusSearch: () => search.value?.focus() });
/** What can be found in each page */
const CONTENT: Record<SettingsPage, AppText[]> = {
  general: ["settings.autostart", platform.os === "mac" ? "settings.tray.mac" : "settings.tray", platform.os === "mac" ? "settings.trayIcon.mac" : "settings.trayIcon", "settings.quickShortcut", "settings.reopen", "settings.multiple", "settings.confirm", "settings.spellcheck", "settings.language", "settings.formats"],
  look: ["settings.theme", "settings.font", "settings.size"],
  stickies: ["settings.stickyTheme", "settings.stickyOpacity", "settings.stickyOnTop"],
  shortcuts: ["settings.shortcuts"],
  data: ["settings.export", "settings.import", "settings.versions", "account.history", "settings.deleteData"],
  account: ["account.user", "account.password", "account.signOut", "account.delete"],
  about: ["settings.version", ...(main.updates.isSupported ? ["update.title", "settings.autoUpdate"] as const : []), "settings.source", "settings.help", "settings.privacy"],
};
const found = computed(() => {
  const words = foldText(query.value.trim());
  return SETTINGS_PAGES.map((page) => ({ page, items: words ? CONTENT[page].filter((key) => foldText(t(key)).includes(words)) : [] }))
    .filter(({ page, items }) => !words || items.length > 0 || foldText(t(`settings.${page}`)).includes(words));
});
</script>

<template>
  <section class="app-list app-list--settings" :class="!narrow && 'nf-panel'" :aria-label="t('command.settings')">
    <div class="app-list__top" data-tauri-drag-region><NfSearchBar ref="search" v-model="query" :placeholder="t('settings.search')" :label="t('settings.search')" :shortcut="showShortcut(SHORTCUTS.find, platform.os)" /></div>
    <div class="app-list__scroll">
      <button v-for="{ page, items } in found" :key="page" type="button" class="app-setting" :aria-current="page === main.settingsPage.value ? 'true' : undefined" @click="main.goTo('settings', { page })">
        <NfIcon :name="PAGE_ICONS[page]" :size="20" /><span>{{ t(`settings.${page}`) }}<small v-for="key in items" :key="key">{{ t(key) }}</small></span>
      </button>
      <p v-if="found.length === 0">{{ t("settings.noResults") }}</p>
    </div>
  </section>
</template>
