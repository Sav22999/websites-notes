<script setup lang="ts">
import { computed } from "vue";
import { NfButton, NfField, NfIcon, NfScopeSwitch } from "@notefox/ui";
import { GLOBAL_KEY, getDisplayAddress, getSiteName } from "@notefox/core";
import { readAddress } from "../app/address";
import { notes } from "../app/notefox";
import { text } from "../texts";

/** Where a note appears: Globale, Dominio, Pagina, and the address for the last two */
const props = defineProps<{ kind: "global" | "domain" | "page"; address: string; error?: string; hideRecent?: boolean }>();
const emit = defineEmits<{ "update:kind": [kind: "global" | "domain" | "page"]; "update:address": [address: string] }>();

const scope = computed(() => (props.kind === "domain" ? "domain" : "page"));
/** Addresses of the last notes which were changed */
const recent = computed(() => {
  const seen = new Map<string, string>();
  for (const { url, kind } of notes.value) {
    if (kind === "global" || kind === "subdomain" || (scope.value === "page" && kind !== "page")) continue;
    const address = scope.value === "domain" ? url.match(/^[^:]+:\/\/[^/]+/)![0] : url;
    const label = scope.value === "domain" ? getSiteName(url) : getDisplayAddress(url);
    if (!seen.has(label)) seen.set(label, address);
    if (seen.size === 4) break;
  }
  return Array.from(seen, ([label, address]) => ({ label, address }));
});
const existing = computed(() => {
  const key = readAddress(props.kind, props.address);
  return key === null || key === GLOBAL_KEY ? 0 : notes.value.filter(({ url }) => url === key).length;
});

async function paste() {
  try {
    const value = (await navigator.clipboard.readText()).trim();
    if (value) emit("update:address", value);
  } catch {
    // The user did not allow it: the field is still there
  }
}
</script>

<template>
  <NfScopeSwitch :model-value="kind" @update:model-value="$emit('update:kind', $event as 'page')" />
  <template v-if="kind !== 'global'">
    <div class="m-address">
      <NfField
        :model-value="address" :label="text(`new.address.${scope}`)" :placeholder="text(`new.placeholder.${scope}`)" :error="error" type="url" inputmode="url" autocomplete="off" autocapitalize="off"
        autocorrect="off" spellcheck="false" enterkeyhint="next" @update:model-value="$emit('update:address', $event)"
      />
      <NfButton v-if="!address" variant="secondary" @click="paste">{{ text("new.paste") }}</NfButton>
    </div>
    <div v-if="!hideRecent && !address && recent.length" class="nf-group">
      <h2>{{ text(`new.recent.${scope}`) }}</h2>
      <div class="nf-rows">
        <button v-for="item in recent" :key="item.address" type="button" class="nf-row" @click="$emit('update:address', item.address)">
          <NfIcon :name="scope === 'domain' ? 'website' : 'page'" /><span class="m-ellipsis">{{ item.label }}</span>
        </button>
      </div>
    </div>
    <p v-if="existing" class="m-hint"><NfIcon name="all-notes" />{{ text(scope === "domain" ? "new.already.domain" : "new.already", { count: existing }) }}</p>
  </template>
</template>
