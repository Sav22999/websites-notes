import type { HttpRequest, ServerMessage } from "@notefox/core";
import { setLocale } from "@notefox/ui";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { createApp, h, reactive, type App as VueApp } from "vue";
import type { App } from "../src/app";
import { Service, type SharedState } from "../src/engine/service";
import { useServerMessages } from "../src/server-messages";
import { createTestPlatform } from "./helpers";

const message = (id: number, change: Partial<ServerMessage> = {}): ServerMessage => ({
  id, kind: "news", products: [], systems: [], languages: [], account: "all", "version-min": null, "version-max": null, start: null, end: null, url: null,
  texts: { en: { title: `Message ${id}`, text: "Text", button: "" }, it: { title: `Messaggio ${id}`, text: "Testo", button: "" } }, ...change,
});
let view: VueApp | undefined;
let isWatching = true;
beforeEach(() => {
  setLocale("en");
  isWatching = true;
  document.hasFocus = () => isWatching;
});
afterEach(() => { view?.unmount(); document.body.replaceChildren(); });

async function open(list: ServerMessage[], { welcomed = true, kv = undefined as App["platform"]["kv"] | undefined } = {}) {
  const { platform, saved } = createTestPlatform();
  const requests: HttpRequest[] = [];
  let focus: (focused: boolean) => void = () => undefined;
  Object.assign(platform, {
    version: "6.0.0", ...(kv && { kv }), window: { ...platform.window, onFocus: (handler: typeof focus) => { focus = handler; } },
    transport: async (request: HttpRequest) => { requests.push(request); return { status: 200, text: JSON.stringify({ code: 200, data: { messages: list } }) }; },
  });
  const state = reactive({}) as SharedState;
  const engine = await Service.start(platform, { onState: (next) => void Object.assign(state, next), apiUrl: "https://false.example/api" });
  Object.assign(state, await engine.getState());
  if (welcomed) await engine.changeSettings({ welcomed });
  let messages!: ReturnType<typeof useServerMessages>;
  view = createApp({ setup() { messages = useServerMessages({ platform, notes: engine, engine, state }); return () => h("p"); } });
  view.mount(document.body.appendChild(document.createElement("div")));
  await settle();
  const shown = () => [messages.notice.value?.title ?? null, messages.important.value?.title ?? null];
  return { platform, saved, engine, state, requests, messages, shown, visit: async () => { focus(true); await settle(); } };
}
const settle = () => new Promise((resolve) => setTimeout(resolve, 20));

it("asks for the messages without saying anything of who reads them, and chooses them here", async () => {
  const { requests, shown, visit } = await open([message(1), message(2, { systems: ["windows"] }), message(3, { products: ["firefox"] }), message(4, { kind: "important", "version-min": "6.0" }), message(5, { account: "with" })]);
  expect(shown()).toEqual(["Message 1", "Message 4"]);
  expect(requests).toEqual([{ url: "https://false.example/api/messages/", method: "POST", body: "{}", headers: { "Content-Type": "application/json", "User-Agent": "Notefox", "Accept-Language": "*" } }]);
  // Not again for six hours, whatever the times the window comes to the front
  await visit();
  await visit();
  expect(requests.length).toBe(1);
  setLocale("it");
  await settle();
  expect(shown()[0]).toBe("Messaggio 1");
});

it("closes a message for ever, and shows an important one only once", async () => {
  const list = [message(1), message(2), message(3, { kind: "important" })];
  const first = await open(list);
  expect(first.shown()).toEqual(["Message 2", "Message 3"]);
  await first.messages.close(first.messages.notice.value!);
  expect(first.shown()[0]).toBe("Message 1");
  view!.unmount();
  const second = await open(list, { kv: first.platform.kv });
  expect(second.shown()).toEqual(["Message 1", null]);
  // Out of the exports
  await second.engine.exportNotes(null);
  expect(second.saved.map(({ text }) => text.includes("server-messages"))).toEqual([false]);
});

it("asks nothing in the background and before the first choice", async () => {
  isWatching = false;
  const hidden = await open([message(1)]);
  expect(hidden.requests).toEqual([]);
  view!.unmount();
  isWatching = true;
  const fresh = await open([message(1)], { welcomed: false });
  await fresh.visit();
  expect(fresh.requests).toEqual([]);
  await fresh.engine.changeSettings({ welcomed: true });
  await settle();
  expect(fresh.shown()).toEqual(["Message 1", null]);
});

it("keeps an important message for later while someone writes or another window is open", async () => {
  const text = document.body.appendChild(document.createElement("textarea"));
  text.focus();
  const { shown, visit } = await open([message(1, { kind: "important" })]);
  expect(shown()).toEqual([null, null]);
  const other = document.body.appendChild(document.createElement("div"));
  other.setAttribute("role", "dialog");
  text.blur();
  await visit();
  expect(shown()).toEqual([null, null]);
  other.remove();
  text.focus();
  text.blur();
  await vi.waitFor(() => expect(shown()).toEqual([null, "Message 1"]));
});
