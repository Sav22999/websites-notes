<script setup lang="ts">
import CodeForm from "../../components/CodeForm.vue";
import ScreenHeader from "../../components/ScreenHeader.vue";
import { showMessage } from "../../app/messages";
import { back } from "../../app/navigation";
import { account } from "../../app/notefox";
import { text } from "../../texts";

function finish() {
  back();
  showMessage({ kind: "success", title: text("password.done"), text: text("password.doneText") });
}
</script>

<template>
  <ScreenHeader :title="text('account.password')" back />
  <CodeForm
    :password-label="text('password.current')" new-password :confirm="text('password.confirm')" :request="(password, next) => account.requestPasswordChange(password, next)"
    :verify="(password, next, code) => account.confirmPasswordChange(password, next, code)" @done="finish"
  />
</template>
