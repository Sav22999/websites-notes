<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref } from "vue";
import NfIcon from "./NfIcon.vue";
import { STICKY_THEMES, type StickyTheme } from "../sticky";
import { uiText } from "../texts";

const props = withDefaults(defineProps<{
  title: string;
  theme: StickyTheme;
  /** From 0.2 to 1, for the whole note */
  opacity?: number;
  /** The note in use shows the opacity and the six sheets */
  active?: boolean;
  /** Always on top. Without a value the button is not shown. */
  pinned?: boolean | undefined;
  /** The part of the bar used to move the window, for example with Tauri */
  dragRegion?: boolean;
}>(), { pinned: undefined });
defineEmits<{
  "update:theme": [theme: StickyTheme];
  "update:opacity": [opacity: number];
  "update:pinned": [pinned: boolean];
  open: [];
  minimize: [];
  close: [];
}>();

const percent = computed(() => Math.round((props.opacity ?? 1) * 100));

/** Under this width only Close stays in the bar */
const NARROW = 300;
const root = ref<HTMLElement>();
const narrow = ref(false);
let observer: ResizeObserver | undefined;
onMounted(() => {
  observer = new ResizeObserver(() => { narrow.value = (root.value?.offsetWidth ?? NARROW) < NARROW; });
  observer.observe(root.value!);
});
onBeforeUnmount(() => observer?.disconnect());
</script>

<template>
  <section ref="root" class="nf-sticky" :class="theme !== 'yellow' && `nf-sticky--${theme}`" :style="{ opacity }" :aria-label="uiText('sticky.label', { title })">
    <header class="nf-sticky__bar" :data-tauri-drag-region="dragRegion || undefined">
      <strong :data-tauri-drag-region="dragRegion || undefined">{{ title }}</strong>
      <template v-if="!narrow">
        <button v-if="pinned !== undefined" type="button" :aria-label="uiText('sticky.pin')" :title="uiText('sticky.pin')" :aria-pressed="pinned" @click="$emit('update:pinned', !pinned)"><NfIcon name="pin" :size="17" /></button>
        <button type="button" :aria-label="uiText('sticky.open')" :title="uiText('sticky.open')" @click="$emit('open')"><NfIcon name="external-link" :size="17" /></button>
        <button type="button" :aria-label="uiText('sticky.minimize')" :title="uiText('sticky.minimize')" @click="$emit('minimize')"><NfIcon name="sticky-minimize" :size="17" /></button>
      </template>
      <button type="button" :aria-label="uiText('sticky.close')" :title="uiText('sticky.close')" @click="$emit('close')"><NfIcon name="sticky-close" :size="17" /></button>
    </header>
    <div class="nf-sticky__text"><slot /></div>
    <footer v-if="active" class="nf-sticky__foot">
      <label>
        {{ uiText("sticky.opacity") }}
        <input
          type="range" min="20" max="100" step="5" :value="percent" :style="{ '--value': `${((percent - 20) / 80) * 100}%` }"
          @input="$emit('update:opacity', Number(($event.target as HTMLInputElement).value) / 100)"
        >
        <span>{{ percent }}%</span>
      </label>
      <div role="group" :aria-label="uiText('sticky.theme')">
        <button
          v-for="item in STICKY_THEMES" :key="item" type="button" :style="{ background: `var(--sticky-${item})` }" :aria-label="uiText(`sticky.${item}`)"
          :title="uiText(`sticky.${item}`)" :aria-pressed="item === theme" @click="$emit('update:theme', item)"
        />
      </div>
    </footer>
  </section>
</template>
