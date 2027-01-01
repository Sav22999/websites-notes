/** The app in a normal browser, to look at the screens without building it: sample notes in memory, no account, no network. */
import { createMemorySecrets, createMemoryStore } from "@notefox/core";
import { createDemo } from "./demo";
import type { Os, Platform, Rect, WindowKind } from "./types";

export async function createBrowserPlatform(): Promise<Platform> {
  const params = new URLSearchParams(location.search);
  const kind = (params.get("window") as WindowKind | null) ?? "main";
  const label = params.get("label") ?? "main";
  const channel = new BroadcastChannel("notefox-preview");
  const listeners = new Map<string, Set<(payload: never) => void>>();
  const deliver = (target: string | null, event: string, payload: unknown) => {
    if (target === null || target === label) listeners.get(event)?.forEach((handler) => handler(payload as never));
  };
  channel.onmessage = ({ data }) => deliver(data.target, data.event, data.payload);
  const opened = new Map<string, Window | null>();
  const getRect = (): Rect => ({ x: screenX, y: screenY, width: innerWidth, height: innerHeight });
  const nothing = async () => undefined;

  return {
    os: (params.get("os") as Os | null) ?? "mac",
    isNative: false,
    version: "6.0.2",
    label,
    kind,
    params,
    window: {
      show: nothing, hide: nothing, focus: nothing, minimize: nothing, toggleMaximize: nothing, setOnTop: nothing, setResizable: nothing,
      close: async () => window.close(),
      setTitle: async (title) => { document.title = title; },
      getRect: async () => getRect(),
      setRect: async (rect) => { if (kind === "sticky") resizeTo(rect.width ?? innerWidth, rect.height ?? innerHeight); },
      getWorkArea: async () => ({ x: 0, y: 0, width: screen.availWidth, height: screen.availHeight }),
      onRect: (handler) => addEventListener("resize", () => handler(getRect())),
      onFocus(handler) {
        addEventListener("focus", () => handler(true));
        addEventListener("blur", () => handler(false));
      },
      onClose: () => undefined,
    },
    kv: createMemoryStore(params.has("empty") ? {} : createDemo()),
    secrets: createMemorySecrets(),
    transport: async () => { throw new Error("no network in the preview"); },

    isStartedHidden: async () => false,
    async openWindow(spec) {
      const query = new URLSearchParams({ window: spec.kind, label: spec.label, os: params.get("os") ?? "mac", ...spec.params });
      opened.set(spec.label, open(`?${query}`, spec.label, `width=${spec.rect.width},height=${spec.rect.height}`));
    },
    async focusWindow(target) {
      const other = opened.get(target);
      if (!other || other.closed) return false;
      other.focus();
      return true;
    },
    closeWindow: async (target) => opened.get(target)?.close(),
    async emit(target, event, payload) {
      const copy = payload === undefined ? undefined : JSON.parse(JSON.stringify(payload));
      channel.postMessage({ target, event, payload: copy });
      queueMicrotask(() => deliver(target, event, copy));
    },
    async listen(event, handler) {
      if (!listeners.has(event)) listeners.set(event, new Set());
      listeners.get(event)!.add(handler as (payload: never) => void);
      return () => void listeners.get(event)!.delete(handler as (payload: never) => void);
    },

    openUrl: async (url) => void open(url, "_blank", "noopener"),
    readClipboard: async () => params.get("clipboard") ?? "",
    writeClipboard: (text) => navigator.clipboard.writeText(text),
    readClipboardImage: async () => null,
    async saveFile(name, text) {
      const link = document.createElement("a");
      link.href = URL.createObjectURL(new Blob([text], { type: "application/json" }));
      link.download = name;
      link.click();
      return name;
    },
    openFile: () => new Promise((resolve) => {
      const input = Object.assign(document.createElement("input"), { type: "file", accept: ".json" });
      input.onchange = async () => resolve(input.files?.[0] ? { name: input.files[0].name, text: await input.files[0].text() } : null);
      input.oncancel = () => resolve(null);
      input.click();
    }),
    pickImage: () => new Promise((resolve) => {
      const input = Object.assign(document.createElement("input"), { type: "file", accept: "image/*" });
      input.onchange = () => resolve(input.files?.[0] ?? null);
      input.oncancel = () => resolve(null);
      input.click();
    }),

    // ?capture=denied|failed|esc, or the size of the image: ?capture=2880x1800
    capture: !params.has("capture") ? undefined : {
      isAllowed: async () => params.get("capture") !== "denied",
      async area() {
        const wanted = params.get("capture")!;
        if (wanted === "failed") throw new Error("could not create image from rect");
        const [width, height] = wanted.split("x").map(Number);
        if (!width || !height) return null;
        const canvas = Object.assign(document.createElement("canvas"), { width, height });
        const context = canvas.getContext("2d")!;
        context.fillStyle = "teal";
        context.fillRect(0, 0, width, height);
        return new Promise((resolve) => canvas.toBlob(resolve, "image/png"));
      },
      openSettings: nothing,
    },

    getAutostart: async () => false,
    setAutostart: nothing,
    setGlobalShortcut: async () => true,
    setTray: nothing,
    setTrayIcon: nothing,
    onOpenUrl: nothing,
    onQuitRequest: nothing,
    quit: nothing,

    // ?update=6.1.0, and ?update=6.1.0,failed for one which cannot be installed
    updates: !params.has("update") ? undefined : {
      check: async () => params.get("update")!.split(",")[0] || null,
      async download(onProgress) {
        for (let percent = 0; percent <= 100; percent += 4) {
          onProgress(percent);
          await new Promise((resolve) => setTimeout(resolve, 60));
        }
      },
      install: async () => { if (params.get("update")!.endsWith(",failed")) throw new Error("read-only"); },
    },
    restart: async () => location.reload(),
  };
}
