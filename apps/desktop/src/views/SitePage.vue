<script setup lang="ts">
import type { NoteItem } from "@notefox/core";
import { NfButton, NfIcon, NfIconButton, NfNoteCard, formatNoteDate } from "@notefox/ui";
import { computed } from "vue";
import { useEngine } from "../app";
import { GLOBAL_KEY, siteName, toOpenAddress } from "../engine/place";
import { useMain } from "../main-state";
import { cardProps, noteDate } from "../notes";
import { t } from "../texts";

const props = defineProps<{ site: string }>();
const { platform } = useEngine();
const main = useMain();
const items = computed(() => main.active.value.filter((item) => item.site === props.site));
const isGlobal = computed(() => props.site === "");
const name = computed(() => (isGlobal.value ? t("sites.global") : siteName(props.site)));
const domain = computed(() => items.value.filter((item) => item.kind !== "page"));
const pages = computed(() => {
  const groups = new Map<string, NoteItem[]>();
  for (const item of items.value) if (item.kind === "page") groups.set(item.url, [...(groups.get(item.url) ?? []), item]);
  return Array.from(groups).sort(([a], [b]) => a.localeCompare(b));
});
const last = computed(() => formatNoteDate(Math.max(0, ...items.value.map((item) => noteDate(item.note) ?? 0)) || null));
/** The address of the site as its notes know it, http or https */
const address = computed(() => toOpenAddress(items.value.find((item) => item.kind === "domain")?.url ?? items.value[0]?.url.match(/^https?:\/\/[^/]+/)?.[0] ?? `https://${props.site}`));
const pagePath = (url: string) => {
  const path = url.replace(/^https?:\/\/[^/]+/, "");
  return path || "/";
};
</script>

<template>
  <div class="app-pane">
    <header class="app-pane__bar" data-tauri-drag-region>
      <slot name="start" />
      <div class="app-actions">
        <NfIconButton icon="export" :label="t('sites.export', { name })" @click="main.dialog.value = { kind: 'export', keys: items.map(({ key }) => key), site: name }" />
        <NfIconButton icon="trash" :label="t('sites.delete', { name })" @click="main.dialog.value = { kind: 'delete', items }" />
      </div>
    </header>
    <div class="app-pane__scroll">
      <div class="app-site-page">
        <div class="app-site-page__head">
          <i><NfIcon v-if="isGlobal" name="all-notes" :size="26" /><template v-else>{{ name[0].toUpperCase() }}</template></i>
          <div><h1>{{ name }}</h1><p>{{ t("sites.summary", { count: items.length, date: last }) }}</p></div>
          <NfButton v-if="!isGlobal" variant="secondary" icon="external-link" @click="platform.openUrl(address)">{{ t("sites.open") }}</NfButton>
          <NfButton v-else variant="secondary" icon="plus" @click="main.newNote({ url: GLOBAL_KEY, kind: 'global' })">{{ t("sites.addGlobal") }}</NfButton>
        </div>
        <div v-if="isGlobal" class="app-cards"><NfNoteCard v-for="item in items" :key="item.key" v-bind="cardProps(item)" hide-address @click="main.revealNote(item)" /></div>
        <template v-else>
          <div class="app-site-page__section">
            <NfIcon name="website" :size="20" /><h2>{{ t("sites.domain") }}</h2><span>{{ t("sites.domainText") }}</span>
            <NfButton variant="secondary" icon="plus" @click="main.newNote({ url: address.replace(/\/$/, ''), kind: 'domain' })">{{ t("sites.addDomain") }}</NfButton>
          </div>
          <div v-if="domain.length" class="app-cards"><NfNoteCard v-for="item in domain" :key="item.key" v-bind="cardProps(item)" hide-address @click="main.revealNote(item)" /></div>
          <div class="app-site-page__section">
            <NfIcon name="page" :size="20" /><h2>{{ t("sites.pages") }}</h2><span>{{ t("sites.pagesText") }}</span>
            <NfButton variant="secondary" icon="plus" @click="main.newNote({ url: `${address.replace(/\/$/, '')}/`, kind: 'page' })">{{ t("sites.addPage") }}</NfButton>
          </div>
          <template v-for="[url, notes] in pages" :key="url">
            <button type="button" class="nf-link app-site-page__path" :title="url" @click="platform.openUrl(url)"><NfIcon name="page" :size="15" /><span>{{ pagePath(url) }}</span></button>
            <div class="app-cards"><NfNoteCard v-for="item in notes" :key="item.key" v-bind="cardProps(item)" hide-address @click="main.revealNote(item)" /></div>
          </template>
        </template>
      </div>
    </div>
  </div>
</template>
