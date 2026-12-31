<script setup lang="ts">
import { NfButton, NfChoiceList, NfDialog } from "@notefox/ui";
import { computed, ref } from "vue";
import { useEngine } from "../app";
import { t } from "../texts";

/** The notes of this computer were synchronised with another account: nothing is sent until the user chooses */
const { engine, state } = useEngine();
const choice = ref<"merge" | "replace">("replace");
const busy = ref(false);
const name = computed(() => state.account?.username || state.account?.email || "");
async function save() {
  busy.value = true;
  await engine.solveOtherAccount(choice.value).finally(() => { busy.value = false; });
}
</script>

<template>
  <NfDialog :width="520" :title="t('other.title')" busy @submit="save">
    <p>{{ t("other.text") }}</p>
    <NfChoiceList
      v-model="choice" :label="t('other.title')"
      :options="[{ value: 'replace', title: t('other.replace'), text: t('other.replaceText') }, { value: 'merge', title: t('other.merge'), text: t('other.mergeText', { name }) }]"
    />
    <template #actions>
      <NfButton variant="plain" class="nf-first" :disabled="busy" @click="engine.account.signOut()">{{ t("other.leave") }}</NfButton>
      <NfButton type="submit" :disabled="busy">{{ t("other.continue") }}</NfButton>
    </template>
  </NfDialog>
</template>
