/** New versions of the app: found and downloaded without disturbing, installed only when the user says so. */
import { reactive } from "vue";
import type { App } from "./app";
import type { Service } from "./engine/service";
import { notify } from "./notify";
import { t } from "./texts";
import { MESSAGES } from "./windows";

const FIRST_CHECK = 15_000;
const DAY = 24 * 3600_000;

export type Updates = ReturnType<typeof createUpdates>;

export function createUpdates({ platform, state: shared, engine }: App & { engine: Service }) {
  const state = reactive({
    status: "idle" as "idle" | "checking" | "latest" | "downloading" | "ready" | "installing" | "unreachable",
    version: null as string | null,
    percent: 0,
    /** The message at the bottom of the window is hidden until the next start: the settings still have the button */
    isPutOff: false,
  });
  const { updates } = platform;
  let lastCheck = 0;

  /** What goes wrong without the user asking is only written in the settings */
  async function check(): Promise<void> {
    if (!updates || ["checking", "downloading", "ready", "installing"].includes(state.status)) return;
    lastCheck = Date.now();
    state.status = "checking";
    try {
      state.version = await updates.check();
      if (!state.version) return void (state.status = "latest");
      Object.assign(state, { status: "downloading", percent: 0 });
      await updates.download((percent) => { state.percent = percent; });
      state.status = "ready";
    } catch (error) {
      console.warn("[update]", error);
      state.status = "unreachable";
    }
  }

  /** The windows send their last changes, then everything is written on the disk */
  async function save(): Promise<void> {
    await platform.emit(null, MESSAGES.beforeQuit);
    await new Promise((resolve) => setTimeout(resolve, 250));
    await engine.flush();
  }

  async function install(): Promise<void> {
    if (!updates || state.status !== "ready") return;
    state.status = "installing";
    try {
      await save();
      await updates.install();
      // Something may have been written while the files were replaced
      await save();
      await engine.stop();
      await platform.restart();
    } catch (error) {
      state.status = "ready";
      if (String(error).includes("cancelled")) return;
      console.error("[update]", error);
      state.isPutOff = true;
      notify(t("update.failed"), t("update.failedText"), "danger");
    }
  }

  const putOff = () => { state.isPutOff = true; };

  /** Every day, also when the computer sleeps in between: the timers stop with it */
  function start(): void {
    if (!updates) return;
    const isWanted = () => shared.settings.autoUpdate && Date.now() - lastCheck >= DAY;
    const tick = () => { if (isWanted()) void check(); };
    setTimeout(tick, FIRST_CHECK);
    setInterval(tick, 30 * 60_000);
  }

  return { isSupported: Boolean(updates), state, check, install, putOff, start };
}
