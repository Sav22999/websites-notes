<script setup lang="ts">
import { computed, nextTick, ref, useId, watch } from "vue";
import NfButton from "./NfButton.vue";
import NfIcon from "./NfIcon.vue";
import { uiText } from "../texts";

export type Section = "notes" | "sites" | "folders" | "settings";

const props = withDefaults(defineProps<{
  current: Section | null;
  /** sidebar: computers and iPad. tabs: phones. rail: Android tablets and narrow windows. */
  shape?: "sidebar" | "tabs" | "rail";
  counts?: Partial<Record<Section, number>>;
  /** Keyboard shortcut of "Nuova nota" */
  shortcut?: string;
  /** Folders of the user: the sidebar lists them under their section */
  folders?: { name: string; count: number }[];
  /** The folder which is being looked at */
  folder?: string | null;
  /** What the person chose with the arrow, to be remembered by the app. Going into a folder opens the list without changing it. */
  foldersOpen?: boolean;
}>(), { shape: "sidebar", counts: () => ({}), shortcut: undefined, folders: () => [], folder: null });
const emit = defineEmits<{ select: [section: Section]; new: []; folder: [name: string]; "update:foldersOpen": [open: boolean] }>();

const SECTIONS: { id: Section; icon: string }[] = [
  { id: "notes", icon: "all-notes" }, { id: "sites", icon: "website" }, { id: "folders", icon: "folder" }, { id: "settings", icon: "settings" },
];

const listId = useId();
const arrow = ref<HTMLElement[]>();
const list = ref<HTMLElement[]>();
const hasFolders = computed(() => props.shape === "sidebar" && props.folders.length > 0);
const isOpen = ref(props.foldersOpen || props.folder !== null);
/** With the list closed, its section stands for the folder which is being looked at */
const currentSection = computed(() => (props.current === "folders" && props.folder !== null && hasFolders.value && isOpen.value ? null : props.current));

watch(() => props.foldersOpen, (open) => { isOpen.value = open; });
watch(() => props.folder, async (name) => {
  if (name === null) return;
  isOpen.value = true;
  await nextTick();
  list.value?.[0]?.querySelector("[aria-current]")?.scrollIntoView({ block: "nearest" });
}, { immediate: true });

function setOpen(open: boolean) {
  if (open === isOpen.value) return;
  // The focus does not get lost with the list
  if (!open && list.value?.[0]?.contains(document.activeElement)) arrow.value?.[0]?.focus();
  isOpen.value = open;
  emit("update:foldersOpen", open);
}
/** Safari does not focus a button which is clicked: without it the arrow keys would not reach the list */
function toggle() {
  arrow.value?.[0]?.focus();
  setOpen(!isOpen.value);
}
function onKeydown(event: KeyboardEvent) {
  if (!["ArrowLeft", "ArrowRight"].includes(event.key) || event.metaKey || event.ctrlKey || event.altKey || event.shiftKey) return;
  event.preventDefault();
  const forward = getComputedStyle(event.currentTarget as HTMLElement).direction === "rtl" ? "ArrowLeft" : "ArrowRight";
  setOpen(event.key === forward);
}
</script>

<template>
  <nav :class="{ sidebar: 'nf-sidebar', tabs: 'nf-tabs', rail: 'nf-rail' }[shape]" :aria-label="uiText('nav.label')">
    <slot name="top" />
    <NfButton v-if="shape === 'sidebar'" icon="plus" @click="$emit('new')">{{ uiText("nav.new") }}<kbd v-if="shortcut" aria-hidden="true">{{ shortcut }}</kbd></NfButton>
    <button v-else-if="shape === 'rail'" type="button" class="nf-button nf-rail__new" :aria-label="uiText('nav.new')" :title="uiText('nav.new')" @click="$emit('new')"><NfIcon name="plus" :size="22" /></button>
    <div v-for="section in SECTIONS" :key="section.id" class="nf-section" :class="section.id === 'folders' && hasFolders && 'nf-section--folders'" v-on="section.id === 'folders' && hasFolders ? { keydown: onKeydown } : {}">
      <a href="#" :aria-current="section.id === currentSection ? 'page' : undefined" @click.prevent="$emit('select', section.id)">
        <NfIcon :name="section.icon" :size="20" />{{ uiText(`nav.${section.id}`) }}<small v-if="shape === 'sidebar' && counts[section.id] !== undefined">{{ counts[section.id] }}</small>
      </a>
      <template v-if="section.id === 'folders' && hasFolders">
        <button ref="arrow" type="button" class="nf-sidebar__arrow" :aria-label="uiText('nav.folderList')" :title="uiText('nav.folderList')" :aria-expanded="isOpen" :aria-controls="listId" @click="toggle"><NfIcon name="right" :size="16" /></button>
        <div v-show="isOpen" :id="listId" ref="list" class="nf-sidebar__folders" role="group" :aria-label="uiText('nav.folders')">
          <a v-for="{ name, count } in folders" :key="name" href="#" class="nf-sidebar__folder" :aria-current="current === 'folders' && folder === name ? 'page' : undefined" @click.prevent="$emit('folder', name)">
            <span>{{ name }}</span><small>{{ count }}</small>
          </a>
        </div>
      </template>
    </div>
    <slot name="bottom" />
  </nav>
</template>
