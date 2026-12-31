<script setup lang="ts">
import { NfButton, NfField, NfScopeSwitch } from "@notefox/ui";
import { computed, onMounted, ref, watch } from "vue";
import { useApp } from "../app";
import { completeAddress, getDisplayAddress, toPlace, GLOBAL_KEY, type Place, type PlaceKind } from "../engine/place";
import { t } from "../texts";

/** Global, domain or page, with the address. `confirm`: an existing note moves only when the button is pressed */
const props = defineProps<{ place: Place; confirm?: boolean; hideLabel?: boolean }>();
const emit = defineEmits<{ change: [place: Place] }>();
const { platform, notes } = useApp();
const kind = ref<PlaceKind>(props.place.kind);
const address = ref(props.place.url === GLOBAL_KEY ? "" : props.place.url);
const error = ref("");
const copied = ref("");
let settings: Record<string, unknown> = {};

watch(() => [props.place.url, props.place.kind] as const, ([url, newKind]) => {
  kind.value = newKind;
  if (url !== GLOBAL_KEY && toPlace(newKind, address.value, settings)?.url !== url) address.value = url;
  error.value = "";
});
onMounted(async () => {
  settings = await notes.getSharedSettings();
  const text = (await platform.readClipboard()).trim();
  if (text.length < 2000 && /^https?:\/\//i.test(text) && completeAddress(text)) copied.value = text;
});

const next = computed(() => toPlace(kind.value, address.value, settings));
const isChanged = computed(() => next.value !== null && next.value.url !== props.place.url);

function apply() {
  if (!next.value) error.value = address.value ? t("note.addressError") : "";
  else if (isChanged.value || next.value.kind !== props.place.kind) emit("change", next.value);
}
function setKind(value: PlaceKind) {
  kind.value = value;
  error.value = "";
  if (!props.confirm) apply();
}
function useCopied() {
  address.value = copied.value;
  if (!props.confirm) apply();
}
</script>

<template>
  <div class="app-place">
    <NfScopeSwitch :model-value="kind" @update:model-value="setKind($event as PlaceKind)" />
    <template v-if="kind !== 'global'">
      <NfField
        :model-value="confirm ? address : address" :label="t('note.address')" :class="hideLabel && 'app-field--bare'" :placeholder="t('note.addressPlaceholder')" inputmode="url" autocomplete="off"
        spellcheck="false" :error="error" @update:model-value="address = $event; error = ''" @change="confirm || apply()" @keydown.enter.prevent="apply"
      />
      <button v-if="copied && copied !== address" type="button" class="nf-link app-place__copied" :title="copied" @click="useCopied">
        {{ t("note.fromClipboard") }}: {{ getDisplayAddress(copied) }}
      </button>
    </template>
    <NfButton v-if="confirm && (isChanged || (kind !== 'global' && kind !== place.kind))" :disabled="!next" @click="apply">{{ t("note.move") }}</NfButton>
  </div>
</template>
