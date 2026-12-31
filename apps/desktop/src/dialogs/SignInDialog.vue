<script setup lang="ts">
import { NfDialog } from "@notefox/ui";
import SignInFlow from "../parts/SignInFlow.vue";
import { t } from "../texts";

const emit = defineEmits<{ close: [] }>();
</script>

<template>
  <!-- The steps are forms themselves: the window has no buttons of its own -->
  <NfDialog :width="440" :title="t('signin.title')" @close="emit('close')"><SignInFlow hide-title @done="emit('close')" /></NfDialog>
</template>
