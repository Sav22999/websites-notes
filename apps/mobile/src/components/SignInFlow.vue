<script setup lang="ts">
import { computed, onMounted, ref, watch } from "vue";
import { NfButton, NfChoiceList, NfField, NfNotice, NfProgress, NfSignIn, uiText } from "@notefox/ui";
import type { ApiResult, Session, SignInResult } from "@notefox/core";
import { account, allNotes, allowOtherNotes, clearDevice, hasNotesOfAnotherAccount } from "../app/notefox";
import { cancelSavAccount, isWaiting, savAccountResult, startSavAccount } from "../app/savaccount";
import { text } from "../texts";
import { describeError } from "../texts/errors";

/** Every way to enter: SavAccount, email and password with the code by email, and the sign-up */
const props = defineProps<{ start?: "login" | "signup"; hasNotes?: boolean; hideTitle?: boolean }>();
const emit = defineEmits<{ done: [session: Session] }>();

type Step = "login" | "code" | "signup" | "signup-code" | "link" | "password" | "savaccount-signup" | "other-account";
const step = ref<Step>(props.start ?? "login");
const isBusy = ref(false);
const error = ref<{ title: string; help?: string } | null>(null);
const email = ref("");
const password = ref("");
const username = ref("");
const code = ref("");
let loginId = "";
let ticket = "";
let signedIn: Session | null = null;
const otherNotes = ref<"merge" | "remove">("merge");

async function run<Result>(action: () => Promise<Result>): Promise<Result | undefined> {
  isBusy.value = true;
  error.value = null;
  try {
    return await action();
  } catch {
    error.value = describeError(500);
  } finally {
    isBusy.value = false;
  }
}

function goTo(next: Step) {
  step.value = next;
  error.value = null;
  code.value = "";
}

function finish(session: Session) {
  password.value = "";
  signedIn = session;
  if (hasNotesOfAnotherAccount(session)) goTo("other-account");
  else emit("done", session);
}

function read(result: SignInResult | undefined) {
  if (!result) return;
  if (result.step === "signed-in") finish(result.session);
  else if (result.step === "code") {
    loginId = result.loginId;
    goTo("code");
  } else if (result.step === "error") {
    // The account exists but its sign-up was never completed: ask its code
    if (result.code === 411 && step.value === "login") void resend("signup-code");
    else error.value = describeError(result.code);
  } else {
    ({ ticket } = result);
    email.value = result.email;
    username.value = result.name.replace(/\s+/g, "").toLowerCase();
    password.value = "";
    goTo(result.step === "signup" ? "savaccount-signup" : result.step);
  }
}

async function login(credentials: { email: string; password: string }) {
  ({ email: email.value, password: password.value } = credentials);
  read(await run(() => account.signIn(credentials.email, credentials.password)));
}
async function confirmCode(value: string) {
  read(await run(() => account.confirmSignIn(loginId, email.value, password.value, value)));
}
async function resend(next?: "signup-code") {
  const answer: ApiResult | undefined = await run(() => (step.value === "code" ? account.resendSignInCode(loginId, email.value, password.value) : account.resendSignUpCode(email.value, password.value)));
  if (next) goTo(next);
  if (answer && !answer.ok) error.value = describeError(answer.code);
}
async function signUp() {
  if (password.value.length < 8) {
    error.value = { title: text("password.short") };
    return;
  }
  const answer = await run(() => account.signUp(username.value.trim(), email.value.trim(), password.value));
  if (answer?.ok) goTo("signup-code");
  else if (answer) error.value = describeError(answer.code);
}
async function confirmSignUp() {
  const answer = await run(() => account.confirmSignUp(email.value.trim(), password.value, code.value));
  // Already verified: it only has to sign in
  if (answer && (answer.ok || answer.code === 414)) read(await run(() => account.signIn(email.value.trim(), password.value)));
  else if (answer) error.value = describeError(answer.code);
}
async function openSavAccount() {
  const failed = await run(startSavAccount);
  if (failed) error.value = describeError(failed);
}
async function answerTicket() {
  read(await run(() => (step.value === "savaccount-signup" ? account.signUpWithSavAccount(ticket, username.value.trim(), password.value) : account.linkSavAccount(ticket, password.value))));
}
async function answerOtherNotes() {
  if (otherNotes.value === "remove") await run(clearDevice);
  else allowOtherNotes();
  emit("done", signedIn!);
}

watch(savAccountResult, (result) => {
  if (!result) return;
  savAccountResult.value = null;
  read(result);
});
onMounted(() => {
  if (!savAccountResult.value) return;
  const result = savAccountResult.value;
  savAccountResult.value = null;
  read(result);
});
const isTicket = computed(() => ["link", "password", "savaccount-signup"].includes(step.value));
</script>

<template>
  <div v-if="isWaiting" class="nf-sign-in">
    <h2>{{ text("savaccount.waiting") }}</h2>
    <p class="nf-sign-in__text">{{ text("savaccount.waitingText") }}</p>
    <NfProgress :label="text('savaccount.waiting')" />
    <NfButton variant="secondary" wide @click="cancelSavAccount">{{ text("savaccount.cancel") }}</NfButton>
  </div>
  <NfSignIn
    v-else-if="step === 'login' || step === 'code'" :step="step" :busy="isBusy" :error="error?.title" :error-help="error?.help" :email="email" :has-notes="hasNotes" :hide-title="hideTitle"
    @login="login" @code="confirmCode" @resend="resend()" @back="goTo('login')" @register="goTo('signup')" @savaccount="openSavAccount"
  />
  <form v-else-if="step === 'signup'" class="nf-sign-in" @submit.prevent="signUp">
    <h2>{{ text("signup.title") }}</h2>
    <p class="nf-sign-in__text">{{ text("signup.text") }}</p>
    <NfNotice v-if="error" kind="danger" :title="error.title">{{ error.help }}</NfNotice>
    <NfField v-model="username" :label="text('signup.username')" autocomplete="username" autocapitalize="off" required :disabled="isBusy" />
    <NfField v-model="email" :label="text('account.email')" type="email" autocomplete="email" required :disabled="isBusy" />
    <NfField v-model="password" :label="text('twoFactor.password')" type="password" autocomplete="new-password" :help="text('password.help')" required :disabled="isBusy" />
    <NfButton type="submit" wide :disabled="isBusy">{{ text(isBusy ? "signup.busy" : "signup.submit") }}</NfButton>
    <p>{{ text("signup.help") }}</p>
    <p>{{ text("signup.already") }} <button type="button" class="nf-link" @click="goTo('login')">{{ text("signup.signIn") }}</button></p>
  </form>
  <form v-else-if="step === 'signup-code'" class="nf-sign-in" @submit.prevent="confirmSignUp">
    <h2>{{ text("signup.title") }}</h2>
    <p class="nf-sign-in__text">{{ text("code.text", { email }) }}</p>
    <NfNotice v-if="error" kind="danger" :title="error.title">{{ error.help }}</NfNotice>
    <NfField v-model="code" :label="text('code.label')" autocomplete="one-time-code" autocapitalize="characters" autofocus required :disabled="isBusy" />
    <NfButton type="submit" wide :disabled="isBusy || !code.trim()">{{ text("signup.submit") }}</NfButton>
    <div class="nf-sign-in__links"><button type="button" class="nf-link" :disabled="isBusy" @click="resend()">{{ uiText("signin.resend") }}</button></div>
  </form>
  <form v-else-if="isTicket" class="nf-sign-in" @submit.prevent="answerTicket">
    <h2>{{ text(step === "link" ? "savaccount.link" : step === "password" ? "savaccount.password" : "savaccount.signup") }}</h2>
    <p class="nf-sign-in__text">{{ text(step === "link" ? "savaccount.linkText" : step === "password" ? "savaccount.passwordText" : "savaccount.signupText", { email }) }}</p>
    <NfNotice v-if="error" kind="danger" :title="error.title">{{ error.help }}</NfNotice>
    <NfField v-if="step === 'savaccount-signup'" v-model="username" :label="text('signup.username')" autocomplete="username" autocapitalize="off" required :disabled="isBusy" />
    <NfField
      v-model="password" :label="text('twoFactor.password')" type="password" :autocomplete="step === 'savaccount-signup' ? 'new-password' : 'current-password'"
      :help="step === 'savaccount-signup' ? text('password.help') : undefined" required :disabled="isBusy"
    />
    <NfButton type="submit" wide :disabled="isBusy">{{ text(isBusy ? "plan.busy" : "savaccount.continue") }}</NfButton>
    <div class="nf-sign-in__links"><button type="button" class="nf-link" @click="goTo('login')">{{ text("savaccount.cancel") }}</button></div>
  </form>
  <form v-else class="nf-sign-in" @submit.prevent="answerOtherNotes">
    <h2>{{ text("other.title") }}</h2>
    <p class="nf-sign-in__text">{{ text("other.text", { count: allNotes.length }) }}</p>
    <NfChoiceList
      v-model="otherNotes" :label="text('other.title')"
      :options="[{ value: 'merge', title: text('other.merge'), text: text('other.mergeText', { email: account.session?.email ?? '' }) }, { value: 'remove', title: text('other.remove'), text: text('other.removeText') }]"
    />
    <NfButton type="submit" wide :disabled="isBusy">{{ text("other.confirm") }}</NfButton>
  </form>
</template>
