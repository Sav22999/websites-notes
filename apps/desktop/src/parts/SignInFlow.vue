<script setup lang="ts">
/** Every step to enter the account, or to create one */
import type { SignInResult } from "@notefox/core";
import { NfButton, NfField, NfNotice, NfSignIn } from "@notefox/ui";
import { computed, onBeforeUnmount, onMounted, reactive, ref, shallowRef } from "vue";
import { useEngine } from "../app";
import { describeError } from "../errors";
import { notify } from "../notify";
import { t } from "../texts";
import { onSavAccountResult } from "./savaccount";

type Step = "login" | "code" | "browser" | "link" | "password" | "signup" | "sav-signup" | "signup-code";
defineProps<{ later?: boolean; hideTitle?: boolean }>();
const emit = defineEmits<{ done: []; later: [] }>();
const { platform, engine, state } = useEngine();

const step = ref<Step>("login");
const busy = ref(false);
const error = shallowRef<{ title: string; text: string } | null>(null);
const form = reactive({ username: "", email: state.account?.email ?? "", password: "", repeat: "", code: "" });
/** Kept only between the password and the code */
let loginId = "";
let ticket = "";
const hasNotes = computed(() => (state.revision, engine.store.list().length > 0) && !state.account);

function go(next: Step) {
  step.value = next;
  error.value = null;
  form.code = "";
  form.repeat = "";
  if (next === "login" || next === "signup" || next === "browser" || next === "link" || next === "password") form.password = "";
}
function fail(code: number) {
  error.value = describeError(code);
}
async function during<T>(task: () => Promise<T>): Promise<T | undefined> {
  if (busy.value) return undefined;
  busy.value = true;
  error.value = null;
  try {
    return await task();
  } catch (reason) {
    console.error("[account]", reason);
    fail(0);
    return undefined;
  } finally {
    busy.value = false;
  }
}

function follow(result: SignInResult | undefined | null) {
  if (!result) return;
  if (result.step === "signed-in") {
    Object.assign(form, { password: "", repeat: "", code: "" });
    notify(t("signin.welcome"), result.session.username || result.session.email);
    emit("done");
  } else if (result.step === "code") {
    ({ loginId } = result);
    const { password } = form;
    go("code");
    form.password = password;
  } else if (result.step === "error") {
    if (step.value === "browser") step.value = "login";
    fail(result.code);
  } else {
    ({ ticket } = result);
    form.email = result.email;
    form.username = result.name;
    go(result.step === "signup" ? "sav-signup" : result.step);
  }
}

const login = ({ email, password }: { email: string; password: string }) => {
  Object.assign(form, { email, password });
  return during(() => engine.signIn(email, password)).then(follow);
};
const sendCode = (code: string) => during(() => engine.confirmSignIn(loginId, form.email, form.password, code)).then(follow);
async function resend() {
  const answer = await during(() => (step.value === "code" ? engine.account.resendSignInCode(loginId, form.email, form.password) : engine.account.resendSignUpCode(form.email, form.password)));
  if (answer?.ok) notify(t("signin.codeSent"), undefined, "info");
  else if (answer) fail(answer.code);
}

async function savaccount() {
  const answer = await during(() => engine.startSavAccount());
  if (!answer) return;
  if (answer.code === 200) go("browser");
  else fail(answer.code);
}
function leaveBrowser() {
  engine.cancelSavAccount();
  go("login");
}
const link = () => during(() => engine.linkSavAccount(ticket, form.password)).then(follow);

/** The rules of the extension: the password encrypts the notes */
const isStrong = (password: string) => password.length >= 8 && /[a-z]/.test(password) && /[A-Z]/.test(password) && /\d/.test(password) && /[^A-Za-z0-9]/.test(password);
const tried = ref(false);
const passwordError = computed(() => (tried.value && !isStrong(form.password) ? t("signin.newPasswordHelp") : ""));
const repeatError = computed(() => (tried.value && form.repeat !== form.password ? t("signin.different") : ""));
async function signUp() {
  tried.value = true;
  if (!form.username.trim() || !isStrong(form.password) || form.repeat !== form.password) return;
  if (step.value === "sav-signup") return follow(await during(() => engine.signUpWithSavAccount(ticket, form.username.trim(), form.password)));
  const answer = await during(() => engine.account.signUp(form.username.trim(), form.email.trim(), form.password));
  if (!answer) return;
  if (!answer.ok) return fail(answer.code);
  step.value = "signup-code";
  form.code = "";
}
async function confirmSignUp() {
  const answer = await during(() => engine.account.confirmSignUp(form.email.trim(), form.password, form.code));
  if (!answer) return;
  if (!answer.ok) return fail(answer.code);
  follow(await during(() => engine.signIn(form.email.trim(), form.password)));
}

let stop: (() => void) | undefined;
onMounted(() => { stop = onSavAccountResult(follow); });
onBeforeUnmount(() => {
  stop?.();
  engine.cancelSavAccount();
});
</script>

<template>
  <NfSignIn
    v-if="step === 'login' || step === 'code'" :step="step" :busy="busy" :error="error?.title" :error-help="error?.text" :email="form.email" :has-notes="hasNotes" :later="later" :hide-title="hideTitle"
    @login="login" @code="sendCode" @resend="resend" @back="go('login')" @register="tried = false; go('signup')" @savaccount="savaccount" @later="emit('later')"
  />
  <div v-else-if="step === 'browser'" class="nf-sign-in">
    <h2>{{ t("signin.browserTitle") }}</h2>
    <p class="nf-sign-in__text">{{ t("signin.browserText") }}</p>
    <NfNotice v-if="error" kind="danger" :title="error.title">{{ error.text }}</NfNotice>
    <NfButton variant="secondary" icon="external-link" wide :disabled="busy" @click="savaccount">{{ t("signin.reopen") }}</NfButton>
    <div class="nf-sign-in__links"><button type="button" class="nf-link" @click="leaveBrowser">{{ t("signin.otherWay") }}</button></div>
  </div>
  <form v-else-if="step === 'link' || step === 'password'" class="nf-sign-in" @submit.prevent="link">
    <h2>{{ t(step === "link" ? "signin.linkTitle" : "signin.passwordTitle") }}</h2>
    <p class="nf-sign-in__text">{{ step === "link" ? t("signin.linkText", { email: form.email }) : t("signin.passwordText") }}</p>
    <NfNotice v-if="error" kind="danger" :title="error.title">{{ error.text }}</NfNotice>
    <NfField v-model="form.password" :label="t('signin.newPassword')" type="password" autocomplete="current-password" autofocus required :disabled="busy" />
    <NfButton type="submit" wide :disabled="busy || !form.password">{{ t("signin.continue") }}</NfButton>
    <div class="nf-sign-in__links"><button type="button" class="nf-link" :disabled="busy" @click="go('login')">{{ t("signin.otherWay") }}</button></div>
  </form>
  <form v-else-if="step === 'signup' || step === 'sav-signup'" class="nf-sign-in" novalidate @submit.prevent="signUp">
    <h2>{{ t("signin.signupTitle") }}</h2>
    <p class="nf-sign-in__text">{{ t(step === "signup" ? "signin.signupText" : "signin.savSignupText") }}</p>
    <NfNotice v-if="error" kind="danger" :title="error.title">{{ error.text }}</NfNotice>
    <NfField v-model="form.username" :label="t('signin.username')" autocomplete="nickname" maxlength="60" required :help="t('signin.usernameHelp')" :disabled="busy" />
    <NfField v-if="step === 'signup'" v-model="form.email" label="Email" type="email" autocomplete="email" required :disabled="busy" />
    <NfField v-model="form.password" :label="t('signin.newPassword')" type="password" autocomplete="new-password" required :help="t('signin.newPasswordHelp')" :error="passwordError" :disabled="busy" />
    <NfField v-model="form.repeat" :label="t('signin.repeat')" type="password" autocomplete="new-password" required :error="repeatError" :disabled="busy" />
    <NfButton type="submit" wide :disabled="busy || !form.username.trim() || !form.password || (step === 'signup' && !form.email.includes('@'))">{{ t(busy ? "signin.creating" : "signin.create") }}</NfButton>
    <p>
      {{ t("signin.termsStart") }} <button type="button" class="nf-link" @click="platform.openUrl('https://www.notefox.eu/terms/')">{{ t("signin.terms") }}</button>
      {{ t("signin.termsAnd") }}<button type="button" class="nf-link" @click="platform.openUrl('https://www.notefox.eu/privacy/')">{{ t("signin.privacy") }}</button>
    </p>
    <p>{{ t("signin.haveAccount") }} <button type="button" class="nf-link" :disabled="busy" @click="go('login')">{{ t("signin.title") }}</button></p>
  </form>
  <form v-else class="nf-sign-in" @submit.prevent="confirmSignUp">
    <h2>{{ t("signin.signupTitle") }}</h2>
    <p class="nf-sign-in__text">{{ t("signin.signupCode", { email: form.email }) }}</p>
    <NfNotice v-if="error" kind="danger" :title="error.title">{{ error.text }}</NfNotice>
    <NfField v-model="form.code" :label="t('signin.code')" autocomplete="one-time-code" autofocus required :disabled="busy" />
    <NfButton type="submit" wide :disabled="busy || !form.code.trim()">{{ t("signin.continue") }}</NfButton>
    <div class="nf-sign-in__links"><button type="button" class="nf-link" :disabled="busy" @click="resend">{{ t("signin.resend") }}</button></div>
  </form>
</template>
