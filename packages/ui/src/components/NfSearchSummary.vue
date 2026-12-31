<script setup lang="ts">
import { computed } from "vue";
import { joinSearch, type SearchMode, type SearchTerm } from "@notefox/core";
import { locale } from "../locale";
import { splitText, uiText } from "../texts";

/** How many notes are found and with what: "2 note con vue o react, sempre con remoto, senza senior" */
const props = defineProps<{ count: number; terms: readonly SearchTerm[]; query?: string }>();

const SENTENCES = { a: "found.any", m: "found.must", n: "found.not", am: "found.anyMust", an: "found.anyNot", mn: "found.mustNot", amn: "found.anyMustNot" } as const;

const sentence = computed(() => {
  const all = joinSearch(props.terms, props.query);
  const list = (mode: SearchMode) => new Intl.ListFormat(locale.value, { type: mode === "must" ? "conjunction" : "disjunction" })
    .format(all.filter((term) => term.mode === mode).map(({ text, where }) => uiText(`term.is.${where}`, { name: text })));
  const lists = { any: list("any"), must: list("must"), not: list("not") };
  const key = `${lists.any && "a"}${lists.must && "m"}${lists.not && "n"}` as keyof typeof SENTENCES;
  return SENTENCES[key] ? splitText(SENTENCES[key], "notes", lists) : ["", ""];
});
</script>

<template>
  <span class="nf-search-summary">{{ sentence[0] }}<strong>{{ uiText("search.found", { count }) }}</strong>{{ sentence[1] }}</span>
</template>
