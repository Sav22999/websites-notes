<script setup lang="ts">
import { NfEmptyState, NfIcon, NfSearchBar } from "@notefox/ui";
import { foldText } from "@notefox/core";
import { computed, ref } from "vue";
import { useEngine } from "../app";
import { SHORTCUTS, showShortcut } from "../commands";
import { siteName } from "../engine/place";
import { useMain } from "../main-state";
import { t } from "../texts";

defineProps<{ narrow?: boolean }>();
const { platform } = useEngine();
const { sites, site, showsNote } = useMain();
const query = ref("");
const search = ref<InstanceType<typeof NfSearchBar>>();
defineExpose({ focusSearch: () => search.value?.focus() });
const shown = computed(() => sites.value.filter((group) => foldText(group.site === "" ? t("sites.global") : siteName(group.site)).includes(foldText(query.value.trim()))));
const count = computed(() => sites.value.filter((group) => group.site !== "").length);
function choose(name: string) {
  site.value = name;
  showsNote.value = true;
}
</script>

<template>
  <section class="app-list app-list--sites" :class="!narrow && 'nf-panel'" :aria-label="t('command.sites')">
    <div class="app-list__top" data-tauri-drag-region><NfSearchBar ref="search" v-model="query" :placeholder="t('sites.search')" :label="t('sites.search')" :shortcut="showShortcut(SHORTCUTS.find, platform.os)" /></div>
    <div class="app-list__info"><strong>{{ t("sites.count", { count }) }}</strong></div>
    <div class="app-list__scroll">
      <button v-for="group in shown" :key="group.site" type="button" class="app-site" :aria-current="group.site === site ? 'true' : undefined" @click="choose(group.site)">
        <i><NfIcon v-if="group.site === ''" name="all-notes" :size="20" /><template v-else>{{ siteName(group.site)[0].toUpperCase() }}</template></i>
        <span>{{ group.site === "" ? t("sites.global") : siteName(group.site) }}</span><small>{{ group.count }}</small>
      </button>
      <NfEmptyState v-if="shown.length === 0" :icon="query ? 'search' : 'website'" :title="t(query ? 'empty.search' : 'empty.sites')">{{ t(query ? "empty.searchText" : "empty.sitesText") }}</NfEmptyState>
    </div>
  </section>
</template>
