<script setup lang="ts">
import { computed, onBeforeUnmount, ref, watch } from "vue";
import { NfButton, NfIcon, NfIconButton, formatNoteDate, uiText } from "@notefox/ui";
import { getSiteName, parseSnapshotDate, type NoteRef, type Screenshot } from "@notefox/core";
import ScreenshotImage from "./ScreenshotImage.vue";
import { ask } from "../app/messages";
import { openLayer } from "../app/navigation";
import { screenshots } from "../app/notefox";
import { shareImage } from "../native/share";
import { text } from "../texts";

const props = defineProps<{ note: NoteRef; images: Screenshot[]; start: number }>();
const emit = defineEmits<{ close: [] }>();
onBeforeUnmount(openLayer(() => emit("close")));

const index = ref(props.start);
const image = computed(() => props.images[index.value]);
watch(() => props.images.length, (length) => {
  if (length === 0) emit("close");
  else index.value = Math.min(index.value, length - 1);
});
const details = computed(() => [image.value?.page && getSiteName(image.value.page), image.value?.created && formatNoteDate(new Date(parseSnapshotDate(image.value.created)))].filter(Boolean).join(", "));

let touchStart = 0;
function endTouch(event: TouchEvent) {
  const distance = event.changedTouches[0].clientX - touchStart;
  if (Math.abs(distance) < 60) return;
  index.value = Math.min(props.images.length - 1, Math.max(0, index.value + (distance < 0 ? 1 : -1)));
}

async function share() {
  const data = await screenshots.load(image.value.id);
  if (data) await shareImage(data);
}
function remove() {
  const { id } = image.value;
  ask({ title: text("image.detachTitle"), text: text("image.detachText"), confirm: uiText("action.delete"), danger: true, run: () => screenshots.detach(props.note, id) });
}
</script>

<template>
  <Teleport to=".nf">
    <div v-if="image" class="m-viewer" data-theme="dark" role="dialog" aria-modal="true" :aria-label="text('image.count', { index: index + 1, count: images.length })">
      <header>
        <NfIconButton icon="close" filled :label="uiText('action.close')" @click="$emit('close')" />
        <strong>{{ text("image.count", { index: index + 1, count: images.length }) }}</strong>
        <NfIconButton icon="export" filled :label="text('image.share')" @click="share" />
      </header>
      <div class="m-viewer__image" @touchstart.passive="touchStart = $event.changedTouches[0].clientX" @touchend.passive="endTouch">
        <ScreenshotImage :id="image.id" :alt="text('image.count', { index: index + 1, count: images.length })" large />
      </div>
      <p v-if="image.anchor || details"><NfIcon v-if="image.anchor" name="link" :size="20" /><span><strong v-if="image.anchor">{{ text("image.linked") }}</strong>{{ details }}</span></p>
      <footer>
        <template v-if="images.length > 1">
          <NfIconButton icon="left" filled :label="text('image.previous')" :disabled="index === 0" @click="index--" />
          <NfIconButton icon="right" filled :label="text('image.next')" :disabled="index === images.length - 1" @click="index++" />
        </template>
        <NfButton variant="danger-soft" icon="trash" @click="remove">{{ uiText("action.delete") }}</NfButton>
      </footer>
    </div>
  </Teleport>
</template>
