import { isNative } from "./platform";
import { native, type NativeSubscription, type NotefoxPlugin } from "./plugin";

type StoreProvider = Pick<NotefoxPlugin, "getSubscription" | "buySubscription" | "restoreSubscription" | "manageSubscription">;

/**
 * Subscription which exists only in the development builds (VITE_TEST_STORE=1), to try every screen without a store.
 * A production build does not contain it: Vite removes the branch.
 */
function createTestStore(): StoreProvider {
  const KEY = "notefox.test-store";
  const DAY = 24 * 60 * 60 * 1000;
  const read = (): { expires: number; inTrial: boolean } | null => JSON.parse(localStorage.getItem(KEY) ?? "null");
  const getSubscription = async (): Promise<NativeSubscription> => {
    const saved = read();
    return { known: true, active: saved !== null && saved.expires > Date.now(), expires: saved?.expires ?? null, inTrial: saved?.inTrial ?? false, willRenew: true, trialAvailable: saved === null, price: "0,99 €" };
  };
  return {
    getSubscription,
    restoreSubscription: getSubscription,
    async buySubscription() {
      const inTrial = read() === null;
      localStorage.setItem(KEY, JSON.stringify({ inTrial, expires: Date.now() + (inTrial ? 7 : 365) * DAY }));
      return { result: "bought" };
    },
    async manageSubscription() {
      // In the tests "manage" makes the subscription expire
      localStorage.setItem(KEY, JSON.stringify({ inTrial: false, expires: Date.now() - DAY }));
      location.reload();
    },
  };
}

export const storeProvider: StoreProvider = import.meta.env.VITE_TEST_STORE === "1" ? createTestStore() : native;

export function onSubscriptionChange(listener: () => void): void {
  if (isNative) void native.addListener("subscription", listener);
}
