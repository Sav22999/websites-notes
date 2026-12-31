<script setup lang="ts">
import { NfButton, NfThemeChoice, THEMES, type Theme } from "@notefox/ui";
import { computed, ref } from "vue";
import { t } from "../texts";

const theme = defineModel<Theme>({ required: true });
const FIRST: Theme[] = ["auto", "light", "dark", "blue-light", "lavender-light"];
const all = ref(!FIRST.includes(theme.value));
const options = computed(() => (all.value ? ["auto", ...THEMES.filter((item) => item !== "auto")] as Theme[] : FIRST).map((value) => ({ value, title: t(`theme.${value}`) })));
</script>

<template>
  <NfThemeChoice v-model="theme" class="app-themes" :label="t('settings.theme')" :options="options" />
  <NfButton variant="plain" @click="all = !all">{{ t(all ? "settings.fewerThemes" : "settings.allThemes") }}</NfButton>
</template>
