<script setup lang="ts">
import { NfButton, NfDialog, uiText } from "@notefox/ui";
import { onBeforeUnmount, onMounted, ref } from "vue";
import { useApp } from "../app";
import { showShortcut } from "../commands";
import { t } from "../texts";

const props = defineProps<{ modelValue: string; check: (shortcut: string) => Promise<boolean> }>();
const emit = defineEmits<{ close: []; "update:modelValue": [shortcut: string] }>();
const { platform } = useApp();
const isMac = platform.os === "mac";
const shortcut = ref(props.modelValue);
const error = ref("");

/** `code` is the key itself: with Alt pressed `key` would be another character */
function readKey(event: KeyboardEvent): string | null {
  const { code } = event;
  if (/^Key[A-Z]$/.test(code)) return code.slice(3);
  if (/^Digit\d$/.test(code)) return code.slice(5);
  if (/^F\d{1,2}$/.test(code) || ["Space", "Enter", "ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight"].includes(code)) return code;
  return null;
}
function onKey(event: KeyboardEvent) {
  if (event.key === "Escape" || event.key === "Tab" || (event.key === "Enter" && !event.metaKey && !event.ctrlKey && !event.altKey)) return;
  event.preventDefault();
  event.stopPropagation();
  const key = readKey(event);
  if (!key) return;
  const main = isMac ? event.metaKey : event.ctrlKey;
  const parts = [event.altKey && "Alt", event.shiftKey && "Shift", isMac && event.ctrlKey && "Control", main && "CommandOrControl"].filter(Boolean);
  if (!main && !event.altKey && !event.ctrlKey && !/^F\d/.test(key)) {
    error.value = t("settings.shortcutNeeds", { keys: isMac ? "⌘, ⌥, ⌃" : "Ctrl, Alt" });
    return;
  }
  error.value = "";
  shortcut.value = [...parts, key].join("+");
}
onMounted(() => addEventListener("keydown", onKey, true));
onBeforeUnmount(() => removeEventListener("keydown", onKey, true));

async function save(value: string) {
  if (value !== props.modelValue && !(await props.check(value))) {
    error.value = t("settings.shortcutTaken");
    return;
  }
  emit("update:modelValue", value);
  emit("close");
}
</script>

<template>
  <NfDialog :width="440" :title="t('settings.quickShortcut')" @close="emit('close')" @submit="save(shortcut)">
    <p>{{ t("settings.shortcutHelp", { example: showShortcut("Alt+CommandOrControl+N", platform.os) }) }}</p>
    <output class="app-keys" :class="error && 'app-keys--error'">{{ showShortcut(shortcut, platform.os) || t("settings.shortcutOff") }}</output>
    <p v-if="error" class="app-error" role="alert">{{ error }}</p>
    <template #actions>
      <NfButton v-if="modelValue" variant="plain" class="nf-first" @click="save('')">{{ t("settings.shortcutRemove") }}</NfButton>
      <NfButton variant="secondary" @click="emit('close')">{{ uiText("action.cancel") }}</NfButton>
      <NfButton type="submit" :disabled="!!error">{{ t("settings.save") }}</NfButton>
    </template>
  </NfDialog>
</template>
