<script setup lang="ts">
import { ref, useId } from "vue";
import NfIcon from "./NfIcon.vue";
import NfSelect, { type SelectOption } from "./NfSelect.vue";

defineOptions({ inheritAttrs: false });
withDefaults(defineProps<{
  label: string;
  modelValue?: string;
  type?: string;
  help?: string;
  error?: string;
  /** With options it is a choice in a list */
  options?: SelectOption[];
}>(), { type: "text" });
defineEmits<{ "update:modelValue": [value: string] }>();

const note = useId();
const name = useId();
const input = ref<{ focus: () => void }>();
defineExpose({ focus: () => input.value?.focus() });
</script>

<template>
  <!-- A list is not inside a <label>: a click on the name would open it -->
  <component :is="options ? 'div' : 'label'" class="nf-field" :class="{ 'nf-field--error': error }">
    <span v-if="options" :id="name" @click="input?.focus()">{{ label }}</span><template v-else>{{ label }}</template>
    <NfSelect
      v-if="options" ref="input" v-bind="$attrs" :options="options" :model-value="modelValue" :aria-labelledby="name" :aria-invalid="error ? true : undefined"
      :aria-describedby="help || error ? note : undefined" @update:model-value="$emit('update:modelValue', $event)"
    />
    <input
      v-else ref="input" v-bind="$attrs" :type="type" :value="modelValue" :aria-invalid="error ? true : undefined"
      :aria-describedby="help || error ? note : undefined" @input="$emit('update:modelValue', ($event.target as HTMLInputElement).value)"
    >
    <small v-if="error || help" :id="note" :role="error ? 'alert' : undefined">
      <NfIcon v-if="error" name="warning" :size="16" />{{ error || help }}
    </small>
  </component>
</template>
