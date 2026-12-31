import { ref } from "vue";
import { App } from "@capacitor/app";
import { Browser } from "@capacitor/browser";
import type { SavAccountFlow, SignInResult } from "@notefox/core";
import { locale } from "@notefox/ui";
import { isNative, secrets } from "../native/platform";
import { account } from "./notefox";

const KEY = "savaccount-flow";
const MAX_AGE = 15 * 60 * 1000;

/** The browser is open and the user is signing in there */
export const isWaiting = ref(false);
/** Answer of the browser: the sign-in screen reads it, also when the system had closed the app in the meantime */
export const savAccountResult = ref<SignInResult | null>(null);

/** Error code, or null when the browser is open */
export async function startSavAccount(): Promise<number | null> {
  const flow = await account.startSavAccount(locale.value);
  if (!("flow" in flow)) return flow.code;
  await secrets.set(KEY, JSON.stringify({ flow, started: Date.now() }));
  isWaiting.value = true;
  await Browser.open({ url: flow.url });
  return null;
}

export async function cancelSavAccount(): Promise<void> {
  isWaiting.value = false;
  await secrets.remove(KEY);
  if (isNative) await Browser.close().catch(() => undefined);
}

async function finish(address: string): Promise<void> {
  if (!address.startsWith("notefox://savaccount")) return;
  const saved = await secrets.get(KEY);
  // Nobody asked for it on this device
  if (!saved) return;
  const { flow, started } = JSON.parse(saved) as { flow: SavAccountFlow; started: number };
  await cancelSavAccount();
  savAccountResult.value = Date.now() - started > MAX_AGE ? { step: "error", code: 442 } : await account.finishSavAccount(flow, address);
}

export async function listenForSavAccount(): Promise<void> {
  if (!isNative) return;
  void App.addListener("appUrlOpen", ({ url }) => void finish(url));
  const launch = await App.getLaunchUrl();
  if (launch) await finish(launch.url);
}
