import { nextTick, ref, shallowRef } from "vue";
import { beforeEach, expect, it, vi } from "vitest";
import { createApi, createMemoryStore, type Session } from "@notefox/core";

const platform = vi.hoisted(() => ({ kv: {} as any, resume: () => {}, requests: 0, messages: [] as unknown[] }));
vi.mock("@capacitor/app", () => ({ App: { addListener: (_name: string, run: () => void) => { platform.resume = run; } } }));
vi.mock("../src/native/platform", () => ({ isAndroid: true, isNative: false, get keyValues() { return platform.kv; } }));
vi.mock("../src/app/subscription", () => ({ isUnlocked: ref(true) }));
vi.mock("../src/app/notefox", () => ({
  session: shallowRef<Session | null>(null),
  api: createApi(async () => {
    platform.requests++;
    return { status: 200, text: JSON.stringify({ code: 200, data: { messages: platform.messages } }) };
  }),
}));

const message = (id: number, kind: string, changes = {}) => ({
  id, kind, products: ["mobile"], systems: ["android"], languages: [], account: "all", "version-min": "6.0", "version-max": null, start: null, end: null, url: null,
  texts: { en: { title: `Message ${id}`, text: "Text", button: "" } }, ...changes,
});
const settle = async () => { for (let i = 0; i < 20; i++) await nextTick(); };

beforeEach(() => {
  vi.resetModules();
  document.body.replaceChildren();
});

it("asks once inside the app, and opens an important message only when nothing else is happening", async () => {
  platform.kv = createMemoryStore();
  platform.messages = [message(1, "news"), message(2, "warning"), message(3, "important"), message(4, "important", { systems: ["ios"] })];
  const navigation = await import("../src/app/navigation");
  const { settings } = await import("../src/app/settings");
  const box = await import("../src/app/server-messages");
  settings.started = false;
  box.startMessages();
  await settle();
  expect([platform.requests, box.noticeMessage.value]).toEqual([0, null]);

  const field = document.body.appendChild(document.createElement("input"));
  field.focus();
  const release = navigation.openLayer(() => {});
  settings.started = true;
  await settle();
  expect([platform.requests, box.noticeMessage.value?.id, box.importantMessage.value]).toEqual([1, 2, null]);
  release();
  await settle();
  expect(box.importantMessage.value).toBeNull();
  navigation.open({ name: "note", note: { url: "https://example.com", id: "1" } });
  field.blur();
  await new Promise((resolve) => setTimeout(resolve));
  expect(box.importantMessage.value).toBeNull();
  navigation.back();
  await settle();
  expect(box.importantMessage.value?.id).toBe(3);

  // Seen: never again, also after opening the app another time
  box.importantMessage.value = null;
  box.closeMessage(2);
  platform.resume();
  await settle();
  expect([box.importantMessage.value, box.noticeMessage.value?.id, platform.requests]).toEqual([null, 1, 1]);
  expect(platform.kv.data.get("server-messages-closed")).toBe("[3,2]");
});
