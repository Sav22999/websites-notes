<script setup lang="ts">
import { onBeforeUnmount } from "vue";
import { NfDialog } from "@notefox/ui";
import { openLayer } from "../app/navigation";

/** NfDialog which also closes with the back gesture of the phone. On touch it opens from the bottom */
withDefaults(defineProps<{ title: string; busy?: boolean; width?: 440 | 520 | 780 }>(), { width: 520 });
const emit = defineEmits<{ close: []; submit: [] }>();
onBeforeUnmount(openLayer(() => emit("close")));
</script>

<template>
  <NfDialog :title="title" :busy="busy" :width="width" @close="emit('close')" @submit="emit('submit')">
    <slot />
    <template v-if="$slots.actions" #actions><slot name="actions" /></template>
  </NfDialog>
</template>
