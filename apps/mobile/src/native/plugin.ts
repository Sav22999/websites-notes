import { registerPlugin, type PluginListenerHandle } from "@capacitor/core";

/** Native part of the app: ios/App/App/NotefoxPlugin.swift and android/.../NotefoxPlugin.java */
export interface NotefoxPlugin {
  readValues(options: { keys: string[] }): Promise<{ values: Record<string, string> }>;
  /** All the changes are written, or none */
  writeValues(options: { set: Record<string, string>; remove: string[] }): Promise<void>;

  getSecret(options: { key: string }): Promise<{ value: string | null }>;
  setSecret(options: { key: string; value: string }): Promise<void>;
  removeSecret(options: { key: string }): Promise<void>;

  /** What the user sent to Notefox with Share. It stays there until it is removed, so nothing is lost if the app is closed */
  getShared(): Promise<{ items: SharedItem[] }>;
  removeShared(options: { ids: string[] }): Promise<void>;
  /** iPhone and iPad: labels and notes of each page, for the panel of Share, which cannot open the notes */
  setShareContext(options: { context: string }): Promise<void>;
  addListener(event: "shared", listener: () => void): Promise<PluginListenerHandle>;

  getSubscription(): Promise<NativeSubscription>;
  buySubscription(): Promise<{ result: "bought" | "cancelled" | "pending" | "failed" }>;
  restoreSubscription(): Promise<NativeSubscription>;
  manageSubscription(): Promise<void>;
  addListener(event: "subscription", listener: () => void): Promise<PluginListenerHandle>;

  /** In the browser chosen by the user, not inside the app */
  openAddress(options: { url: string }): Promise<void>;
  /** iPhone and iPad: whether the Safari extension is on. null when the system does not say it */
  getSafariExtension(): Promise<{ enabled: boolean | null }>;
  openSystemSettings(): Promise<void>;
  /** Android: asks where to save a copy of a file of the app. `saved` is false when the user closes the window */
  saveFile(options: { name: string; uri: string }): Promise<{ saved: boolean }>;
  /** The parts drawn by the system (what is behind the keyboard, menus, alerts) follow the theme chosen in the app */
  setTheme(options: { theme: "system" | "light" | "dark"; isDark: boolean }): Promise<void>;
}

export interface SharedItem {
  id: string;
  title: string;
  text: string;
  url: string;
  /** Already completed in the panel of Share: it only has to be saved */
  saved?: { kind: "global" | "domain" | "page"; color: string; folder: string; tags: string[] };
}

export interface NativeSubscription {
  /** false: the store did not answer, so the last known state is still good */
  known: boolean;
  active: boolean;
  /** Milliseconds */
  expires: number | null;
  inTrial: boolean;
  willRenew: boolean;
  /** The 7 days of trial are offered only once for each account of the store */
  trialAvailable: boolean;
  /** Price written by the store, in the currency of the user */
  price: string | null;
}

export const native = registerPlugin<NotefoxPlugin>("Notefox");
