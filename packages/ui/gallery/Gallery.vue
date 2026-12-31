<script setup lang="ts">
import { addSearchTerm, type ReadableMessage, type SearchTerm } from "@notefox/core";
import { computed, ref, shallowRef, watchEffect } from "vue";
import * as Ui from "../src";
import type { FormatButton, NoteColorName, NoteEditor, Section, StickyTheme } from "../src";

const { NfButton, NfChoiceList, NfConnectedDevices, NfDialog, NfEmptyState, NfField, NfFormatBar, NfFormatChoice, NfIcon, NfIconButton, NfLinkDialog, NfMenu, NfNavigation, NfNoteCard,
  NfNoteColor, NfNoteText, NfNotice, NfPopover, NfProgress, NfScopeSwitch, NfSearchBar, NfSettingRow, NfSettingsGroup, NfSignIn, NfStickyNote, NfStickyTab, NfTag, NfTextSize, NfToggle } = Ui;

const query = new URLSearchParams(location.search);
const dark = ref(query.has("dark"));
const touch = ref(query.has("touch"));
Ui.setLocale(query.get("lang") ?? "it");
watchEffect(() => {
  document.documentElement.dataset.theme = dark.value ? "dark" : "light";
  document.body.style.background = "var(--background)";
  if (touch.value) document.getElementById("app")!.dataset.density = "touch";
  else delete document.getElementById("app")!.dataset.density;
});

const scope = ref("all");
const size = ref(1);
const on = ref(true);
const off = ref(false);
const search = ref("");
const important: ReadableMessage = { id: 1, kind: "warning", title: "Fai una copia delle note", text: "In questa versione alcune persone hanno segnalato problemi. Esporta le note prima di continuare.", link: { url: "https://www.notefox.eu/help/", label: "Esporta le note" } };
const messages = ref<ReadableMessage[]>([important, { id: 2, kind: "news", title: "Ricerca con più termini", text: "Ora ogni termine ha la sua regola.\nToccalo per cambiarla.", link: null }]);
const isImportantOpen = ref(false);
const searchTerms = ref<SearchTerm[]>(["griglia", "vue", "+remoto", "-senior"].reduce<SearchTerm[]>(addSearchTerm, []));
const choice = ref("all");
const color = ref<NoteColorName | null>("teal");
const theme = ref<StickyTheme>("yellow");
const opacity = ref(1);
const pinned = ref(true);
const pressed = ref(true);
const section = ref<Section>("notes");
const dialog = ref(false);
const link = ref(false);
const menu = ref(false);
const step = ref<"login" | "code">("login");
const editor = shallowRef<NoteEditor>();
const width = ref(640);
const hiddenFormats = ref<FormatButton[]>([]);
const title = ref("Griglia CSS: esempi da riusare");
const html = ref(`Per la pagina dei progetti uso <code>auto-fit</code> con una larghezza minima: le schede vanno a capo <span data-text-color="red"><b>senza media query</b></span>.<br><code>.progetti {<br>  display: grid;<br>}</code><h2>Da ricordare</h2><ul><li>funziona anche con <i>flexbox</i></li><li><mark>minmax(0, 1fr) evita che un testo <span data-text-color="blue">lungo</span> allarghi la colonna</mark></li><li><span data-text-color="blue">provare con 3, 4 e 7 schede</span></li></ul>Vedi la <a href="https://developer.mozilla.org/">guida</a>.`);
const today = new Date();
const devices = [{ id: "a", current: false, date: "2026-12-20 08:47:00", ip: "198.51.100.61" }, { id: "b", current: true, date: "2026-12-28 21:02:00", ip: "203.0.113.24" }];
const names = computed(() => Object.keys(Ui.icons));
defineExpose({ html });
</script>

<template>
  <header class="g-bar">
    <strong>Notefox UI 6.0</strong>
    <label><input v-model="dark" type="checkbox"> scuro</label><label><input v-model="touch" type="checkbox"> tocco</label>
    <label>barra <input v-model.number="width" type="range" min="250" max="760"> {{ width }}</label>
  </header>
  <main class="g">
    <section class="g-wide"><h6>NoteText, FormatBar, TextColor</h6>
      <div :style="{ width: `${width}px` }">
        <NfNoteText note-id="1" v-model:title="title" :html="html" @update:html="html = $event" @ready="editor = $event" @link="link = true" />
        <div style="margin-top: 12px"><NfFormatBar :editor="editor" image screenshot :hidden="hiddenFormats" @link="link = true" /></div>
        <div style="margin-top: 12px"><NfFormatChoice v-model="hiddenFormats" /></div>
        <pre id="html">{{ html }}</pre>
      </div>
    </section>
    <section><h6>Button</h6><div class="g-row"><NfButton>Esporta</NfButton><NfButton variant="secondary">Annulla</NfButton><NfButton variant="plain">Seleziona tutto</NfButton><NfButton variant="danger" @click="dialog = true">Elimina</NfButton><NfButton variant="danger-soft">Elimina l’account…</NfButton><NfButton disabled>Accesso in corso…</NfButton><NfButton icon="plus">Nuova nota</NfButton></div>
      <h6>IconButton</h6><div class="g-row"><NfIconButton icon="pin" label="Fissa" /><NfIconButton icon="trash" label="Elimina" /><NfIconButton icon="sync" label="Sincronizza ora" filled /><NfIconButton icon="filter" label="Filtra" filled :count="6" /><NfPopover v-model:open="menu"><template #button="{ toggle }"><NfIconButton icon="more" label="Altre azioni" @click="toggle" /></template><NfMenu label="Altre azioni" :items="[{ id: 'a', label: 'Apri la pagina', icon: 'external-link' }, { id: 'b', label: 'Archivia', icon: 'archive' }, { id: 'c', label: 'Elimina', icon: 'trash', danger: true, separated: true }]" @select="menu = false" /></NfPopover></div>
      <h6>TextSize</h6><NfTextSize v-model="size" label="Dimensione del testo" :sizes="[{ value: 0.85, label: 'Piccola' }, { value: 1, label: 'Standard' }, { value: 1.15, label: 'Grande' }, { value: 1.3, label: 'Molto grande' }, { value: 1.5, label: 'Massima' }]" />
      <h6>ScopeSwitch, Toggle</h6><NfScopeSwitch v-model="scope" all /><div class="g-row" style="margin-top: 8px"><NfToggle v-model="on" label="Acceso" /><NfToggle v-model="off" label="Spento" /></div>
      <h6>SearchBar</h6><NfSearchBar v-model="search" filterable :filters="search ? 2 : 0" shortcut="⌘F" />
      <div style="margin-top: 8px"><NfSearchBar v-model="search" v-model:terms="searchTerms" filterable shortcut="⌘F" :found="2" />
        <p style="margin: 8px 0 0"><Ui.NfSearchSummary :count="2" :terms="searchTerms" :query="search" /></p></div>
    </section>
    <section><h6>NoteCard</h6>
      <div class="nf-panel"><div class="nf-cards">
        <NfNoteCard title="Griglia CSS: esempi da riusare" text="Per la pagina dei progetti uso auto-fit con una larghezza minima: le schede vanno a capo senza media query." scope="page" address="developer.mozilla.org/it/docs/Web/CSS/CSS_grid_layout" color="teal" :labels="['css', 'layout']" :date="today" current :query="[...searchTerms, search]" />
        <NfNoteCard title="Da fare questa settimana" text="Rinnovare la tessera della biblioteca, chiamare l’idraulico, mandare la fattura." scope="global" color="yellow" :labels="['promemoria']" :date="today" :query="[...searchTerms, search]" />
        <NfNoteCard text="Nota senza titolo e senza colore: la prima riga fa da titolo" scope="domain" address="github.com" date="2026-12-12 10:00:00" page="designer figma e vue, lavoro da remoto" :query="[...searchTerms, search]" />
      </div></div>
    </section>
    <section><h6>Tag</h6><div class="g-row"><NfTag color="teal">Verde acqua</NfTag><NfTag icon="folder">Lavoro</NfTag><NfTag icon="tag">css</NfTag><NfTag add /><NfTag removable="css">css</NfTag><NfTag :pressed="pressed" @click="pressed = !pressed">Dominio</NfTag><NfTag :pressed="!pressed" color="orange" @click="pressed = !pressed">Arancione</NfTag></div>
      <h6>NoteColor</h6><NfNoteColor v-model="color" /></section>
    <section><h6>StickyNote, StickyTab</h6><div class="g-row"><NfStickyNote title="Focaccia con le olive" :theme="theme" :opacity="opacity" active v-model:pinned="pinned" style="width: 400px; height: 260px" @update:theme="theme = $event" @update:opacity="opacity = $event"><NfNoteText note-id="s" hide-title :html="html" /></NfStickyNote><NfStickyNote title="Da fare questa settimana" theme="cyan" style="width: 220px; height: 150px"><p>chiamare l’idraulico</p></NfStickyNote></div>
      <div class="g-row"><NfStickyTab title="Treni per Matera" color="orange" /><NfStickyTab title="Misure" /><NfStickyTab title="Lasagne" color="green" /></div></section>
    <section><h6>ChoiceList</h6><NfChoiceList v-model="choice" label="Cosa esportare" :options="[{ value: 'all', title: 'Tutte le note', text: '34 note e 12 screenshot' }, { value: 'sel', title: 'Solo la selezione', text: '2 note' }, { value: 'no', title: 'Solo una cartella', text: 'Nessuna cartella', disabled: true }]" />
      <h6>Field</h6><div style="display: grid; gap: 12px"><NfField label="Email" type="email" help="La usi per accedere" /><NfField label="Password" type="password" error="Scrivi la password" /><NfField label="Cartella" model-value="a" :options="[{ value: 'a', label: 'Lavoro' }, { value: 'b', label: 'Casa' }]" /></div></section>
    <section><h6>Message</h6><div style="display: grid; gap: 8px"><Ui.NfMessage v-for="message in messages" :key="message.id" :message="message" @close="messages = messages.filter(({ id }) => id !== message.id)" /></div>
      <NfButton style="margin-top: 8px" data-important @click="isImportantOpen = true">Importante</NfButton><Ui.NfMessageDialog v-if="isImportantOpen" :message="{ ...important, kind: 'important' }" @close="isImportantOpen = false" /></section>
    <section><h6>Notice, Progress</h6><div style="display: grid; gap: 8px"><NfNotice kind="success" title="Sincronizzato">2 minuti fa</NfNotice><NfNotice title="2 note con due versioni">Scegli quale tenere.<template #action><NfButton>Vedi</NfButton></template></NfNotice><NfNotice kind="warning" title="Server non raggiungibile">Le note restano qui.<template #action><NfButton>Riprova</NfButton></template></NfNotice><NfNotice kind="danger" title="Accesso scaduto">Accedi di nuovo.</NfNotice><NfProgress label="Importazione" :value="12" :max="34" note="Puoi continuare a usare Notefox" /></div>
      <h6>EmptyState</h6><NfEmptyState icon="all-notes" title="Ancora nessuna nota">Scrivi la prima qui o dall’estensione.<template #actions><NfButton icon="plus">Nuova nota</NfButton></template></NfEmptyState></section>
    <section><h6>SettingsGroup</h6><NfSettingsGroup title="Generale"><NfSettingRow v-model="on" icon="laptop" name="Apri all’accensione" help="Parte in silenzio" /><NfSettingRow icon="keyboard" name="Scorciatoia" value="⌥ ⌘ N" opens /><NfSettingRow icon="trash" name="Elimina i dati" opens danger /></NfSettingsGroup>
      <h6>ConnectedDevices</h6><NfConnectedDevices :devices="devices" /></section>
    <section><h6>SignIn</h6><NfSignIn :step="step" later email="giulia.rossi@example.com" @login="step = 'code'" @back="step = 'login'" /></section>
    <section><h6>Navigation</h6><div class="g-row" style="align-items: flex-start"><NfNavigation :current="section" :counts="{ notes: 148, sites: 37 }" shortcut="⌘N" :folders="[{ name: 'Casa', count: 2 }, { name: 'Lavoro', count: 4 }]" @select="section = $event" /><NfNavigation shape="rail" :current="section" @select="section = $event" /></div><NfNavigation shape="tabs" :current="section" style="margin-top: 12px" @select="section = $event" /></section>
    <section class="g-wide"><h6>Icon</h6><div class="g-row"><span v-for="name in names" :key="name" class="g-icon"><NfIcon :name="name" :size="24" />{{ name }}</span></div></section>
  </main>
  <NfDialog v-if="dialog" title="Eliminare «Treni per Matera»?" @close="dialog = false" @submit="dialog = false">
    <p>Sparisce anche dagli altri dispositivi e non si può annullare.</p>
    <template #actions><NfButton variant="plain" icon="archive" class="nf-first" @click="dialog = false">Archivia</NfButton><NfButton variant="secondary" @click="dialog = false">Annulla</NfButton><NfButton variant="danger" type="submit">Elimina</NfButton></template>
  </NfDialog>
  <NfLinkDialog v-if="link && editor" :editor="editor" @close="link = false" />
</template>

<style>
.g-bar { position: sticky; top: 0; z-index: 10; display: flex; gap: 20px; align-items: center; padding: 10px 24px; background: var(--side); }
.g { display: grid; grid-template-columns: repeat(auto-fill, minmax(420px, 1fr)); gap: 24px; padding: 24px; color: var(--text); }
.g > section { min-width: 0; }
.g-wide { grid-column: 1 / -1; }
.g h6 { margin: 16px 0 8px; font-size: 12px; color: var(--text-muted); }
.g-row { display: flex; flex-wrap: wrap; gap: 8px; align-items: center; margin-bottom: 8px; }
.g-icon { display: grid; justify-items: center; gap: 4px; width: 88px; font-size: 11px; }
#html { white-space: pre-wrap; font-size: 11px; color: var(--text-muted); }
</style>
