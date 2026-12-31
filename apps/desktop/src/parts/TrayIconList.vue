<script setup lang="ts">
import { NfChoiceList } from "@notefox/ui";
import { computed } from "vue";
import { useApp } from "../app";
import { TRAY_ICONS, type TrayIconChoice } from "../engine/settings";
import { t } from "../texts";
import green from "../tray/green.svg";
import mono from "../tray/mono.svg";
import orange from "../tray/orange.svg";

const icon = defineModel<TrayIconChoice>({ required: true });
const { platform } = useApp();
const options = computed(() => TRAY_ICONS.map((value) => ({ value, title: t(`trayIcon.${value}`) })));
const DRAWINGS = { orange, green };

/** One colour: the drawing cuts it */
function paint(choice: TrayIconChoice, isDark: boolean) {
  const color = choice === "auto" ? (isDark ? "white" : "black") : choice;
  return { background: color, maskImage: `url("${mono}")`, webkitMaskImage: `url("${mono}")` };
}
</script>

<template>
  <NfChoiceList v-model="icon" class="app-tray-icons" :label="t(platform.os === 'mac' ? 'settings.trayIcon.mac' : 'settings.trayIcon')" :options="options">
    <template #option="{ value }">
      <!-- As it is on a light bar and on a dark one -->
      <span class="app-tray-icons__sample" aria-hidden="true">
        <i v-for="isDark in [false, true]" :key="String(isDark)" :class="isDark && 'app-tray-icons__dark'">
          <img v-if="value === 'orange' || value === 'green'" :src="DRAWINGS[value]" alt=""><b v-else :style="paint(value, isDark)" />
        </i>
      </span>
    </template>
  </NfChoiceList>
</template>
