<script setup lang="ts">
import { NfButton, NfDialog, NfField, uiText } from "@notefox/ui";
import { computed, ref } from "vue";
import { useEngine } from "../app";
import { useMain } from "../main-state";
import { t } from "../texts";

/** Without `name` a new folder */
const props = defineProps<{ name?: string }>();
const emit = defineEmits<{ close: [] }>();
const { engine } = useEngine();
const main = useMain();
const value = ref(props.name ?? "");
const exists = computed(() => value.value.trim() !== props.name && main.folders.value.some(({ name }) => name === value.value.trim()));
function save() {
  const name = value.value.trim();
  if (!name || exists.value) return;
  if (props.name === undefined) engine.store.addLabel("folder", name);
  else if (name !== props.name) engine.store.changeLabel("folder", props.name, name);
  main.goTo("folders", { folder: name });
  emit("close");
}
</script>

<template>
  <NfDialog :width="440" :title="props.name === undefined ? t('folders.new') : `${t('folders.rename')} «${props.name}»`" @close="emit('close')" @submit="save">
    <NfField v-model="value" :label="t('folders.name')" autofocus autocomplete="off" maxlength="60" :error="exists ? t('folders.exists') : ''" />
    <template #actions>
      <NfButton variant="secondary" @click="emit('close')">{{ uiText("action.cancel") }}</NfButton>
      <NfButton type="submit" :disabled="!value.trim() || exists">{{ t(props.name === undefined ? "folders.create" : "settings.save") }}</NfButton>
    </template>
  </NfDialog>
</template>
