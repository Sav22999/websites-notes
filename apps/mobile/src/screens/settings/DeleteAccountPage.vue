<script setup lang="ts">
import { ref } from "vue";
import { NfButton, NfChoiceList } from "@notefox/ui";
import CodeForm from "../../components/CodeForm.vue";
import ScreenHeader from "../../components/ScreenHeader.vue";
import { useExport } from "../../app/export";
import { showMessage } from "../../app/messages";
import { back, leavePage } from "../../app/navigation";
import { account, clearDevice } from "../../app/notefox";
import { manageSubscription } from "../../app/subscription";
import { text } from "../../texts";

const keepNotes = ref<"keep" | "remove">("keep");
const { isBusy, run } = useExport();

async function finish() {
  if (keepNotes.value === "remove") await clearDevice();
  leavePage();
  back();
  showMessage({ kind: "success", title: text("delete.done") });
}
</script>

<template>
  <ScreenHeader :title="text('account.delete')" back />
  <div class="m-text"><p>{{ text("delete.text") }}</p><ul><li>{{ text("delete.notes") }}</li><li>{{ text("delete.images") }}</li><li>{{ text("delete.access") }}</li></ul></div>
  <NfChoiceList
    v-model="keepNotes" :label="text('account.delete')"
    :options="[{ value: 'keep', title: text('delete.keep'), text: text('delete.keepText') }, { value: 'remove', title: text('delete.remove'), text: text('delete.removeText') }]"
  />
  <p class="m-hint">{{ text("delete.subscription") }} <button type="button" class="nf-link" @click="manageSubscription">{{ text("delete.manage") }}</button></p>
  <CodeForm
    :password-label="text('delete.password')" :confirm="text('delete.confirm')" danger :request="(password) => account.requestDeletion(password)"
    :verify="(password, _, code) => account.confirmDeletion(password, code)" @done="finish"
  />
  <NfButton variant="secondary" wide icon="export" :disabled="isBusy" @click="run">{{ text("delete.export") }}</NfButton>
  <p class="m-hint">{{ text("delete.help") }}</p>
</template>
