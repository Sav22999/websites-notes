<script setup lang="ts">
import { uiText } from "../texts";

/** Without `max` the amount is still unknown: the bar only says that something is running */
defineProps<{ label: string; value?: number; max?: number; note?: string }>();
</script>

<template>
  <div class="nf-progress" role="status">
    <span>{{ label }}<b v-if="max">{{ uiText("progress.count", { value: value ?? 0, max }) }}</b></span>
    <progress :value="max ? (value ?? 0) : undefined" :max="max || undefined" :aria-label="label" />
    <small v-if="note">{{ note }}</small>
  </div>
</template>
