<script setup lang="ts">
import { ref } from "vue";
import { NfButton, NfField, NfNotice } from "@notefox/ui";
import type { ApiResult } from "@notefox/core";
import { session } from "../app/notefox";
import { text } from "../texts";
import { describeError } from "../texts/errors";

/** Password first, then the code sent by email: change of the password, two-factor authentication, deletion of the account */
const props = defineProps<{
  passwordLabel: string;
  newPassword?: boolean;
  confirm: string;
  danger?: boolean;
  request: (password: string, newPassword: string) => Promise<ApiResult>;
  /** Without it the password is enough */
  verify?: (password: string, newPassword: string, code: string) => Promise<ApiResult>;
}>();
const emit = defineEmits<{ done: [] }>();

const password = ref("");
const next = ref("");
const code = ref("");
const isCodeSent = ref(false);
const isBusy = ref(false);
const error = ref<{ title: string; help?: string } | null>(null);

async function submit() {
  if (props.newPassword && next.value.length < 8) {
    error.value = { title: text("password.short") };
    return;
  }
  isBusy.value = true;
  error.value = null;
  const answer = isCodeSent.value ? await props.verify!(password.value, next.value, code.value) : await props.request(password.value, next.value);
  isBusy.value = false;
  // 452: the code which was already sent is still good
  if (!answer.ok && !(answer.code === 452 && !isCodeSent.value)) error.value = describeError(answer.code);
  else if (!isCodeSent.value && props.verify) isCodeSent.value = true;
  else emit("done");
}
</script>

<template>
  <form class="nf-sign-in" @submit.prevent="submit">
    <NfNotice v-if="error" kind="danger" :title="error.title">{{ error.help }}</NfNotice>
    <template v-if="!isCodeSent">
      <NfField v-model="password" :label="passwordLabel" type="password" autocomplete="current-password" required :disabled="isBusy" />
      <NfField v-if="newPassword" v-model="next" :label="text('password.new')" type="password" autocomplete="new-password" :help="text('password.help')" required :disabled="isBusy" />
    </template>
    <template v-else>
      <p class="nf-sign-in__text">{{ text("code.text", { email: session?.email ?? "" }) }}</p>
      <NfField v-model="code" :label="text('code.label')" autocomplete="one-time-code" autocapitalize="characters" autofocus required :disabled="isBusy" />
    </template>
    <NfButton type="submit" wide :variant="danger ? 'danger' : 'primary'" :disabled="isBusy || !password || (isCodeSent && !code.trim())">
      {{ isBusy ? text("plan.busy") : isCodeSent || !verify ? confirm : text("password.send") }}
    </NfButton>
  </form>
</template>
