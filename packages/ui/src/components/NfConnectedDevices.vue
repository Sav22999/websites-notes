<script setup lang="ts">
import { computed } from "vue";
import NfButton from "./NfButton.vue";
import NfIcon from "./NfIcon.vue";
import NfSettingsGroup from "./NfSettingsGroup.vue";
import { formatNoteDate } from "../dates";
import { uiText } from "../texts";

export interface ConnectedDevice { id: string; current: boolean; date?: string; ip?: string }

const props = defineProps<{
  devices: ConnectedDevice[];
  /** "Questo computer", "Questo iPhone"... */
  thisDevice?: string;
  /** Icon of the device in use */
  icon?: string;
  /** The one being disconnected, or "others" */
  busy?: string;
}>();
defineEmits<{ disconnect: [id: string]; "disconnect-others": [] }>();

const sorted = computed(() => [...props.devices].sort((a, b) => Number(b.current) - Number(a.current)));
const details = (device: ConnectedDevice) => [formatNoteDate(device.date), device.ip && uiText("devices.ip", { ip: device.ip })].filter(Boolean).join(" · ");
</script>

<template>
  <NfSettingsGroup :title="uiText('devices.title')">
    <div v-for="device in sorted" :key="device.id" class="nf-row">
      <NfIcon :name="device.current ? icon ?? 'laptop' : 'clock'" :size="20" />
      <span>{{ device.current ? thisDevice ?? uiText("devices.computer") : uiText("devices.other") }}<small>{{ details(device) }}</small></span>
      <em v-if="device.current" class="nf-now">{{ uiText("devices.now") }}</em>
      <NfButton v-else variant="secondary" :disabled="busy !== undefined" @click="$emit('disconnect', device.id)">
        {{ uiText(busy === device.id ? "devices.disconnecting" : "devices.disconnect") }}
      </NfButton>
    </div>
    <template v-if="devices.some((device) => !device.current)" #after>
      <div><NfButton variant="danger-soft" :disabled="busy !== undefined" @click="$emit('disconnect-others')">{{ uiText(busy === "others" ? "devices.disconnecting" : "devices.disconnectOthers") }}</NfButton></div>
    </template>
  </NfSettingsGroup>
</template>
