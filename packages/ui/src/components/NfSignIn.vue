<script setup lang="ts">
import { ref, watch } from "vue";
import NfButton from "./NfButton.vue";
import NfField from "./NfField.vue";
import NfNotice from "./NfNotice.vue";
import savaccountLogo from "../logos/savaccount.svg";
import { uiText } from "../texts";

const props = defineProps<{
  /** After the password the account asks the code sent by email */
  step?: "login" | "code";
  busy?: boolean;
  error?: string;
  errorHelp?: string;
  email?: string;
  /** The device already has notes: say that they are merged. Never at the first start. */
  hasNotes?: boolean;
  /** Offer to go on without an account */
  later?: boolean;
  hideTitle?: boolean;
}>();
defineEmits<{
  savaccount: [];
  login: [credentials: { email: string; password: string }];
  code: [code: string];
  resend: [];
  back: [];
  register: [];
  later: [];
}>();

const email = ref(props.email ?? "");
const password = ref("");
const code = ref("");
watch(() => props.step, (step) => {
  code.value = "";
  // The password is not needed any more
  if (step === "code") password.value = "";
});
</script>

<template>
  <form v-if="step === 'code'" class="nf-sign-in" @submit.prevent="$emit('code', code.trim())">
    <h2>{{ uiText("signin.codeTitle") }}</h2>
    <p class="nf-sign-in__text">{{ uiText("signin.codeText", { email }) }}</p>
    <NfNotice v-if="error" kind="danger" :title="error">{{ errorHelp }}</NfNotice>
    <NfField v-model="code" :label="uiText('signin.code')" autocomplete="one-time-code" autocapitalize="characters" autofocus required :disabled="busy" />
    <NfButton type="submit" wide :disabled="busy || !code.trim()">{{ uiText(busy ? "signin.verifying" : "signin.verify") }}</NfButton>
    <div class="nf-sign-in__links">
      <button type="button" class="nf-link" :disabled="busy" @click="$emit('resend')">{{ uiText("signin.resend") }}</button>
      <button type="button" class="nf-link" :disabled="busy" @click="$emit('back')">{{ uiText("signin.changeEmail") }}</button>
    </div>
  </form>
  <form v-else class="nf-sign-in" @submit.prevent="$emit('login', { email: email.trim(), password })">
    <h2 v-if="!hideTitle">{{ uiText("signin.title") }}</h2>
    <NfNotice v-if="error" kind="danger" :title="error">{{ errorHelp }}</NfNotice>
    <NfButton variant="secondary" wide :disabled="busy" @click="$emit('savaccount')">
      <template #icon><img class="nf-brand" :src="savaccountLogo" alt="" width="26" height="26"></template>{{ uiText("signin.savaccount") }}
    </NfButton>
    <div class="nf-or">{{ uiText("signin.or") }}</div>
    <NfField v-model="email" :label="uiText('signin.email')" type="email" autocomplete="username" required :disabled="busy" />
    <NfField v-model="password" :label="uiText('signin.password')" type="password" autocomplete="current-password" required :disabled="busy" />
    <NfButton type="submit" wide :disabled="busy">{{ uiText(busy ? "signin.busy" : "signin.submit") }}</NfButton>
    <p>{{ uiText("signin.noAccount") }} <button type="button" class="nf-link" @click="$emit('register')">{{ uiText("signin.register") }}</button></p>
    <p v-if="hasNotes">{{ uiText("signin.merge") }}</p>
    <div v-if="later" class="nf-later">
      <span><strong>{{ uiText("signin.laterTitle") }}</strong>{{ uiText("signin.laterText") }}</span>
      <NfButton variant="secondary" @click="$emit('later')">{{ uiText("signin.later") }}</NfButton>
    </div>
  </form>
</template>
