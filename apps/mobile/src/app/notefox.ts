import { computed, ref, shallowRef } from "vue";
import { App } from "@capacitor/app";
import { Network } from "@capacitor/network";
import {
  Account, NOTEFOX_VERSION, NoteStore, ScreenshotStore, SyncEngine, collectScreenshotIds, createApi, filterNotes, isEmptyNote,
  type NoteItem, type NoteRef, type NotefoxApi, type NoteVersion, type Session, type SyncState,
} from "@notefox/core";
import { isAndroid, keyValues, secrets, transport } from "../native/platform";
import { shareLabelsWithSystem } from "./share-context";

/** The production server, unless a development build names another one */
const API_URL: string | undefined = import.meta.env.VITE_API_URL || undefined;
const SYNC_DELAY = 3000;
const SYNC_INTERVAL = 5 * 60 * 1000;

export let store: NoteStore;
export let api: NotefoxApi;
export let account: Account;
export let screenshots: ScreenshotStore;
let engine: SyncEngine;

/** All the notes of the device, archive included: a new list at every change */
export const allNotes = shallowRef<NoteItem[]>([]);
export const notes = computed(() => filterNotes(allNotes.value));
export const archive = computed(() => filterNotes(allNotes.value, { archived: true }));
export const session = shallowRef<Session | null>(null);
export const syncState = shallowRef<SyncState>({ status: "idle", code: null, lastSync: null });
export const pendingCount = ref(0);
export const online = ref(true);
/** Versions put aside because the note was changed on two devices, not seen yet by the user */
export const conflicts = shallowRef<NoteVersion[]>([]);
export const saveFailed = ref(false);
/** Images still to be downloaded */
export const imageProgress = ref<{ done: number; total: number } | null>(null);
export const screenshotSpaceFull = ref(false);
/** Changes when another version of the open note arrives from the synchronisation */
export const syncCount = ref(0);

const SEEN_KEY = "conflicts-seen";
let seenConflicts = new Set<string>();
const versionKey = (version: NoteVersion) => `${version.url}\n${version.id}\n${version.at}`;

function refresh(): void {
  allNotes.value = store.list();
  pendingCount.value = store.countPending();
  conflicts.value = store.versions().filter((version) => version.reason === "conflict" && store.get(version) && !seenConflicts.has(versionKey(version)));
}

export function markConflictSeen(version: NoteVersion): void {
  seenConflicts.add(versionKey(version));
  const kept = store.versions().map(versionKey).filter((key) => seenConflicts.has(key));
  void keyValues.write({ [SEEN_KEY]: JSON.stringify(kept) });
  refresh();
}

let syncTimer: ReturnType<typeof setTimeout> | undefined;
function scheduleSync(): void {
  clearTimeout(syncTimer);
  if (session.value) syncTimer = setTimeout(() => void sync(), SYNC_DELAY);
}

/** The user said that the notes of this device can be joined to an account which is not theirs */
let areOtherNotesAllowed = false;
export const allowOtherNotes = () => { areOtherNotesAllowed = true; };

export async function sync(): Promise<SyncState> {
  clearTimeout(syncTimer);
  if (!session.value || (!areOtherNotesAllowed && engine.hasNotesOfAnotherAccount(session.value))) return engine.state;
  const state = await engine.sync();
  if (state.status === "synced") {
    areOtherNotesAllowed = false;
    screenshotSpaceFull.value = await screenshots.isQuotaFull();
    void downloadImages();
  }
  return state;
}

let downloading = false;
/** One image at a time, so that the notes can be read offline with their screenshots */
async function downloadImages(): Promise<void> {
  if (downloading || !session.value) return;
  downloading = true;
  const { websites, "websites-archive": archived } = store.buildSnapshot();
  const ids = Array.from(collectScreenshotIds(websites, archived));
  imageProgress.value = { done: 0, total: ids.length };
  try {
    for (const id of ids) {
      if (!session.value || !online.value) break;
      await screenshots.load(id);
      imageProgress.value = { done: imageProgress.value!.done + 1, total: ids.length };
    }
  } finally {
    imageProgress.value = null;
    downloading = false;
  }
}

export const hasNotesOfAnotherAccount = (signedIn: Session) => engine.hasNotesOfAnotherAccount(signedIn);

/** The open editors: they give the text to the store only after a short pause */
const editors = new Set<() => void>();
export function registerEditor(flush: () => void): () => void {
  editors.add(flush);
  return () => void editors.delete(flush);
}
const flushEditors = () => editors.forEach((flush) => flush());

/** Write everything before the system can close the app */
export function saveNow(): Promise<void> {
  flushEditors();
  return store.flush();
}

export function removeIfEmpty(ref: NoteRef): void {
  const item = store.get(ref);
  if (item && isEmptyNote(item.note)) store.remove([ref]);
}

/** Take the notes and the images away from this device. The ones of the account stay on the server */
export async function clearDevice(): Promise<void> {
  await screenshots.clear();
  await store.clear();
  refresh();
}

export async function start(): Promise<void> {
  store = await NoteStore.open(keyValues, {
    client: { version: NOTEFOX_VERSION, os: isAndroid ? "android" : "ios", browser: "app" },
    onSaveError: () => { saveFailed.value = true; },
  });
  api = createApi(transport, API_URL);
  account = new Account(api, secrets, "app");
  screenshots = new ScreenshotStore(keyValues, store, api, account);
  engine = new SyncEngine(api, account, store, { beforeMerge: flushEditors, afterNotes: () => screenshots.sync() });

  try {
    seenConflicts = new Set(JSON.parse((await keyValues.read([SEEN_KEY]))[SEEN_KEY] ?? "[]"));
  } catch {
    seenConflicts = new Set();
  }
  store.subscribe(({ origin }) => {
    refresh();
    shareLabelsWithSystem();
    if (origin === "user") scheduleSync();
    else syncCount.value++;
  });
  engine.subscribe((state) => {
    syncState.value = state;
    pendingCount.value = store.countPending();
  });
  account.subscribe((current) => { session.value = current; });
  session.value = await account.load();
  // The app was closed before the user said what to do with the notes of another account
  if (session.value && engine.hasNotesOfAnotherAccount(session.value)) await account.forget();
  refresh();
  shareLabelsWithSystem();

  online.value = (await Network.getStatus()).connected;
  void Network.addListener("networkStatusChange", ({ connected }) => {
    const isBack = connected && !online.value;
    online.value = connected;
    if (isBack) void sync();
  });
  void App.addListener("appStateChange", ({ isActive }) => {
    if (isActive) void sync();
    else void saveNow();
  });
  setInterval(() => { if (document.visibilityState === "visible") void sync(); }, SYNC_INTERVAL);
  void sync();
}
