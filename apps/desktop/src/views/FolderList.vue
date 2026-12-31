<script setup lang="ts">
import { NfButton, NfEmptyState, NfIcon, uiText } from "@notefox/ui";
import { useMain } from "../main-state";
import { t } from "../texts";

/** In a narrow window there is no room for the folders in the navigation: they have their own list */
defineProps<{ narrow?: boolean }>();
const main = useMain();
const { folders } = main;
</script>

<template>
  <section class="app-list" :class="!narrow && 'nf-panel'" :aria-label="uiText('nav.folders')">
    <div class="app-list__info app-list__info--first" data-tauri-drag-region>
      <strong>{{ uiText("nav.folders") }}</strong>
      <NfButton variant="secondary" icon="plus" class="app-list__right" @click="main.dialog.value = { kind: 'folder' }">{{ t("folders.new") }}</NfButton>
    </div>
    <div class="app-list__scroll">
      <button v-for="{ name, count } in folders" :key="name" type="button" class="app-site" @click="main.goTo('folders', { folder: name })">
        <i><NfIcon name="folder" :size="20" /></i><span>{{ name }}</span><small>{{ count }}</small>
      </button>
      <NfEmptyState v-if="folders.length === 0" icon="folder" :title="t('empty.folders')">{{ t("empty.foldersText") }}</NfEmptyState>
    </div>
  </section>
</template>
