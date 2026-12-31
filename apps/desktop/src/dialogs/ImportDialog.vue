<script setup lang="ts">
import type { ImportChoice, ImportPlan } from "@notefox/core";
import { NfButton, NfDialog, NfIcon, NfNotice, NfProgress, NfScopeSwitch, noteColorStyle, uiText } from "@notefox/ui";
import { computed, reactive, ref, shallowRef } from "vue";
import { useEngine } from "../app";
import { getNoteTitle } from "../engine/service";
import { showNoteDate } from "../notes";
import { notify } from "../notify";
import Compare from "../parts/Compare.vue";
import { t } from "../texts";

const emit = defineEmits<{ close: [] }>();
const { engine } = useEngine();
const file = shallowRef<{ name: string; plan: ImportPlan | null; count: number } | null>(null);
const error = ref(false);
const busy = ref(false);
const choice = ref<ImportChoice | "each">("merge");
const each = reactive(new Map<string, ImportChoice>());
const comparing = ref<string | null>(null);

async function choose() {
  error.value = false;
  try {
    const chosen = await engine.chooseImport();
    if (!chosen) return;
    file.value = chosen;
    each.clear();
    chosen.plan?.conflicts.forEach(({ key }) => each.set(key, "merge"));
    choice.value = "merge";
  } catch (reason) {
    console.error("[import]", reason);
    error.value = true;
  }
}
const plan = computed(() => file.value?.plan ?? null);
const choices = computed(() => (["merge", "skip", "overwrite", "each"] as const).map((id) => ({ id, title: t(`import.${id}`), text: t(`import.${id}Text`) })));
const eachOptions = computed(() => (["merge", "skip", "overwrite"] as const).map((value) => ({ value: value as ImportChoice, label: t(`import.${value}`) })));

async function save() {
  if (!plan.value) return choose();
  busy.value = true;
  try {
    const stats = await engine.applyImport(choice.value === "each" ? each : new Map(), choice.value === "each" ? "skip" : choice.value);
    if (stats) {
      const parts = [
        stats.imported && t("import.doneNew", { count: stats.imported }), stats.merged && t("import.doneMerged", { count: stats.merged }),
        stats.overwritten && t("import.doneOverwritten", { count: stats.overwritten }), stats.skipped && t("import.doneSkipped", { count: stats.skipped }),
        stats.unchanged && t("import.doneUnchanged", { count: stats.unchanged }),
      ].filter(Boolean);
      notify(t("import.done"), parts.join(", ") || t("import.nothing"));
    }
    emit("close");
  } catch (reason) {
    console.error("[import]", reason);
    error.value = true;
  } finally {
    busy.value = false;
  }
}
</script>

<template>
  <NfDialog :title="t('import.title')" :width="plan?.conflicts.length ? 780 : 520" :busy="busy" @close="emit('close')" @submit="save">
    <template v-if="!file">
      <p>{{ t("import.intro") }}</p><p class="app-small">{{ t("import.introText") }}</p>
    </template>
    <div v-else class="app-file">
      <NfIcon name="import" :size="28" />
      <span><strong>{{ file.name }}</strong><small v-if="plan">{{ t("import.contains", { count: file.count }) }}</small></span>
      <NfButton variant="secondary" :disabled="busy" @click="choose">{{ t("import.other") }}</NfButton>
    </div>
    <NfNotice v-if="error" kind="danger" :title="t('import.error')" />
    <NfNotice v-else-if="file && !plan" kind="danger" :title="t('import.invalid')">{{ t("import.invalidText") }}</NfNotice>
    <template v-if="plan">
      <div class="app-numbers">
        <span><b>{{ plan.newCount }}</b> {{ t("import.new", { count: plan.newCount }) }}</span>
        <span :class="{ 'app-numbers--on': plan.conflicts.length > 0 }"><b>{{ plan.conflicts.length }}</b> {{ t("import.different", { count: plan.conflicts.length }) }}</span>
        <span><b>{{ plan.identicalCount }}</b> {{ t("import.identical", { count: plan.identicalCount }) }}</span>
      </div>
      <template v-if="plan.conflicts.length">
        <h3 class="app-heading">{{ t("import.forDifferent", { count: plan.conflicts.length }) }}</h3>
        <div class="nf-choices app-import" role="radiogroup" :aria-label="t('import.forDifferent', { count: plan.conflicts.length })">
          <label v-for="option in choices" :key="option.id" class="nf-choice">
            <input v-model="choice" type="radio" name="import" :value="option.id"><span class="nf-choice__text"><strong>{{ option.title }}</strong><span>{{ option.text }}</span></span>
          </label>
          <template v-if="choice === 'each'">
            <hr>
            <div v-for="conflict in plan.conflicts" :key="conflict.key" class="app-conflict" :style="noteColorStyle(conflict.existingNote['tag-colour'])">
              <span>
                <strong>{{ getNoteTitle(conflict.existingNote) || uiText("note.untitled") }}</strong>
                <small>
                  {{ t("import.dates", { here: showNoteDate(conflict.existingNote), file: showNoteDate(conflict.importedNote) }) }} ·
                  <button type="button" class="nf-link" :aria-expanded="comparing === conflict.key" @click="comparing = comparing === conflict.key ? null : conflict.key">{{ t("import.compare") }}</button>
                </small>
              </span>
              <NfScopeSwitch :model-value="each.get(conflict.key) ?? 'skip'" :options="eachOptions" :label="getNoteTitle(conflict.existingNote)" @update:model-value="each.set(conflict.key, $event)" />
              <div v-if="comparing === conflict.key" class="app-conflict__texts">
                <div><b>{{ t("import.compareHere") }}</b><Compare :note="conflict.existingNote" :other="conflict.importedNote" side /></div>
                <div><b>{{ t("import.compareFile") }}</b><Compare :note="conflict.importedNote" :other="conflict.existingNote" side /></div>
              </div>
            </div>
          </template>
        </div>
      </template>
    </template>
    <NfProgress v-if="busy" :label="t('import.busy')" />
    <template #actions>
      <NfButton variant="secondary" :disabled="busy" @click="emit('close')">{{ uiText("action.cancel") }}</NfButton>
      <NfButton type="submit" icon="import" :disabled="busy || (file !== null && !plan)">{{ t(plan ? "import.submit" : "import.choose") }}</NfButton>
    </template>
  </NfDialog>
</template>
