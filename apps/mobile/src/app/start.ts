import { ref, watch } from "vue";
import { App } from "@capacitor/app";
import { Keyboard } from "@capacitor/keyboard";
import { isAndroid, isNative } from "../native/platform";
import { back, canGoBack } from "./navigation";
import { start } from "./notefox";
import { listenForSavAccount } from "./savaccount";
import { startMessages } from "./server-messages";
import { loadSettings, settings } from "./settings";
import { shareLabelsWithSystem } from "./share-context";
import { listenForShared, readShared } from "./shared";
import { checkSubscription, loadSubscription } from "./subscription";

export const startState = ref<"loading" | "ready" | "failed">("loading");

let areListenersReady = false;

export async function startUp(): Promise<void> {
  startState.value = "loading";
  try {
    await loadSettings();
    await start();
    await loadSubscription();
    startState.value = "ready";
  } catch (error) {
    console.error("[start]", error);
    startState.value = "failed";
    return;
  }
  if (areListenersReady) return;
  areListenersReady = true;
  void listenForSavAccount();
  void listenForShared();
  startMessages();
  void App.addListener("resume", () => void checkSubscription());
  if (isAndroid) void App.addListener("backButton", () => { if (!back()) void App.minimizeApp(); });
  if (!isAndroid) addBackSwipe();
  // Settings of the panel of Share, and what arrived with it before the end of the first start
  watch([() => settings.theme, () => settings.language], shareLabelsWithSystem);
  watch(() => settings.started, () => void readShared());
  // The bar above the keyboard of iOS would cover the formatting bar
  if (isNative && !isAndroid) void Keyboard.setAccessoryBarVisible({ isVisible: false });
}

/** On iPhone and iPad a swipe from the left edge goes back */
function addBackSwipe(): void {
  let start: { x: number; y: number } | null = null;
  addEventListener("touchstart", ({ touches }) => {
    start = touches.length === 1 && touches[0].clientX < 24 ? { x: touches[0].clientX, y: touches[0].clientY } : null;
  }, { passive: true });
  addEventListener("touchend", ({ changedTouches }) => {
    if (!start) return;
    const { clientX, clientY } = changedTouches[0];
    if (clientX - start.x > 80 && Math.abs(clientY - start.y) < 80 && canGoBack()) back();
    start = null;
  }, { passive: true });
}
