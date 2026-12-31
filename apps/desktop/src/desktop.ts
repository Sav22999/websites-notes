/** What the main window does for the whole program: menus, icon next to the clock, shortcut, quick note, quit. */
import { locale } from "@notefox/ui";
import { watch } from "vue";
import type { App } from "./app";
import { buildMacMenu, buildTrayMenu, type CommandId } from "./commands";
import type { Service } from "./engine/service";
import { keepOnScreen } from "./engine/stickies";
import { notify } from "./notify";
import { reportSavAccountResult } from "./parts/savaccount";
import type { Rect } from "./platform";
import { t } from "./texts";
import { MESSAGES, WINDOW_COMMANDS } from "./windows";

const PLACE_KEY = "app:window";
export const QUICK_SIZE = { width: 400, height: 588 };
const QUIT = "quit-request";

/** Notefox keeps running for the sticky notes and the quick note, as long as there is a way to come back to it */
export function closeMainWindow({ platform, state }: App): void {
  if (platform.os === "mac" || state.settings.tray) void platform.window.hide();
  else void platform.emit("main", QUIT);
}

export async function startDesktop(app: App & { engine: Service }): Promise<void> {
  const { platform, state, engine } = app;
  let focused: string | null = "main";
  await platform.listen<{ label: string; focused: boolean }>(MESSAGES.focus, (event) => {
    if (event.focused) focused = event.label;
    else if (focused === event.label) focused = null;
  });

  // The quick note opens under the icon, or at the top of the screen with the shortcut
  async function openQuick(icon: Rect | null) {
    const area = await platform.window.getWorkArea();
    const { width, height } = QUICK_SIZE;
    const wanted = icon
      ? { x: icon.x + icon.width / 2 - width / 2, y: icon.y > area.y + area.height / 2 ? area.y + area.height - height - 12 : area.y + 8 }
      : { x: area.x + (area.width - width) / 2, y: area.y + area.height * 0.15 };
    const rect = keepOnScreen({ ...wanted, width, height }, area);
    await platform.emit("quick", MESSAGES.quickShown, rect);
    if (await platform.focusWindow("quick")) return;
    await platform.openWindow({ label: "quick", kind: "quick", title: t("quick.title"), rect, bare: true, onTop: true });
  }
  await platform.listen(MESSAGES.openQuick, () => void openQuick(null));

  async function runCommand(id: string) {
    if (id === "quit") return platform.emit("main", QUIT);
    if (id === "quick-note") return openQuick(null);
    if ((WINDOW_COMMANDS as readonly string[]).includes(id)) {
      if (focused) await platform.emit(focused, MESSAGES.command, id);
      return;
    }
    await platform.window.focus();
    if (id !== "open-app") await platform.emit("main", MESSAGES.command, id as CommandId);
  }

  const report = (error: unknown) => console.error("[desktop]", error);
  watch(locale, () => void platform.setMenu?.(buildMacMenu(), (id) => void runCommand(id)).catch(report), { immediate: true });
  watch([locale, () => state.settings.tray], ([, tray]) => {
    void platform.setTray(tray ? buildTrayMenu() : null, state.settings.trayIcon, "Notefox", (icon) => void openQuick(icon), (id) => void runCommand(id)).catch(report);
  }, { immediate: true });
  watch(() => state.settings.trayIcon, (icon) => void platform.setTrayIcon(icon).catch(report));
  const registered = await platform.setGlobalShortcut(state.settings.quickNoteShortcut || null, () => void openQuick(null)).catch(() => false);
  if (!registered) console.warn("[desktop] the shortcut of the quick note is used by another app");

  await platform.onOpenUrl(async (url) => {
    await platform.window.focus();
    const result = await engine.finishSavAccount(url);
    if (result) reportSavAccountResult(result);
  });

  let quitting = false;
  await platform.onQuitRequest(async () => {
    if (quitting) return;
    quitting = true;
    await platform.emit(null, MESSAGES.beforeQuit);
    // The windows send their last changes, then everything is written on the disk
    await new Promise((resolve) => setTimeout(resolve, 250));
    await engine.stop().catch(report);
    await platform.quit();
  });
  platform.window.onClose(() => {
    closeMainWindow(app);
    return false;
  });

  // The window comes back where it was
  const saved = (await platform.kv.read([PLACE_KEY]))[PLACE_KEY];
  const area = await platform.window.getWorkArea();
  if (saved) {
    try {
      await platform.window.setRect(keepOnScreen(JSON.parse(saved), area));
    } catch (error) {
      report(error);
    }
  }
  let timer: ReturnType<typeof setTimeout> | undefined;
  platform.window.onRect((rect) => {
    clearTimeout(timer);
    timer = setTimeout(() => void platform.kv.write({ [PLACE_KEY]: JSON.stringify(rect) }), 500);
  });

  if (!(await platform.isStartedHidden())) await platform.window.focus();
  await engine.reopenStickies(area);
  watch(() => state.saveError, (failed) => { if (failed) notify(t("sync.saveError"), t("sync.saveErrorText"), "danger"); });
}
