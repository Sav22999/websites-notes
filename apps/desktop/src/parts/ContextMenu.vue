<script setup lang="ts">
import { NfMenu, type MenuItem } from "@notefox/ui";
import { nextTick, onBeforeUnmount, onMounted, ref } from "vue";

/** Menu of the right button, where the pointer is */
const props = defineProps<{ x: number; y: number; items: MenuItem[]; label: string }>();
const emit = defineEmits<{ select: [id: string]; close: [] }>();
const root = ref<HTMLElement>();
const position = ref({ left: props.x, top: props.y });
const onPointer = (event: Event) => { if (!root.value?.contains(event.target as Node)) emit("close"); };
const onKey = (event: KeyboardEvent) => { if (event.key === "Escape") emit("close"); };
onMounted(async () => {
  addEventListener("pointerdown", onPointer, true);
  addEventListener("keydown", onKey, true);
  await nextTick();
  const { offsetWidth, offsetHeight } = root.value!;
  position.value = { left: Math.max(8, Math.min(props.x, innerWidth - offsetWidth - 8)), top: Math.max(8, Math.min(props.y, innerHeight - offsetHeight - 8)) };
  root.value!.querySelector("button")?.focus();
});
onBeforeUnmount(() => {
  removeEventListener("pointerdown", onPointer, true);
  removeEventListener("keydown", onKey, true);
});
</script>

<template>
  <Teleport to=".nf">
    <div ref="root" class="nf-floating" :style="{ left: `${position.left}px`, top: `${position.top}px` }">
      <NfMenu :items="items" :label="label" @select="emit('close'); emit('select', $event)" />
    </div>
  </Teleport>
</template>
