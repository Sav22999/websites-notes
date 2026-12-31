<script setup lang="ts">
import NfIcon from "./NfIcon.vue";
import NfToggle from "./NfToggle.vue";

/** One setting: icon, name, explanation, then the value with an arrow or the toggle */
defineProps<{
  icon: string;
  name: string;
  help?: string;
  value?: string;
  /** The row opens something */
  opens?: boolean;
  danger?: boolean;
}>();
const active = defineModel<boolean | undefined>({ default: undefined });
defineEmits<{ open: [] }>();
</script>

<template>
  <!-- The whole row is pressed: the toggle inside only shows the state to the eyes -->
  <div v-if="active !== undefined" class="nf-row nf-row--toggle" @click="active = !active">
    <NfIcon :name="icon" :size="20" /><span>{{ name }}<small v-if="help">{{ help }}</small></span>
    <NfToggle :model-value="active" :label="name" @click.stop @update:model-value="active = $event" />
  </div>
  <button v-else-if="opens" type="button" class="nf-row" :class="danger && 'nf-row--danger'" @click="$emit('open')">
    <NfIcon :name="icon" :size="20" /><span>{{ name }}<small v-if="help">{{ help }}</small></span>
    <em v-if="value">{{ value }}</em><NfIcon name="right" :size="16" />
  </button>
  <div v-else class="nf-row">
    <NfIcon :name="icon" :size="20" /><span>{{ name }}<small v-if="help">{{ help }}</small></span>
    <em v-if="value">{{ value }}</em><slot />
  </div>
</template>
