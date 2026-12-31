import { Capacitor, CapacitorHttp } from "@capacitor/core";
import type { KeyValueStore, SecretStore, Transport } from "@notefox/core";
import { native } from "./plugin";

export type Device = "iphone" | "ipad" | "android-phone" | "android-tablet";

export const isNative = Capacitor.isNativePlatform();
const params = new URLSearchParams(isNative ? "" : location.search);
export const isAndroid = isNative ? Capacitor.getPlatform() === "android" : params.get("os") === "android";

const shortSide = Math.min(screen.width, screen.height);
/** 600 is where Android starts to call a device a tablet */
export const device: Device = isAndroid ? (shortSide >= 600 ? "android-tablet" : "android-phone") : shortSide >= 700 ? "ipad" : "iphone";

const nativeStore: KeyValueStore = {
  read: async (keys) => (await native.readValues({ keys })).values,
  async write(changes) {
    const set: Record<string, string> = {};
    const remove: string[] = [];
    for (const [key, value] of Object.entries(changes)) {
      if (value === null) remove.push(key);
      else set[key] = value;
    }
    await native.writeValues({ set, remove });
  },
};

const nativeSecrets: SecretStore = {
  get: async (key) => (await native.getSecret({ key })).value,
  set: (key, value) => native.setSecret({ key, value }),
  remove: (key) => native.removeSecret({ key }),
};

/** The API accepts no calls from a web page, so they start from the native side */
const nativeTransport: Transport = async ({ url, method, headers, body }) => {
  const response = await CapacitorHttp.request({
    url, method, headers, data: body === undefined ? undefined : JSON.parse(body), connectTimeout: 20000, readTimeout: 60000,
  });
  return { status: response.status, text: typeof response.data === "string" ? response.data : JSON.stringify(response.data) };
};

/** Only to work on the interface in a browser, with fake notes. It is not in the app which is distributed */
const previewStore: KeyValueStore = {
  read: async (keys) => Object.fromEntries(keys.map((key) => [key, localStorage.getItem("notefox." + key)]).filter(([, value]) => value !== null)),
  async write(changes) {
    for (const [key, value] of Object.entries(changes)) {
      if (value === null) localStorage.removeItem("notefox." + key);
      else localStorage.setItem("notefox." + key, value);
    }
  },
};
const previewTransport: Transport = async ({ url, method, headers, body }) => {
  const response = await fetch(url, { method, headers, body });
  return { status: response.status, text: await response.text() };
};
const previewSecrets: SecretStore = {
  get: async (key) => sessionStorage.getItem(key),
  set: async (key, value) => sessionStorage.setItem(key, value),
  remove: async (key) => sessionStorage.removeItem(key),
};

export const keyValues = isNative ? nativeStore : previewStore;
export const secrets = isNative ? nativeSecrets : previewSecrets;
export const transport = isNative ? nativeTransport : previewTransport;
