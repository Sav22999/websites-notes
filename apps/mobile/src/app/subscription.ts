import { computed, shallowRef } from "vue";
import { keyValues } from "../native/platform";
import { onSubscriptionChange, storeProvider } from "../native/store";
import type { NativeSubscription } from "../native/plugin";
import { online } from "./notefox";

/**
 * The subscription of App Store and Google Play opens the whole app. Only this file and native/store.ts know about it:
 * the shared packages do not, because the app for computers is free.
 */
const KEY = "subscription";
/** Without a connection the store cannot say that the subscription was renewed: the user is not locked out for that */
const DAY = 24 * 60 * 60 * 1000;
const OFFLINE_GRACE = 14 * DAY;
/** The store may take long, or never answer: the app does not wait for it more than this */
const START_WAIT = 4000;

export const subscription = shallowRef<NativeSubscription | null>(null);
/** Last answer in which the subscription was active. Google Play does not give the expiry: then it is the day of that answer */
let lastActive: { expires: number } | null = null;
const wasActive = shallowRef(false);

export const isUnlocked = computed(() => {
  const state = subscription.value;
  if (state?.active) return true;
  if (!lastActive || (state?.known && online.value)) return false;
  return Date.now() < lastActive.expires + OFFLINE_GRACE;
});
/** It was active and it is not anymore: another screen, with the notes to export */
export const isExpired = computed(() => !isUnlocked.value && (wasActive.value || (subscription.value?.expires ?? 0) > 0));

export async function loadSubscription(): Promise<void> {
  try {
    lastActive = JSON.parse((await keyValues.read([KEY]))[KEY] ?? "null");
  } catch {
    lastActive = null;
  }
  wasActive.value = lastActive !== null;
  onSubscriptionChange(() => void checkSubscription());
  const answer = checkSubscription();
  // It was active until today: the app opens at once and the answer comes later
  if (lastActive && Date.now() < lastActive.expires + DAY) return;
  await Promise.race([answer, new Promise((resolve) => setTimeout(resolve, START_WAIT))]);
}

async function setSubscription(state: NativeSubscription): Promise<void> {
  if (state.active) {
    lastActive = { expires: state.expires ?? Date.now() };
    wasActive.value = true;
    await keyValues.write({ [KEY]: JSON.stringify(lastActive) });
  }
  subscription.value = state;
}

export async function checkSubscription(): Promise<void> {
  try {
    await setSubscription(await storeProvider.getSubscription());
  } catch {
    subscription.value ??= { known: false, active: false, expires: null, inTrial: false, willRenew: false, trialAvailable: false, price: null };
  }
}

export async function buy(): Promise<"bought" | "cancelled" | "pending" | "failed"> {
  try {
    const { result } = await storeProvider.buySubscription();
    await checkSubscription();
    return result === "bought" && !subscription.value?.active ? "failed" : result;
  } catch {
    return "failed";
  }
}

export async function restore(): Promise<"active" | "none" | "unreachable"> {
  try {
    const state = await storeProvider.restoreSubscription();
    await setSubscription(state);
    return state.active ? "active" : state.known ? "none" : "unreachable";
  } catch {
    return "unreachable";
  }
}

export const manageSubscription = () => storeProvider.manageSubscription();
