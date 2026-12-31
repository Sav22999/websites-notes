<script setup lang="ts">
import { ref } from "vue";
import NfButton from "./NfButton.vue";
import NfDialog from "./NfDialog.vue";
import NfField from "./NfField.vue";
import { normalizeLink, type NoteEditor } from "../editor/NoteEditor";
import { uiText } from "../texts";

/** Address of a link in the text of a note */
const props = defineProps<{ editor: NoteEditor }>();
const emit = defineEmits<{ close: [] }>();

const link = props.editor.readLink();
const url = ref(link.url);
const text = ref(link.text);
const error = ref("");

function save() {
  if (!normalizeLink(url.value)) {
    error.value = uiText("link.error");
    return;
  }
  emit("close");
  props.editor.setLink(url.value, text.value);
}
function remove() {
  emit("close");
  props.editor.removeLink();
}
</script>

<template>
  <NfDialog :title="uiText(link.exists ? 'link.edit' : 'link.add')" :width="440" @close="emit('close')" @submit="save">
    <NfField v-model="url" :label="uiText('link.url')" type="text" inputmode="url" autocomplete="off" autofocus placeholder="https://" :error="error" @update:model-value="error = ''" />
    <NfField v-model="text" :label="uiText('link.text')" autocomplete="off" />
    <template #actions>
      <NfButton v-if="link.exists" variant="plain" class="nf-first" @click="remove">{{ uiText("link.remove") }}</NfButton>
      <NfButton variant="secondary" @click="emit('close')">{{ uiText("action.cancel") }}</NfButton>
      <NfButton type="submit">{{ uiText(link.exists ? "link.save" : "link.insert") }}</NfButton>
    </template>
  </NfDialog>
</template>
