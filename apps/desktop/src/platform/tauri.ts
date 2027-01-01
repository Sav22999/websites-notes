import type { HttpRequest, HttpResponse } from "@notefox/core";
import { API_URL } from "@notefox/core";
import { getVersion } from "@tauri-apps/api/app";
import { Channel, invoke } from "@tauri-apps/api/core";
import { LogicalPosition, LogicalSize } from "@tauri-apps/api/dpi";
import { emit, emitTo, listen } from "@tauri-apps/api/event";
import { Image } from "@tauri-apps/api/image";
import { CheckMenuItem, Menu, MenuItem, PredefinedMenuItem, Submenu } from "@tauri-apps/api/menu";
import { TrayIcon } from "@tauri-apps/api/tray";
import { WebviewWindow, getCurrentWebviewWindow } from "@tauri-apps/api/webviewWindow";
import { currentMonitor, primaryMonitor } from "@tauri-apps/api/window";
import * as autostart from "@tauri-apps/plugin-autostart";
import * as clipboard from "@tauri-apps/plugin-clipboard-manager";
import { getCurrent, onOpenUrl } from "@tauri-apps/plugin-deep-link";
import * as shortcuts from "@tauri-apps/plugin-global-shortcut";
import { openUrl } from "@tauri-apps/plugin-opener";
import type { TrayIconChoice } from "../engine/settings";
import type { MenuEntry, Os, Platform, Rect, WindowControls, WindowKind, WindowSpec } from "./types";

const toBlob = async (dataUrl: string | null) => (dataUrl ? (await fetch(dataUrl)).blob() : null);

function createWindowControls(os: Os): WindowControls {
  const window = getCurrentWebviewWindow();
  const getRect = async (): Promise<Rect> => {
    const [scale, position, size] = await Promise.all([window.scaleFactor(), window.outerPosition(), window.innerSize()]);
    const at = position.toLogical(scale);
    const area = size.toLogical(scale);
    return { x: at.x, y: at.y, width: area.width, height: area.height };
  };
  return {
    show: () => window.show(),
    hide: () => window.hide(),
    // destroy() does not ask again: what had to be saved has already been saved
    close: () => window.destroy(),
    focus: async () => { await window.show(); await window.unminimize(); await window.setFocus(); },
    minimize: () => window.minimize(),
    toggleMaximize: () => window.toggleMaximize(),
    setTitle: (title) => invoke("set_title", { title }),
    setOnTop: (onTop) => window.setAlwaysOnTop(onTop),
    watchPointer: os === "mac" ? (tooltip) => invoke("watch_pointer", { tooltip }) : undefined,
    refreshShadow: os === "mac" ? () => {
      // Also a little later: the page is drawn by another process, after the window has changed
      for (const delay of [0, 60, 300]) setTimeout(() => void invoke("refresh_shadow"), delay);
    } : undefined,
    setResizable: async (resizable, min) => {
      await window.setMinSize(min ? new LogicalSize(min.width, min.height) : null);
      await window.setResizable(resizable);
    },
    getRect,
    async setRect(rect) {
      const current = await getRect();
      const next = { ...current, ...rect };
      if (rect.width !== undefined || rect.height !== undefined) await window.setSize(new LogicalSize(next.width, next.height));
      if (rect.x !== undefined || rect.y !== undefined) await window.setPosition(new LogicalPosition(next.x, next.y));
    },
    async getWorkArea() {
      const monitor = (await currentMonitor()) ?? (await primaryMonitor());
      if (!monitor) return { x: 0, y: 0, width: 1280, height: 800 };
      const at = monitor.workArea.position.toLogical(monitor.scaleFactor);
      const size = monitor.workArea.size.toLogical(monitor.scaleFactor);
      return { x: at.x, y: at.y, width: size.width, height: size.height };
    },
    onRect(handler) {
      const report = () => void getRect().then(handler);
      void window.onMoved(report);
      void window.onResized(report);
    },
    onFocus: (handler) => void window.onFocusChanged(({ payload }) => handler(payload)),
    onClose: (handler) => void window.onCloseRequested(async (event) => {
      event.preventDefault();
      if (await handler()) await window.destroy();
    }),
  };
}

type NativeMenuItem = Submenu | MenuItem | PredefinedMenuItem | CheckMenuItem;

async function buildMenuItems(entries: MenuEntry[], onSelect: (id: string) => void): Promise<NativeMenuItem[]> {
  return Promise.all(entries.map(async (entry) => {
    if (entry.separator) return PredefinedMenuItem.new({ item: "Separator" });
    if (entry.native) return PredefinedMenuItem.new({ item: entry.native as "Quit", text: entry.label });
    if (entry.items) return Submenu.new({ text: entry.label!, items: await buildMenuItems(entry.items, onSelect) });
    return MenuItem.new({ id: entry.id, text: entry.label!, accelerator: entry.accelerator, enabled: entry.enabled ?? true, action: () => onSelect(entry.id!) });
  }));
}

export async function createTauriPlatform(): Promise<Platform> {
  const params = new URLSearchParams(location.search);
  const os = await invoke<Os>("get_os");
  const { label } = getCurrentWebviewWindow();
  let tray: TrayIcon | null = null;
  let trayChoice: TrayIconChoice = "auto";
  // One change at a time: two together could leave two icons
  let trayWork: Promise<unknown> = Promise.resolve();
  const inTurn = <T>(work: () => Promise<T>): Promise<T> => {
    const next = trayWork.catch(() => undefined).then(work);
    trayWork = next;
    return next;
  };
  const readTrayIcon = async () => Image.fromBytes(await invoke<ArrayBuffer>("tray_icon", { choice: trayChoice }));
  // The Mac gives the colour of the menu bar to a template, also while it is pressed
  const isTemplate = () => os === "mac" && trayChoice === "auto";
  const setTrayIcon = (icon: TrayIconChoice) => inTurn(async () => {
    trayChoice = icon;
    if (isTemplate()) await tray?.setIconTemplated(await readTrayIcon());
    else await tray?.setIcon(await readTrayIcon());
  });
  if (os === "windows" && label === "main") void listen("taskbar-color", () => void setTrayIcon(trayChoice).catch((error: unknown) => console.error("[tray]", error)));
  let currentShortcut: string | null = null;

  return {
    os,
    isNative: true,
    version: await getVersion(),
    label,
    kind: (params.get("window") as WindowKind | null) ?? "main",
    params,
    window: createWindowControls(os),

    kv: {
      read: (keys) => invoke("kv_read", { keys }),
      write: (changes) => invoke("kv_write", { changes }),
    },
    secrets: {
      get: (key) => invoke("secret_get", { key }),
      set: (key, value) => invoke("secret_set", { key, value }),
      remove: (key) => invoke("secret_remove", { key }),
    },
    transport({ url, method, headers, body }: HttpRequest): Promise<HttpResponse> {
      if (!url.startsWith(API_URL + "/")) return Promise.reject(new Error("address not allowed"));
      return invoke("api_call", { request: { path: url.slice(API_URL.length + 1).replace(/\/$/, ""), method, headers, body: body ?? null } });
    },

    isStartedHidden: () => invoke("is_started_hidden"),
    async openWindow(spec: WindowSpec) {
      const query = new URLSearchParams({ window: spec.kind, ...spec.params });
      const { x, y, width, height } = spec.rect;
      const window = new WebviewWindow(spec.label, {
        url: `index.html?${query}`, title: spec.title, width, height, x, y, center: x === undefined, visible: false,
        minWidth: spec.min?.width, minHeight: spec.min?.height, alwaysOnTop: spec.onTop ?? false,
        decorations: spec.bare ? false : os === "mac", transparent: spec.bare ?? false, skipTaskbar: spec.bare ?? false,
        // Without a frame Windows would add a white line around the window
        shadow: !(spec.bare && os === "windows"),
        maximizable: !spec.bare, minimizable: !spec.bare, acceptFirstMouse: true, dragDropEnabled: false, zoomHotkeysEnabled: false,
        ...(os === "mac" && !spec.bare ? { titleBarStyle: "overlay" as const, hiddenTitle: true, trafficLightPosition: new LogicalPosition(20, 26) } : {}),
      });
      await new Promise<void>((resolve, reject) => {
        void window.once("tauri://created", () => resolve());
        void window.once("tauri://error", (event) => reject(new Error(String(event.payload))));
      });
    },
    async focusWindow(target) {
      const window = await WebviewWindow.getByLabel(target);
      if (!window) return false;
      await window.show();
      await window.unminimize();
      await window.setFocus();
      return true;
    },
    async closeWindow(target) {
      await (await WebviewWindow.getByLabel(target))?.destroy();
    },
    emit: (target, event, payload) => (target === null ? emit(event, payload) : emitTo(target, event, payload)),
    // Without a target Tauri also gives a window the messages sent to the others
    listen: (event, handler) => listen(event, ({ payload }) => handler(payload as never), { target: label }),

    openUrl: (url) => openUrl(url),
    readClipboard: () => clipboard.readText().catch(() => ""),
    writeClipboard: (text) => clipboard.writeText(text),
    async readClipboardImage() {
      try {
        const image = await clipboard.readImage();
        const [{ width, height }, pixels] = [await image.size(), await image.rgba()];
        const canvas = document.createElement("canvas");
        canvas.width = width;
        canvas.height = height;
        canvas.getContext("2d")!.putImageData(new ImageData(new Uint8ClampedArray(pixels), width, height), 0, 0);
        return await new Promise((resolve) => canvas.toBlob(resolve, "image/png"));
      } catch {
        return null;
      }
    },
    saveFile: (name, text) => invoke("save_file", { name, text }),
    openFile: () => invoke("open_file"),
    pickImage: async () => toBlob(await invoke("pick_image")),
    capture: os !== "mac" ? undefined : {
      isAllowed: () => invoke("can_capture"),
      area: async () => toBlob(await invoke("capture_area")),
      openSettings: () => invoke("open_capture_settings"),
    },

    getAutostart: () => autostart.isEnabled(),
    setAutostart: (active) => (active ? autostart.enable() : autostart.disable()),
    async setGlobalShortcut(accelerator, handler) {
      if (currentShortcut) await shortcuts.unregister(currentShortcut).catch(() => undefined);
      currentShortcut = null;
      if (!accelerator) return true;
      try {
        // A page loaded again (only while developing) finds its own shortcut still taken
        if (import.meta.env.DEV) await shortcuts.unregister(accelerator).catch(() => undefined);
        await shortcuts.register(accelerator, (event) => { if (event.state === "Pressed") handler(); });
        currentShortcut = accelerator;
        return true;
      } catch {
        return false;
      }
    },
    setTrayIcon,
    setTray: (menu, icon, tooltip, onOpen, onSelect) => inTurn(async () => {
      trayChoice = icon;
      await tray?.close();
      tray = null;
      if (!menu) return;
      tray = await TrayIcon.new({
        id: "notefox", tooltip, icon: await readTrayIcon(), iconAsTemplate: isTemplate(),
        menu: await Menu.new({ items: await buildMenuItems(menu, onSelect) }), showMenuOnLeftClick: os === "linux",
        action(event) {
          if (event.type !== "Click" || event.button !== "Left" || event.buttonState !== "Up") return;
          const { position, size } = event.rect;
          const scale = devicePixelRatio;
          onOpen({ x: position.x / scale, y: position.y / scale, width: size.width / scale, height: size.height / scale });
        },
      });
    }),
    setMenu: os === "mac"
      ? async (menu, onSelect) => void (await (await Menu.new({ items: await buildMenuItems(menu, onSelect) })).setAsAppMenu())
      : undefined,
    async onOpenUrl(handler) {
      (await getCurrent())?.forEach(handler);
      await onOpenUrl((urls) => urls.forEach(handler));
    },
    onQuitRequest: async (handler) => void (await listen("quit-request", handler)),
    quit: () => invoke("quit"),

    // Only the main window may ask it
    updates: label === "main" && (await invoke<boolean>("can_update")) ? {
      check: () => invoke("update_check"),
      download: (onProgress) => invoke("update_download", { progress: new Channel<number>(onProgress) }),
      install: () => invoke("update_install"),
    } : undefined,
    restart: () => invoke("restart"),
  };
}
