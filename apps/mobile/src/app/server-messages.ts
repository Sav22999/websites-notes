import { computed, nextTick, ref, shallowRef, watch } from "vue";
import { App } from "@capacitor/app";
import { NOTEFOX_VERSION, ServerMessages, type ReadableMessage } from "@notefox/core";
import { locale } from "@notefox/ui";
import { isAndroid, keyValues } from "../native/platform";
import { detailPage, layerCount } from "./navigation";
import { api, session } from "./notefox";
import { settings } from "./settings";
import { isUnlocked } from "./subscription";
import { isTutorialOpen } from "./tutorial";

/** Messages of Notefox to who uses it: which ones are for this person is decided here, and the request says nothing about them */
let list: ServerMessages | undefined;
/** Changes when the list, or what was closed, is different */
const revision = ref(0);

const chosen = computed(() => {
  void revision.value;
  return list?.choose({ product: "mobile", system: isAndroid ? "android" : "ios", version: NOTEFOX_VERSION, language: locale.value, hasAccount: session.value !== null });
});
/** At the top of all the notes */
export const noticeMessage = computed(() => chosen.value?.notice ?? null);
/** The window which is open */
export const importantMessage = shallowRef<ReadableMessage | null>(null);

export function closeMessage(id: number): void {
  void list?.close(id);
  revision.value++;
}

/** The notes are on the screen: not the first start, the subscription or the tutorial */
const isInside = computed(() => settings.started && isUnlocked.value && !isTutorialOpen.value);

/** Never while the person is writing or has a note open, never above another window */
function showImportant(): void {
  const important = chosen.value?.important;
  if (!important || importantMessage.value || !isInside.value || detailPage.value || layerCount.value > 0) return;
  if (document.activeElement?.closest("input, textarea, [contenteditable]") || document.querySelector(".nf-dialog, .nf-popover")) return;
  importantMessage.value = important;
  // Only once, also when the app is closed with the window open
  closeMessage(important.id);
}

async function refresh(): Promise<void> {
  if (!isInside.value) return;
  await list!.refresh();
  revision.value++;
}

export function startMessages(): void {
  list = new ServerMessages(api, keyValues);
  watch(isInside, () => void refresh(), { immediate: true });
  // A person is back in the app. In the background nothing is asked
  void App.addListener("resume", () => void refresh());
  watch([chosen, isInside, detailPage, layerCount], () => void nextTick(showImportant));
  addEventListener("focusout", () => setTimeout(showImportant));
}
