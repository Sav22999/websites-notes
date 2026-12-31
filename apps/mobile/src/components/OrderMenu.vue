<script setup lang="ts">
import { computed, ref } from "vue";
import { NfIcon, NfMenu, NfPopover } from "@notefox/ui";
import type { NoteOrder } from "@notefox/core";
import { settings } from "../app/settings";
import { text } from "../texts";

const ORDERS: NoteOrder[] = ["newest", "oldest", "title"];
const isOpen = ref(false);
const items = computed(() => ORDERS.map((id) => ({ id, label: text(`order.${id}`), checked: settings.order === id })));

function choose(id: string) {
  settings.order = id as NoteOrder;
  isOpen.value = false;
}
</script>

<template>
  <NfPopover v-model:open="isOpen">
    <template #button="{ toggle }">
      <button type="button" class="m-order" :aria-label="`${text('order.label')}: ${text(`order.${settings.order}`)}`" :aria-expanded="isOpen" @click="toggle">
        <NfIcon name="sort" :size="18" />{{ text(`order.${settings.order}`) }}
      </button>
    </template>
    <NfMenu :items="items" :label="text('order.label')" @select="choose" />
  </NfPopover>
</template>
