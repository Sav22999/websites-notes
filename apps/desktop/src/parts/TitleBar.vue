<script setup lang="ts">
/** Bar of the window where the system does not draw one: menus on Windows, one menu on Linux */
import { NfIcon, NfMenu, NfPopover, type MenuItem } from "@notefox/ui";
import { computed, onBeforeUnmount, onMounted, ref } from "vue";
import { useApp } from "../app";
import { commandLabel, GROUPS, SHORTCUTS, showShortcut, type CommandId } from "../commands";
import logo from "@notefox/ui/logos/icon.svg";
import { t } from "../texts";

defineProps<{ title: string; menus?: boolean }>();
const emit = defineEmits<{ command: [id: CommandId] }>();
const { platform } = useApp();
const isLinux = platform.os === "linux";
const open = ref(-1);

const toItems = (ids: (CommandId | "-")[]): MenuItem[] => ids.flatMap((id, index) => (id === "-" ? [] : [{
  id, label: commandLabel(id), shortcut: showShortcut(SHORTCUTS[id], platform.os), separated: ids[index - 1] === "-", danger: id === "delete",
}]));
const menus = computed(() => (isLinux
  ? [{ label: t("menu.main"), items: toItems(["new-note", "new-sticky", "quick-note", "-", "import", "export", "-", "sync", "settings", "shortcuts", "about", "-", "quit"]) }]
  : GROUPS.map(({ label, items }, index) => ({ label: t(label), items: toItems(index === 0 ? [...items, "-", "settings", "quit"] : items) }))));
function choose(id: string) {
  open.value = -1;
  emit("command", id as CommandId);
}
/** With a menu open the pointer moves to the others, as everywhere on Windows */
const onKey = (event: KeyboardEvent) => {
  if (open.value === -1 || isLinux) return;
  const step = { ArrowRight: 1, ArrowLeft: -1 }[event.key];
  if (!step) return;
  event.preventDefault();
  open.value = (open.value + step + menus.value.length) % menus.value.length;
};
onMounted(() => addEventListener("keydown", onKey));
onBeforeUnmount(() => removeEventListener("keydown", onKey));
</script>

<template>
  <div class="app-titlebar" :class="isLinux && 'app-titlebar--linux'" data-tauri-drag-region>
    <img :src="logo" alt="" width="20" height="20" data-tauri-drag-region>
    <strong v-if="isLinux || !$props.menus" data-tauri-drag-region>{{ title }}</strong>
    <div v-if="$props.menus" class="app-titlebar__menus" role="menubar">
      <NfPopover v-for="(menu, index) in menus" :key="menu.label" :open="open === index" @update:open="open = $event ? index : open === index ? -1 : open">
        <template #button="{ toggle }">
          <button
            type="button" :class="isLinux ? 'nf-icon-button' : 'app-titlebar__menu'" :aria-expanded="open === index" :aria-label="isLinux ? menu.label : undefined" @click="toggle"
            @pointerenter="open !== -1 && (open = index)"
          ><NfIcon v-if="isLinux" name="more" /><template v-else>{{ menu.label }}</template></button>
        </template>
        <NfMenu :items="menu.items" :label="menu.label" @select="choose" />
      </NfPopover>
    </div>
    <div class="app-titlebar__buttons">
      <button type="button" :aria-label="commandLabel('minimize')" :title="commandLabel('minimize')" @click="platform.window.minimize()"><svg viewBox="0 0 12 12"><path d="M1 6.5h10" /></svg></button>
      <button type="button" :aria-label="commandLabel('maximize')" :title="commandLabel('maximize')" @click="platform.window.toggleMaximize()"><svg viewBox="0 0 12 12"><path d="M1.5 1.5h9v9h-9z" /></svg></button>
      <button type="button" class="app-titlebar__close" :aria-label="commandLabel('close')" :title="commandLabel('close')" @click="emit('command', 'close')"><svg viewBox="0 0 12 12"><path d="m1.5 1.5 9 9m0-9-9 9" /></svg></button>
    </div>
  </div>
</template>
