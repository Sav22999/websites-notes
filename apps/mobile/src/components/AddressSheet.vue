<script setup lang="ts">
import { ref } from "vue";
import { NfButton, uiText } from "@notefox/ui";
import type { NoteItem } from "@notefox/core";
import AddressFields from "./AddressFields.vue";
import AppSheet from "./AppSheet.vue";
import { readAddress } from "../app/address";
import { store } from "../app/notefox";
import { text } from "../texts";

const props = defineProps<{ item: NoteItem }>();
const emit = defineEmits<{ close: []; moved: [item: NoteItem] }>();

const kind = ref<"global" | "domain" | "page">(props.item.kind === "subdomain" ? "domain" : props.item.kind);
const address = ref(props.item.kind === "global" ? "" : props.item.url);
const error = ref("");

function save() {
  const key = readAddress(kind.value, address.value);
  if (key === null) {
    error.value = text("new.addressError");
    return;
  }
  const moved = store.changeAddress(props.item, key, kind.value);
  emit("close");
  if (moved) emit("moved", moved);
}
</script>

<template>
  <AppSheet :title="text('note.address')" @close="$emit('close')" @submit="save">
    <AddressFields v-model:kind="kind" v-model:address="address" :error="error" hide-recent @update:address="error = ''" />
    <template #actions>
      <NfButton variant="secondary" @click="$emit('close')">{{ uiText("action.cancel") }}</NfButton>
      <NfButton type="submit">{{ text("note.addressSave") }}</NfButton>
    </template>
  </AppSheet>
</template>
