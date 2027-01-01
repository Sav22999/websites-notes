import type { TrayIconChoice } from "../engine/settings";
import type { KeyValueStore, SecretStore, Transport } from "@notefox/core";

export type Os = "mac" | "windows" | "linux";
export type WindowKind = "main" | "note" | "sticky" | "quick";
export interface Rect { x: number; y: number; width: number; height: number }

export interface WindowSpec {
  label: string;
  kind: WindowKind;
  params?: Record<string, string>;
  title: string;
  rect: Partial<Rect> & { width: number; height: number };
  min?: { width: number; height: number };
  /** No frame and no ground: sticky notes and quick note draw their own */
  bare?: boolean;
  onTop?: boolean;
}

export interface MenuEntry { id?: string; label?: string; accelerator?: string; native?: string; items?: MenuEntry[]; separator?: boolean; enabled?: boolean }

/** This window */
export interface WindowControls {
  show(): Promise<void>;
  hide(): Promise<void>;
  close(): Promise<void>;
  focus(): Promise<void>;
  minimize(): Promise<void>;
  toggleMaximize(): Promise<void>;
  setTitle(title: string): Promise<void>;
  setOnTop(onTop: boolean): Promise<void>;
  /**
   * Only on macOS, where the page knows of the pointer only while its window is in use: from now on `pointer-over` says
   * whether it is on this window, and `tooltip` is shown when it stays there. Elsewhere `:hover` and `title` are enough.
   */
  watchPointer?(tooltip: string | null): Promise<void>;
  /** Only on macOS, for the windows without a frame: their shadow does not follow by itself what is drawn in them */
  refreshShadow?(): void;
  setResizable(resizable: boolean, min?: { width: number; height: number }): Promise<void>;
  getRect(): Promise<Rect>;
  setRect(rect: Partial<Rect>): Promise<void>;
  /** Screen where the window is, without the bars of the system */
  getWorkArea(): Promise<Rect>;
  /** Moved or resized by the user */
  onRect(handler: (rect: Rect) => void): void;
  onFocus(handler: (focused: boolean) => void): void;
  /** The user wants to close it: answer false to keep it open */
  onClose(handler: () => boolean | Promise<boolean>): void;
}

/** Everything that depends on the system. In a browser there is a version for the tests, with sample notes */
export interface Platform {
  os: Os;
  isNative: boolean;
  version: string;
  label: string;
  kind: WindowKind;
  params: URLSearchParams;
  window: WindowControls;

  kv: KeyValueStore;
  secrets: SecretStore;
  transport: Transport;

  /** Started by the system together with the computer: no window is shown */
  isStartedHidden(): Promise<boolean>;
  openWindow(spec: WindowSpec): Promise<void>;
  /** False when it is not open */
  focusWindow(label: string): Promise<boolean>;
  closeWindow(label: string): Promise<void>;
  emit(target: string | null, event: string, payload?: unknown): Promise<void>;
  listen<T>(event: string, handler: (payload: T) => void): Promise<() => void>;

  openUrl(url: string): Promise<void>;
  readClipboard(): Promise<string>;
  writeClipboard(text: string): Promise<void>;
  readClipboardImage(): Promise<Blob | null>;
  /** The name of the file, null when the user gave up */
  saveFile(name: string, text: string): Promise<string | null>;
  openFile(): Promise<{ name: string; text: string } | null>;
  pickImage(): Promise<Blob | null>;
  /** Only where the system lets the user draw an area of the screen */
  capture?: {
    /** False without the permission of the system, which is asked at the same time */
    isAllowed(): Promise<boolean>;
    /** Null when the user gave up */
    area(): Promise<Blob | null>;
    openSettings(): Promise<void>;
  };

  getAutostart(): Promise<boolean>;
  setAutostart(active: boolean): Promise<void>;
  /** False when another app already uses the shortcut */
  setGlobalShortcut(accelerator: string | null, handler: () => void): Promise<boolean>;
  setTray(menu: MenuEntry[] | null, icon: TrayIconChoice, tooltip: string, onOpen: (area: Rect | null) => void, onSelect: (id: string) => void): Promise<void>;
  /** Changes the icon of `setTray`, which stays where it is */
  setTrayIcon(icon: TrayIconChoice): Promise<void>;
  /** Only on the Mac: elsewhere the menus are in the window */
  setMenu?: (menu: MenuEntry[], onSelect: (id: string) => void) => Promise<void>;
  onOpenUrl(handler: (url: string) => void): Promise<void>;
  /** Quit was asked: everything is saved, then `quit()` ends the program */
  onQuitRequest(handler: () => void): Promise<void>;
  quit(): Promise<void>;

  /** Only in the packages which can replace themselves with a new version */
  updates?: {
    /** The new version, null when there is none */
    check(): Promise<string | null>;
    /** `onProgress` goes from 0 to 100. Nothing is downloaded again when it is already here */
    download(onProgress: (percent: number) => void): Promise<void>;
    /** On Windows the program ends here. It fails with "cancelled" when the user does not give the password */
    install(): Promise<void>;
  };
  restart(): Promise<void>;
}
