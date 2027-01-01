import { setLocale } from "@notefox/ui";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { reactive } from "vue";
import type { App } from "../src/app";
import { Service, type SharedState } from "../src/engine/service";
import { messages } from "../src/notify";
import { createUpdates } from "../src/updates";
import { createTestPlatform } from "./helpers";

const steps: string[] = [];
beforeEach(() => { setLocale("en"); steps.length = 0; messages.splice(0); });
afterEach(() => { vi.useRealTimers(); });

async function open(updates: Partial<NonNullable<App["platform"]["updates"]>> | null = {}) {
  const { platform } = createTestPlatform();
  Object.assign(platform, {
    updates: updates && {
      check: async () => { steps.push("check"); return "6.0.3"; }, download: async (report: (percent: number) => void) => { steps.push("download"); report(40); },
      install: async () => { steps.push("install"); }, ...updates,
    },
    emit: async (_target: string | null, event: string) => { steps.push(event); },
    restart: async () => { steps.push("restart"); },
  });
  const state = reactive({}) as SharedState;
  const engine = await Service.start(platform, { onState: (next) => void Object.assign(state, next), apiUrl: "https://false.example/api" });
  Object.assign(state, await engine.getState());
  steps.length = 0;
  return { engine, updates: createUpdates({ platform, notes: engine, engine, state }) };
}

it("downloads the new version, and installs it only when it is asked, after saving", async () => {
  const { engine, updates } = await open();
  const stop = vi.spyOn(engine, "stop").mockImplementation(async () => void steps.push("stop"));
  await updates.install();
  expect(steps).toEqual([]);
  await updates.check();
  expect(updates.state).toMatchObject({ status: "ready", version: "6.0.3", percent: 40 });
  expect(steps).toEqual(["check", "download"]);
  await updates.check();
  expect(steps.length).toBe(2);
  await updates.install();
  expect(steps.slice(2)).toEqual(["before-quit", "install", "before-quit", "stop", "restart"]);
  stop.mockRestore();
});

it("says that this is the last version, or that it could not ask, without messages over the notes", async () => {
  const last = await open({ check: async () => null });
  await last.updates.check();
  expect(last.updates.state.status).toBe("latest");
  const offline = await open({ check: async () => { throw new Error("offline"); } });
  await offline.updates.check();
  expect(offline.updates.state.status).toBe("unreachable");
  const broken = await open({ download: async () => { throw new Error("The signature is not valid"); } });
  await broken.updates.check();
  expect(broken.updates.state.status).toBe("unreachable");
  expect(messages.length).toBe(0);
});

it("goes on with this version when the new one cannot be installed or the password is not given", async () => {
  const cancelled = await open({ install: async () => { throw "cancelled"; } });
  await cancelled.updates.check();
  await cancelled.updates.install();
  expect(cancelled.updates.state).toMatchObject({ status: "ready", isPutOff: false });
  expect(messages.length).toBe(0);
  const failed = await open({ install: async () => { throw new Error("read-only"); } });
  await failed.updates.check();
  await failed.updates.install();
  expect(failed.updates.state.status).toBe("ready");
  expect(messages.map(({ title, kind }) => [title, kind])).toEqual([["The update did not work", "danger"]]);
  expect(steps).not.toContain("restart");
});

it("looks by itself at the start and once a day, unless it is turned off", async () => {
  const { engine, updates } = await open({ check: async () => { steps.push("check"); return null; } });
  vi.useFakeTimers();
  updates.start();
  await vi.advanceTimersByTimeAsync(20_000);
  expect(steps).toEqual(["check"]);
  await vi.advanceTimersByTimeAsync(23 * 3600_000);
  expect(steps.length).toBe(1);
  await vi.advanceTimersByTimeAsync(2 * 3600_000);
  expect(steps.length).toBe(2);
  void engine.changeSettings({ autoUpdate: false });
  await vi.advanceTimersByTimeAsync(72 * 3600_000);
  expect(steps.filter((step) => step === "check").length).toBe(2);
});

it("is not there in the packages which cannot replace themselves", async () => {
  const { updates } = await open(null);
  updates.start();
  await updates.check();
  expect(updates.isSupported).toBe(false);
  expect(updates.state.status).toBe("idle");
});
