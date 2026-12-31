import { ref } from "vue";
import { App } from "@capacitor/app";
import { Keyboard } from "@capacitor/keyboard";
import { isAndroid, isNative } from "../native/platform";
import { back } from "./navigation";
import { start } from "./notefox";
import { listenForSavAccount } from "./savaccount";
import { loadSettings } from "./settings";
import { listenForShared } from "./shared";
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
  void App.addListener("resume", () => void checkSubscription());
  if (isAndroid) void App.addListener("backButton", () => { if (!back()) void App.minimizeApp(); });
  // The bar above the keyboard of iOS would cover the formatting bar
  if (isNative && !isAndroid) void Keyboard.setAccessoryBarVisible({ isVisible: false });
}
