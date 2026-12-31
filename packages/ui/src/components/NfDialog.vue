<script setup lang="ts">
import { ref, useId } from "vue";
import NfIconButton from "./NfIconButton.vue";
import { useFocusTrap } from "../composables/focus-trap";
import { uiText } from "../texts";

withDefaults(defineProps<{
  title: string;
  width?: 440 | 520 | 780;
  /** Arrow to the previous step, only in the windows with more steps */
  back?: boolean;
  /** While something is running the window cannot be closed */
  busy?: boolean;
}>(), { width: 520 });
const emit = defineEmits<{ close: []; back: []; submit: [] }>();

const root = ref<HTMLElement>();
const titleId = useId();
useFocusTrap(root);
</script>

<template>
  <Teleport to=".nf">
    <div class="nf-backdrop nf-backdrop--screen" @keydown.esc.stop.prevent="!busy && emit('close')" @pointerdown.self="!busy && emit('close')">
      <form
        ref="root" class="nf-dialog" role="dialog" aria-modal="true" :aria-labelledby="titleId" tabindex="-1" :style="{ maxWidth: `${width}px` }"
        @submit.prevent="emit('submit')"
      >
        <div class="nf-dialog__head">
          <NfIconButton v-if="back" icon="left" :label="uiText('action.back')" @click="emit('back')" />
          <h2 :id="titleId">{{ title }}</h2>
          <NfIconButton icon="close" :label="uiText('action.close')" :disabled="busy" @click="emit('close')" />
        </div>
        <slot />
        <div v-if="$slots.actions" class="nf-dialog__actions"><slot name="actions" /></div>
      </form>
    </div>
  </Teleport>
</template>
