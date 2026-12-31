<script setup lang="ts">
import { NfIconButton, uiText } from "@notefox/ui";
import { back as goBack } from "../app/navigation";

/** Top of a screen: the title is large in the four sections, under the arrow in the others */
defineProps<{ title?: string; back?: boolean }>();
</script>

<template>
  <header class="m-header">
    <NfIconButton v-if="back" icon="left" filled :label="uiText('action.back')" @click="goBack()" />
    <h1 v-else-if="title">{{ title }}</h1>
    <slot />
    <div v-if="$slots.actions" class="m-header__actions"><slot name="actions" /></div>
  </header>
  <h1 v-if="back && title" class="m-page-title">{{ title }}</h1>
</template>
