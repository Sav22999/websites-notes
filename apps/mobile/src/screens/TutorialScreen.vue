<script setup lang="ts">
import { computed, onBeforeUnmount, ref } from "vue";
import { NfButton, NfIcon, NfIconButton, NfNoteCard, NfScopeSwitch, NfTag, uiText } from "@notefox/ui";
import logo from "@notefox/ui/logos/logo-orange.svg";
import { openLayer } from "../app/navigation";
import { isAndroid } from "../native/platform";
import { deviceName, text, type AppText } from "../texts";

/** Four steps with examples, which are not notes of the user */
const emit = defineEmits<{ done: [] }>();

const step = ref(1);
const title = computed(() => text((step.value === 2 && isAndroid ? "tour.2.titleAndroid" : `tour.${step.value}.title`) as AppText));
const description = computed(() => text((step.value === 2 && isAndroid ? "tour.2.textAndroid" : `tour.${step.value}.text`) as AppText, { device: deviceName() }));
const next = () => (step.value < 4 ? step.value++ : emit("done"));

let release = openLayer(goBack);
function goBack() {
  if (step.value === 1) emit("done");
  else {
    step.value--;
    release = openLayer(goBack);
  }
}
onBeforeUnmount(() => release());

const scope = ref<"global" | "domain" | "page">("page");
const NOTES = [["tour.demo.title", "yellow"], ["tour.demo.title2", "red"], ["tour.demo.title3", "green"]] as const;
const date = new Date();
date.setHours(18, 42);
</script>

<template>
  <main class="m-tour">
    <header>
      <img v-if="step === 1" :src="logo" alt="Notefox" height="40">
      <NfIconButton v-else icon="left" filled :label="uiText('action.back')" @click="release(); goBack()" />
      <NfButton variant="plain" @click="emit('done')">{{ text("tour.skip") }}</NfButton>
    </header>
    <div class="m-tour__steps" role="img" :aria-label="text('tour.step', { step })"><i v-for="index in 4" :key="index" :class="{ 'is-done': index <= step }" /></div>
    <div class="m-tour__picture" aria-hidden="true" inert>
      <template v-if="step === 1">
        <div class="m-demo-page"><b>giallozafferano.it</b><i /><u /><u /><u /><u /></div>
        <NfNoteCard
          class="m-demo-card" :title="text('tour.demo.title')" :text="text('tour.demo.text')" :scope="scope" address="giallozafferano.it/ricette/carbonara" color="yellow"
          :labels="[text('tour.demo.tag1'), text('tour.demo.tag2')]" :date="date"
        />
        <NfScopeSwitch v-model="scope" class="m-demo-scope" />
      </template>
      <template v-else-if="step === 2 && isAndroid">
        <div class="m-demo-page"><b>giallozafferano.it</b><i /><u /><u /></div>
        <div class="m-demo-share"><strong>{{ text("tour.demo.share") }}</strong><div><span><img src="@notefox/ui/logos/icon.svg" alt="" width="44" height="44">Notefox</span><span><i /></span><span><i /></span></div></div>
      </template>
      <template v-else-if="step === 2">
        <div class="m-demo-page"><b>giallozafferano.it</b><i /><u /><u /><u /></div>
        <div class="nf-sticky m-demo-sticky"><div class="nf-sticky__bar"><strong>{{ text("tour.demo.title") }}</strong><NfIcon name="sticky-minimize" /></div><div class="nf-sticky__text">{{ text("tour.demo.text") }}</div></div>
      </template>
      <template v-else-if="step === 3">
        <div class="m-demo-list">
          <div class="m-demo-search"><NfIcon name="search" :size="20" />{{ uiText("search.placeholder") }}</div>
          <div class="m-tags"><NfTag read color="red">Rosso 4</NfTag><NfTag read color="yellow">Giallo 6</NfTag><NfTag read color="blue">Blu 9</NfTag></div>
          <div class="nf-rows"><div v-for="(name, index) in (['tour.demo.folder1', 'tour.demo.folder2', 'tour.demo.folder3'] as const)" :key="name" class="nf-row"><NfIcon name="folder" :size="22" /><span>{{ text(name) }}</span><em>{{ [6, 11, 5][index] }}</em></div></div>
          <div class="m-tags"><NfTag read icon="tag">{{ text("tour.demo.tag1") }} 5</NfTag><NfTag read icon="tag">{{ text("tour.demo.tag3") }} 4</NfTag><NfTag read icon="tag">{{ text("tour.demo.tag4") }} 4</NfTag></div>
        </div>
      </template>
      <template v-else>
        <div v-for="screen in ['computer', 'phone']" :key="screen" class="m-demo-device" :class="`m-demo-device--${screen}`">
          <div v-for="[name, color] in NOTES" :key="name"><i :style="{ background: color }" /><span><b>{{ text(name) }}</b><u /><u /></span></div>
        </div>
        <span class="m-demo-sync"><NfIcon name="sync" :size="32" /></span>
      </template>
    </div>
    <div class="m-tour__text"><h1>{{ title }}</h1><p>{{ description }}</p></div>
    <div class="m-bottom"><NfButton wide @click="next">{{ text(step < 4 ? "tour.next" : "tour.continue") }}</NfButton></div>
  </main>
</template>
