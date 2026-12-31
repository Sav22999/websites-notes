<script setup lang="ts">
import { NfButton, resolveTheme, THEMES, type Theme } from "@notefox/ui";
import { computed, ref } from "vue";
import { t } from "../texts";

const theme = defineModel<Theme>({ required: true });
const FIRST: Theme[] = ["auto", "light", "dark", "blue-light", "lavender-light"];
const all = ref(!FIRST.includes(theme.value));
const shown = computed<Theme[]>(() => (all.value ? ["auto", ...THEMES.filter((item) => item !== "auto")] as Theme[] : FIRST));
const halves = (item: Theme) => (item === "auto" ? [resolveTheme("light", false), resolveTheme("dark", false)] : [resolveTheme(item, false)]);
</script>

<template>
  <div class="app-themes" role="radiogroup" :aria-label="t('settings.theme')">
    <button v-for="item in shown" :key="item" type="button" role="radio" :aria-checked="item === theme" @click="theme = item">
      <span class="app-themes__sample"><i v-for="(half, index) in halves(item)" :key="index" :data-theme="half.theme" :data-palette="half.palette ?? undefined"><b /><b /><b /></i></span>{{ t(`theme.${item}`) }}
    </button>
  </div>
  <NfButton variant="plain" @click="all = !all">{{ t(all ? "settings.fewerThemes" : "settings.allThemes") }}</NfButton>
</template>
