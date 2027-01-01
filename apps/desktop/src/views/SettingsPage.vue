<script setup lang="ts">
import { NfButton, NfConnectedDevices, NfEmptyState, NfFormatChoice, NfNotice, NfPopover, NfSelect, NfSettingRow, NfSettingsGroup, NfTextSize, NOTE_FONTS, STICKY_THEMES, formatNoteDate, uiText, type NoteFont, type StickyTheme } from "@notefox/ui";
import { computed, onMounted, ref, shallowRef, watch } from "vue";
import { useEngine } from "../app";
import { commandLabel, EDITOR_SHORTCUTS, GROUPS, SHORTCUTS, showShortcut, type CommandId } from "../commands";
import ConfirmDialog from "../dialogs/ConfirmDialog.vue";
import ShortcutDialog from "../dialogs/ShortcutDialog.vue";
import { TEXT_SIZES, type AppSettings } from "../engine/settings";
import { useMain } from "../main-state";
import { showApiError } from "../errors";
import { useDevices } from "../parts/devices";
import ThemeChoice from "../parts/ThemeChoice.vue";
import TrayIconList from "../parts/TrayIconList.vue";
import { describeSync } from "../sync-view";
import { t, type AppText } from "../texts";
import { MESSAGES } from "../windows";

const { platform, state, engine } = useEngine();
const main = useMain();
const page = computed(() => main.settingsPage.value);
const set = (change: Partial<AppSettings>) => void engine.changeSettings(change);
/** v-model on a setting */
function setting<Key extends keyof AppSettings>(key: Key) {
  return computed({ get: () => state.settings[key], set: (value) => set({ [key]: value } as Partial<AppSettings>) });
}
const tray = setting("tray");
const trayIcon = setting("trayIcon");
const reopen = setting("reopenStickies");
const multiple = setting("multipleNotes");
const confirm = setting("confirmDelete");
const spellcheck = setting("spellcheck");
const hiddenFormats = setting("hiddenFormats");
const onTop = setting("stickyOnTop");
const theme = setting("theme");
const language = setting("language");
const autoUpdate = setting("autoUpdate");

const autostart = ref(false);
onMounted(async () => { autostart.value = await platform.getAutostart().catch(() => false); });
async function setAutostart(active: boolean | undefined) {
  autostart.value = active === true;
  await platform.setAutostart(autostart.value).catch((error) => console.error("[autostart]", error));
  autostart.value = await platform.getAutostart().catch(() => autostart.value);
}
const shortcutOpen = ref(false);
/** Registered now: another app may already have it */
const tryShortcut = (shortcut: string) => platform.setGlobalShortcut(shortcut || null, () => void platform.emit("main", MESSAGES.openQuick));

const sizes = computed(() => TEXT_SIZES.map((value) => ({ value, label: t(`size.${value}` as AppText) })));
const shortcutGroups = computed(() => [
  { title: t("menu.file"), items: [...(GROUPS[0].items as CommandId[]), "settings", "quit"] }, { title: t("menu.view"), items: ["find", ...GROUPS[2].items] }, { title: t("menu.note"), items: GROUPS[3].items },
].map((group) => ({ ...group, items: (group.items as (CommandId | "-")[]).filter((id): id is CommandId => id !== "-" && SHORTCUTS[id] !== undefined) })));

const sync = computed(() => describeSync(state));
const history = shallowRef<{ id: number; date: string }[]>([]);
const devices = useDevices(engine);
watch([page, () => state.account?.email], async ([current, email]) => {
  if (current === "account" && email) void devices.load();
  if (current !== "data" || !email) return;
  const services = await engine.account.getServices();
  history.value = services?.history ? (await engine.account.listHistory()) ?? [] : [];
}, { immediate: true });
async function download(entry: { id: number; date: string }) {
  const answer = await engine.account.readHistory(entry.id);
  if (!answer.ok) return showApiError(answer.code);
  const data = answer.data?.data ?? answer.data;
  await platform.saveFile(`notefox-${entry.date.slice(0, 10)}.json`, typeof data === "string" ? data : JSON.stringify(data));
}
const { updates } = main;
const updateText = computed(() => {
  const { status, version, percent } = updates.state;
  if (status === "downloading") return t("update.downloading", { version: version ?? "", percent });
  if (status === "ready" || status === "installing") return t("update.ready", { version: version ?? "" });
  return t(({ idle: "update.idle", checking: "update.checking", latest: "update.latest", unreachable: "update.unreachable" } as const)[status]);
});
const versions = computed(() => (state.revision, engine.store.versions().length));
const links: [icon: string, text: AppText, url: string][] = [
  ["info", "settings.help", "https://www.notefox.eu/help/"], ["login", "settings.privacy", "https://www.notefox.eu/privacy/"], ["code", "settings.source", "https://github.com/Sav22999/websites-notes"],
];
</script>

<template>
  <div class="app-pane__scroll app-settings-page">
    <div class="app-drag" data-tauri-drag-region />
    <template v-if="page === 'general'">
      <NfSettingsGroup :title="t('settings.general')">
        <NfSettingRow icon="laptop" :name="t('settings.autostart')" :help="t('settings.autostartText')" :model-value="autostart" @update:model-value="setAutostart" />
        <NfSettingRow v-model="tray" icon="page" :name="t(platform.os === 'mac' ? 'settings.tray.mac' : 'settings.tray')" :help="t('settings.trayText')" />
        <div v-if="tray" class="app-tray-row">
          <NfSettingRow icon="theme" :name="t(platform.os === 'mac' ? 'settings.trayIcon.mac' : 'settings.trayIcon')" :help="t(`settings.trayIconText.${platform.os}`)" />
          <TrayIconList v-model="trayIcon" />
        </div>
        <NfSettingRow icon="keyboard" :name="t('settings.quickShortcut')" :help="t('settings.quickShortcutText')" :value="showShortcut(state.settings.quickNoteShortcut, platform.os) || t('settings.shortcutOff')" opens @open="shortcutOpen = true" />
        <NfSettingRow v-model="reopen" icon="sticky-open" :name="t('settings.reopen')" :help="t('settings.reopenText')" />
        <NfSettingRow v-model="multiple" icon="all-notes" :name="t('settings.multiple')" :help="t('settings.multipleText')" />
        <NfSettingRow v-model="confirm" icon="trash" :name="t('settings.confirm')" />
        <NfSettingRow v-model="spellcheck" icon="spellcheck" :name="t('settings.spellcheck')" />
        <NfSettingRow icon="website" :name="t('settings.language')">
          <NfSelect
            :model-value="language" class="app-select--row" :label="t('settings.language')" :options="[{ value: 'auto', label: t('settings.language.auto') }, { value: 'it', label: 'Italiano' }, { value: 'en', label: 'English' }]"
            @update:model-value="set({ language: $event as AppSettings['language'] })"
          />
        </NfSettingRow>
      </NfSettingsGroup>
      <NfSettingsGroup :title="t('settings.formats')"><NfFormatChoice v-model="hiddenFormats" /></NfSettingsGroup>
    </template>

    <template v-else-if="page === 'look'">
      <NfSettingsGroup :title="t('settings.look')">
        <div class="app-theme-row"><NfSettingRow icon="theme" :name="t('settings.theme')" :value="t(`theme.${state.settings.theme}`)" /><ThemeChoice v-model="theme" /></div>
        <NfSettingRow icon="edit" :name="t('settings.font')" :help="t('settings.fontText')">
          <NfPopover>
            <template #button="{ toggle, open }"><NfButton variant="secondary" :aria-expanded="open" :style="{ fontFamily: `'${state.settings.noteFont}'` }" @click="toggle">{{ state.settings.noteFont }}</NfButton></template>
            <template #default="{ close }">
              <div class="nf-popover app-popup app-fonts"><button v-for="font in NOTE_FONTS" :key="font" type="button" :aria-pressed="font === state.settings.noteFont" :style="{ fontFamily: `'${font}'` }" @click="set({ noteFont: font as NoteFont }); close()">{{ font }}</button></div>
            </template>
          </NfPopover>
        </NfSettingRow>
        <NfSettingRow icon="heading" :name="t('settings.size')" />
        <NfTextSize :label="t('settings.size')" :model-value="state.settings.textSize" :sizes="sizes" @update:model-value="set({ textSize: $event })" />
      </NfSettingsGroup>
    </template>

    <template v-else-if="page === 'stickies'">
      <NfSettingsGroup :title="t('settings.stickies')">
        <NfSettingRow icon="theme" :name="t('settings.stickyTheme')" :help="t('settings.stickyThemeText')">
          <div class="app-sheets" role="radiogroup" :aria-label="t('settings.stickyTheme')">
            <button v-for="item in STICKY_THEMES" :key="item" type="button" role="radio" :aria-checked="item === state.settings.stickyTheme" :aria-label="uiText(`sticky.${item}`)" :title="uiText(`sticky.${item}`)" :style="{ background: `var(--sticky-${item})` }" @click="set({ stickyTheme: item as StickyTheme })" />
          </div>
        </NfSettingRow>
        <NfSettingRow icon="sticky-close" :name="t('settings.stickyOpacity')" :help="t('settings.stickyThemeText')">
          <label class="app-range"><input type="range" min="20" max="100" step="5" :aria-label="t('settings.stickyOpacity')" :value="Math.round(state.settings.stickyOpacity * 100)" @change="set({ stickyOpacity: Number(($event.target as HTMLInputElement).value) / 100 })">{{ Math.round(state.settings.stickyOpacity * 100) }}%</label>
        </NfSettingRow>
        <NfSettingRow v-model="onTop" icon="pin" :name="t('settings.stickyOnTop')" :help="t('settings.stickyOnTopText')" />
        <NfSettingRow v-model="reopen" icon="sticky-open" :name="t('settings.reopen')" :help="t('settings.reopenText')" />
      </NfSettingsGroup>
    </template>

    <template v-else-if="page === 'shortcuts'">
      <NfSettingsGroup :title="t('settings.shortcuts')">
        <NfSettingRow icon="keyboard" :name="t('settings.quickShortcut')" :help="t('settings.quickShortcutText')" :value="showShortcut(state.settings.quickNoteShortcut, platform.os) || t('settings.shortcutOff')" opens @open="shortcutOpen = true" />
      </NfSettingsGroup>
      <NfSettingsGroup v-for="group in shortcutGroups" :key="group.title" :title="group.title">
        <div v-for="id in group.items" :key="id" class="nf-row app-shortcut"><span>{{ commandLabel(id).replace("…", "") }}</span><kbd>{{ showShortcut(SHORTCUTS[id], platform.os) }}</kbd></div>
      </NfSettingsGroup>
      <NfSettingsGroup :title="uiText('note.text')">
        <div v-for="[name, keys] in EDITOR_SHORTCUTS" :key="name" class="nf-row app-shortcut"><span>{{ uiText(name as "format.bold") }}</span><kbd>{{ showShortcut(keys, platform.os) }}</kbd></div>
      </NfSettingsGroup>
    </template>

    <template v-else-if="page === 'data'">
      <NfSettingsGroup :title="t('settings.data')">
        <NfSettingRow :icon="sync.icon" :name="sync.title" :help="sync.text">
          <NfButton v-if="sync.action === 'sign-in'" @click="main.dialog.value = { kind: 'sign-in' }">{{ t("sync.signIn") }}</NfButton>
          <NfButton v-else icon="sync" :disabled="state.sync.status === 'syncing'" @click="engine.syncNow()">{{ t("sync.now") }}</NfButton>
        </NfSettingRow>
        <NfSettingRow v-if="state.conflicts" icon="info" :name="t('sync.conflicts', { count: state.conflicts })" :help="t('sync.conflictsText')" opens @open="main.dialog.value = { kind: 'versions' }" />
        <NfSettingRow icon="clock" :name="t('settings.versions')" :help="t('recent.text')" :value="t('recent.count', { count: versions })" opens @open="main.dialog.value = { kind: 'recent' }" />
      </NfSettingsGroup>
      <NfSettingsGroup :title="t('settings.copies')">
        <NfSettingRow icon="export" :name="t('settings.export')" :help="t('settings.exportText')" opens @open="main.dialog.value = { kind: 'export' }" />
        <NfSettingRow icon="import" :name="t('settings.import')" :help="t('settings.importText')" opens @open="main.dialog.value = { kind: 'import' }" />
        <NfSettingRow icon="trash" danger :name="t('settings.deleteData')" :help="t('settings.deleteDataText')" opens @open="main.dialog.value = { kind: 'delete-data' }" />
      </NfSettingsGroup>
      <NfSettingsGroup v-if="history.length" :title="t('account.history')">
        <NfSettingRow v-for="entry in history" :key="entry.id" icon="clock" :name="formatNoteDate(entry.date)"><NfButton variant="secondary" @click="download(entry)">{{ t("account.historyDownload") }}</NfButton></NfSettingRow>
      </NfSettingsGroup>
    </template>

    <template v-else-if="page === 'account'">
      <NfEmptyState v-if="!state.account" icon="login" :title="t('account.none')">
        {{ t("account.noneText") }}<template #actions><NfButton @click="main.dialog.value = { kind: 'sign-in' }">{{ t("sync.signIn") }}</NfButton></template>
      </NfEmptyState>
      <template v-else>
        <NfNotice v-if="state.sync.status === 'needs-login'" kind="danger" :title="t('sync.expired')">
          {{ t("sync.expiredText") }}<template #action><NfButton variant="secondary" @click="main.dialog.value = { kind: 'sign-in' }">{{ t("sync.signIn") }}</NfButton></template>
        </NfNotice>
        <NfSettingsGroup :title="t('settings.account')">
          <NfSettingRow icon="login" :name="state.account.username || state.account.email" :help="state.account.username ? state.account.email : undefined" />
          <NfSettingRow icon="sync" :name="t('settings.data')" :help="t('account.dataText')" opens @open="main.goTo('settings', { page: 'data' })" />
          <NfSettingRow icon="edit" :name="t('account.password')" :help="t('account.passwordText')" opens @open="main.dialog.value = { kind: 'password' }" />
          <NfSettingRow icon="logout" :name="t('account.signOut')" opens @open="main.dialog.value = { kind: 'sign-out' }" />
        </NfSettingsGroup>
        <NfConnectedDevices
          v-if="devices.list.value.length" :devices="devices.list.value.map(({ id, current, since, ip }) => ({ id, current, date: since ?? undefined, ip: ip ?? undefined }))" :busy="devices.busy.value"
          @disconnect="devices.asking.value = $event" @disconnect-others="devices.asking.value = 'others'"
        />
        <div><NfButton variant="danger-soft" icon="trash" @click="main.dialog.value = { kind: 'delete-account' }">{{ t("account.delete") }}</NfButton></div>
      </template>
    </template>

    <template v-else>
      <NfSettingsGroup :title="t('command.about')">
        <NfSettingRow icon="info" :name="t('settings.version')" :value="platform.version" />
        <template v-if="updates.isSupported">
          <NfSettingRow icon="sync" :name="t('update.title')" :help="updateText">
            <NfButton v-if="updates.state.status === 'ready' || updates.state.status === 'installing'" :disabled="updates.state.status === 'installing'" @click="updates.install">{{ t(updates.state.status === "installing" ? "update.installing" : "update.restart") }}</NfButton>
            <NfButton v-else variant="secondary" :disabled="updates.state.status === 'checking' || updates.state.status === 'downloading'" @click="updates.check">{{ t("update.check") }}</NfButton>
          </NfSettingRow>
          <NfSettingRow v-model="autoUpdate" icon="clock" :name="t('settings.autoUpdate')" :help="t('settings.autoUpdateText')" />
        </template>
        <NfSettingRow icon="page" :name="t('settings.license')" value="MPL 2.0" />
        <NfSettingRow v-for="[icon, text, url] in links" :key="url" :icon="icon" :name="t(text)" opens @open="platform.openUrl(url)" />
      </NfSettingsGroup>
    </template>

    <ShortcutDialog v-if="shortcutOpen" :model-value="state.settings.quickNoteShortcut" :check="tryShortcut" @close="shortcutOpen = false" @update:model-value="set({ quickNoteShortcut: $event })" />
    <ConfirmDialog
      v-if="devices.asking.value" danger :title="t(devices.asking.value === 'others' ? 'account.disconnectOthersTitle' : 'account.disconnectTitle')" :text="t('account.disconnectText')"
      :action="t('account.disconnect')" @close="devices.asking.value = null" @confirm="devices.disconnect()"
    />
  </div>
</template>
