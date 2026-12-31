<script setup lang="ts">
import { ref } from "vue";
import { NfButton, NfField, uiText } from "@notefox/ui";
import type { LabelKind } from "@notefox/core";
import AppSheet from "./AppSheet.vue";
import { store } from "../app/notefox";
import { text } from "../texts";

/** Create a folder or a label, or change its name */
const props = defineProps<{ kind: LabelKind; name?: string }>();
const emit = defineEmits<{ close: []; saved: [name: string] }>();

const value = ref(props.name ?? "");
const error = ref("");
const isTag = props.kind === "tag";

function save() {
  const name = value.value.trim();
  if (!name) return;
  const isTaken = store.labels(props.kind).some((label) => label.name.toLowerCase() === name.toLowerCase() && label.name !== props.name);
  if (isTaken) {
    error.value = text(isTag ? "tags.exists" : "folders.exists");
    return;
  }
  if (props.name) store.changeLabel(props.kind, props.name, name);
  else store.addLabel(props.kind, name);
  emit("saved", name);
  emit("close");
}
</script>

<template>
  <AppSheet :title="name ? text('labels.rename') : text(isTag ? 'tags.new' : 'folders.new')" :width="440" @close="$emit('close')" @submit="save">
    <NfField v-model="value" :label="text(isTag ? 'tags.name' : 'folders.name')" :error="error" autocomplete="off" autofocus @update:model-value="error = ''" />
    <template #actions>
      <NfButton variant="secondary" @click="$emit('close')">{{ uiText("action.cancel") }}</NfButton>
      <NfButton type="submit" :disabled="!value.trim()">{{ text(name ? "labels.save" : "folders.create") }}</NfButton>
    </template>
  </AppSheet>
</template>
