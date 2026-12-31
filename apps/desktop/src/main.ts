import "@notefox/ui/styles.css";
import "./styles.css";
import { createApp, type Component } from "vue";
import { appKey, createSharedState, followSettings, type App } from "./app";
import { startDesktop } from "./desktop";
import { connectToEngine, serveWindows, type NotesService } from "./engine/bridge";
import { Service, type SharedState } from "./engine/service";
import { createPlatform, type Platform } from "./platform";
import MainWindow from "./views/MainWindow.vue";
import NoteWindow from "./views/NoteWindow.vue";
import QuickWindow from "./views/QuickWindow.vue";
import StickyWindow from "./views/StickyWindow.vue";
import { MESSAGES } from "./windows";

const VIEWS: Record<Platform["kind"], Component> = { main: MainWindow, note: NoteWindow, sticky: StickyWindow, quick: QuickWindow };

async function createContext(platform: Platform): Promise<App> {
  let state: SharedState | undefined;
  const receive = (change: Partial<SharedState>) => { if (state) Object.assign(state, change); };
  if (platform.kind !== "main") {
    const notes = await connectToEngine(platform, receive);
    state = createSharedState(await notes.getState());
    return { platform, state, notes, engine: null };
  }
  const engine = await Service.start(platform, {
    onState(change) {
      receive(change);
      void platform.emit(null, "engine-state", change);
    },
  });
  state = createSharedState({ ...engine.state });
  return { platform, state, notes: engine satisfies NotesService, engine };
}

/** The menu of the browser (Reload, Inspect...) has nothing to do in an app: it stays only where there is a text to correct or to copy */
function keepOnlyTextMenus(): void {
  addEventListener("contextmenu", (event) => {
    const target = event.target as Element | null;
    if (!target?.closest?.("input, textarea, [contenteditable='true']") && !getSelection()?.toString()) event.preventDefault();
  });
}

/** The web view opens a file dropped where nobody takes it, in place of the app */
function keepDroppedFilesOut(): void {
  addEventListener("dragover", (event) => {
    if (event.defaultPrevented || !event.dataTransfer?.types.includes("Files")) return;
    event.preventDefault();
    if (!(event.target as Element | null)?.closest?.(".app-pane__scroll")) event.dataTransfer.dropEffect = "none";
  });
  addEventListener("drop", (event) => { if (event.dataTransfer?.types.includes("Files")) event.preventDefault(); });
}

async function start(): Promise<void> {
  const platform = await createPlatform();
  const context = await createContext(platform);
  if (platform.isNative) keepOnlyTextMenus();
  keepDroppedFilesOut();
  followSettings(context.state);
  const root = document.getElementById("app")!;
  root.className = "nf";
  root.dataset.os = platform.os;
  root.dataset.window = platform.kind;
  const app = createApp(VIEWS[platform.kind]);
  app.provide(appKey, context);
  app.config.errorHandler = (error) => console.error("[app]", error);
  if (context.engine) await serveWindows(platform, context.engine);
  app.mount(root);
  if (platform.kind === "sticky" || platform.kind === "quick") new ResizeObserver(() => platform.window.refreshShadow?.()).observe(root);

  platform.window.onFocus((focused) => {
    root.dataset.focused = String(focused);
    void platform.emit("main", MESSAGES.focus, { label: platform.label, focused });
  });
  if (context.engine) await startDesktop(context as App & { engine: Service });
  else await platform.window.focus();
}

start().catch((error) => {
  console.error("[start]", error);
  const message = document.createElement("p");
  message.className = "app-failed";
  message.textContent = `Notefox: ${error instanceof Error ? error.message : String(error)}`;
  document.body.append(message);
  // Without this a failure at the start would leave the program running with no window
  void createPlatform().then((platform) => platform.window.show());
});
