<script setup lang="ts">
import NfIcon from "./NfIcon.vue";

withDefaults(defineProps<{ kind?: "info" | "success" | "warning" | "danger"; title: string; icon?: string }>(), { kind: "info" });
const ICONS = { info: "info", success: "check", warning: "warning", danger: "warning" } as const;
</script>

<template>
  <div class="nf-notice" :class="kind !== 'info' && `nf-notice--${kind}`" :role="kind === 'danger' ? 'alert' : 'status'">
    <NfIcon :name="icon ?? ICONS[kind]" :size="22" />
    <div><strong>{{ title }}</strong><slot /></div>
    <slot name="action" />
  </div>
</template>
