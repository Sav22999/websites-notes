<script setup lang="ts">
/** Two operations of the account that need the password and then a code sent by email: new password, deletion */
import { NfButton, NfDialog, NfField, NfNotice, uiText } from "@notefox/ui";
import { computed, reactive, ref, shallowRef } from "vue";
import { useEngine } from "../app";
import { describeError } from "../errors";
import { notify } from "../notify";
import { t } from "../texts";

const props = defineProps<{ action: "password" | "delete" }>();
const emit = defineEmits<{ close: [] }>();
const { engine, state } = useEngine();
const form = reactive({ password: "", next: "", repeat: "", code: "" });
const step = ref<"password" | "code">("password");
const busy = ref(false);
const tried = ref(false);
const error = shallowRef<{ title: string; text: string } | null>(null);
const isDelete = props.action === "delete";
const email = state.account?.email ?? "";
const name = state.account?.username || email;
const isStrong = computed(() => form.next.length >= 8 && /[a-z]/.test(form.next) && /[A-Z]/.test(form.next) && /\d/.test(form.next) && /[^A-Za-z0-9]/.test(form.next));

async function send() {
  tried.value = true;
  if (step.value === "password" && !isDelete && (!isStrong.value || form.next !== form.repeat)) return;
  busy.value = true;
  error.value = null;
  const answer = await (step.value === "password"
    ? isDelete ? engine.account.requestDeletion(form.password) : engine.account.requestPasswordChange(form.password, form.next)
    : isDelete ? engine.confirmDeletion(form.password, form.code) : engine.account.confirmPasswordChange(form.password, form.next, form.code));
  busy.value = false;
  if (!answer.ok) error.value = describeError(answer.code);
  else if (step.value === "password") step.value = "code";
  else {
    notify(t(isDelete ? "account.deleted" : "account.changed"), isDelete ? t("account.deletedText") : undefined);
    emit("close");
  }
}
</script>

<template>
  <NfDialog :width="440" :title="isDelete ? t('account.deleteTitle', { name }) : t('account.password')" :back="step === 'code'" :busy="busy" @back="step = 'password'" @close="emit('close')" @submit="send">
    <template v-if="step === 'password'">
      <p>{{ isDelete ? t("account.deleteText") : t("account.passwordText") }}</p>
      <NfNotice v-if="error" kind="danger" :title="error.title">{{ error.text }}</NfNotice>
      <NfField v-model="form.password" :label="t(isDelete ? 'signin.newPassword' : 'account.oldPassword')" type="password" autocomplete="current-password" autofocus required :disabled="busy" />
      <template v-if="!isDelete">
        <NfField v-model="form.next" :label="t('account.newPassword')" type="password" autocomplete="new-password" required :help="t('signin.newPasswordHelp')" :error="tried && !isStrong ? t('signin.newPasswordHelp') : ''" :disabled="busy" />
        <NfField v-model="form.repeat" :label="t('signin.repeat')" type="password" autocomplete="new-password" required :error="tried && form.repeat !== form.next ? t('signin.different') : ''" :disabled="busy" />
      </template>
    </template>
    <template v-else>
      <p>{{ t("account.codeText", { email }) }}</p>
      <NfNotice v-if="error" kind="danger" :title="error.title">{{ error.text }}</NfNotice>
      <NfField v-model="form.code" :label="t('account.code')" autocomplete="one-time-code" autofocus required :disabled="busy" />
    </template>
    <template #actions>
      <NfButton variant="secondary" :disabled="busy" @click="emit('close')">{{ uiText("action.cancel") }}</NfButton>
      <NfButton type="submit" :variant="isDelete ? 'danger' : 'primary'" :disabled="busy || !form.password || (step === 'code' && !form.code.trim())">
        {{ step === "password" ? t("signin.continue") : t(isDelete ? "account.deleteConfirm" : "account.change") }}
      </NfButton>
    </template>
  </NfDialog>
</template>
