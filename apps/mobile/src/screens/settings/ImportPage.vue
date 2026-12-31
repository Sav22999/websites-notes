<script setup lang="ts">
import { ref, shallowRef } from "vue";
import { NfButton, NfChoiceList, NfNotice, NfSettingRow, NfSettingsGroup } from "@notefox/ui";
import { applyBackup, planImport, readBackup, type ImportChoice, type ImportPlan } from "@notefox/core";
import ScreenHeader from "../../components/ScreenHeader.vue";
import { screenshots, store } from "../../app/notefox";
import { text } from "../../texts";

/** First what the file contains, then the import: the notes of the device are never lost */
const input = ref<HTMLInputElement>();
const plan = shallowRef<ImportPlan | null>(null);
const choice = ref<ImportChoice>("merge");
const error = ref("");
const isBusy = ref(false);
const done = ref<{ added: number; changed: number } | null>(null);

async function read(event: Event) {
  const field = event.target as HTMLInputElement;
  const file = field.files?.[0];
  field.value = "";
  if (!file) return;
  error.value = "";
  done.value = null;
  const backup = readBackup(await file.text());
  plan.value = backup && planImport(store, backup);
  if (!backup) error.value = text("import.notValid");
}
async function run() {
  isBusy.value = true;
  try {
    const { imported, merged, overwritten } = await applyBackup(store, screenshots, plan.value!, new Map(), choice.value);
    done.value = { added: imported, changed: merged + overwritten };
    plan.value = null;
  } catch {
    error.value = text("app.saveFailed");
  } finally {
    isBusy.value = false;
  }
}
</script>

<template>
  <ScreenHeader :title="text('import.title')" back />
  <NfNotice v-if="error" kind="danger" :title="error" />
  <NfNotice v-if="done" kind="success" :title="text('import.done')">
    {{ text("import.doneText", { count: done.added }) }}<template v-if="done.changed">, {{ text("import.changed", { count: done.changed }) }}</template>
  </NfNotice>
  <template v-if="!plan">
    <p>{{ text("import.text") }}</p>
    <NfButton wide icon="import" @click="input?.click()">{{ text("import.choose") }}</NfButton>
  </template>
  <template v-else>
    <NfSettingsGroup>
      <NfSettingRow icon="plus" :name="text('import.new')" :value="String(plan.newCount)" />
      <NfSettingRow icon="check" :name="text('import.identical')" :value="String(plan.identicalCount)" />
      <NfSettingRow icon="copy" :name="text('import.conflicts')" :value="String(plan.conflicts.length)" />
    </NfSettingsGroup>
    <section v-if="plan.conflicts.length" class="nf-group">
      <h2>{{ text("import.what") }}</h2>
      <NfChoiceList
        v-model="choice" :label="text('import.what')"
        :options="[{ value: 'merge', title: text('import.merge'), text: text('import.mergeText') }, { value: 'skip', title: text('import.skip'), text: text('import.skipText') }, { value: 'overwrite', title: text('import.overwrite'), text: text('import.overwriteText') }]"
      />
    </section>
    <p v-if="!plan.newCount && !plan.conflicts.length">{{ text("import.nothing") }}</p>
    <NfButton wide :disabled="isBusy" @click="run">{{ text(isBusy ? "import.busy" : "import.run") }}</NfButton>
    <NfButton variant="secondary" wide :disabled="isBusy" @click="input?.click()">{{ text("import.chooseOther") }}</NfButton>
  </template>
  <!-- Android does not know the type of a .json file sent by some apps -->
  <input ref="input" type="file" accept=".json,application/json,text/plain,application/octet-stream" hidden @change="read">
</template>
