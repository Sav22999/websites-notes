<script setup lang="ts">
import { computed } from "vue";
import { NfNoteCard } from "@notefox/ui";
import { findPagePhrase, findSearchWords, getDisplayAddress, getNoteTags, getNoteText, parseSnapshotDate, type NoteItem, type SearchTerm } from "@notefox/core";
import { detailPage, open } from "../app/navigation";

const props = defineProps<{ item: NoteItem; query?: SearchTerm[]; hideAddress?: boolean }>();

const scope = computed(() => (props.item.kind === "subdomain" ? "domain" : props.item.kind));
const date = computed(() => new Date(parseSnapshotDate(props.item.note["last-update"]) || NaN));
const isCurrent = computed(() => {
  const detail = detailPage.value;
  return detail?.name === "note" && detail.note.id === props.item.id && detail.note.url === props.item.url;
});

/** With a search the preview starts near the first word which was found */
const preview = computed(() => {
  const text = getNoteText(props.item.note);
  const index = findSearchWords(text, props.query ?? [])[0]?.[0] ?? -1;
  if (index < 60) return text;
  const start = text.indexOf(" ", index - 40);
  return "…" + text.slice(start < 0 || start > index ? index : start + 1);
});
/** Found only in the text of the saved page: without its phrase the card would not say why it is there */
const phrase = computed(() => (props.query?.length ? findPagePhrase(props.item, props.query) : null));
</script>

<template>
  <NfNoteCard
    :title="item.note.title || (preview.startsWith('…') ? getNoteText(item.note).split('\n', 1)[0] : '')" :text="preview" :scope="scope" :address="getDisplayAddress(item.url)" :color="item.note['tag-colour']"
    :labels="getNoteTags(item.note)" :date="date" :query="query" :page="phrase" :hide-address="hideAddress" :current="isCurrent"
    @click="open({ name: 'note', note: { url: item.url, id: item.id } })"
  />
</template>
