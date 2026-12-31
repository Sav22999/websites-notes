<script setup lang="ts">
import NfIcon from "./NfIcon.vue";

export interface MenuItem {
  id: string;
  label: string;
  icon?: string;
  /** On or off: shows the check mark */
  checked?: boolean;
  danger?: boolean;
  disabled?: boolean;
  shortcut?: string;
  /** Line above the item */
  separated?: boolean;
}
defineProps<{ items: MenuItem[]; label: string }>();
defineEmits<{ select: [id: string] }>();
</script>

<template>
  <div class="nf-popover nf-menu" role="menu" :aria-label="label">
    <button
      v-for="item in items" :key="item.id" type="button" :role="item.checked === undefined ? 'menuitem' : 'menuitemcheckbox'"
      :aria-checked="item.checked" :disabled="item.disabled" :class="{ 'nf-menu--danger': item.danger, 'nf-menu--separated': item.separated }"
      @mousedown.prevent @click="$emit('select', item.id)"
    >
      <NfIcon v-if="item.icon" :name="item.icon" /><span>{{ item.label }}</span>
      <NfIcon v-if="item.checked" name="check" :size="16" /><kbd v-else-if="item.shortcut" aria-hidden="true">{{ item.shortcut }}</kbd>
    </button>
  </div>
</template>
