/** The pane stays on the screen while the notes change in it */
import { setLocale } from "@notefox/ui";
import { afterEach, beforeAll, expect, it, vi } from "vitest";
import { createApp, h, nextTick, reactive, shallowRef, type App as VueApp } from "vue";
import { appKey, type App } from "../src/app";
import { Service, type SharedState } from "../src/engine/service";
import { NoteSession } from "../src/note-session";
import NotePane from "../src/parts/NotePane.vue";
import { createTestPlatform } from "./helpers";

let view: VueApp | undefined;
beforeAll(() => {
  setLocale("en");
  // jsdom has neither the marks for the words which are searched, nor the sizes, nor the scrolling
  Element.prototype.scrollTo = () => undefined;
  vi.stubGlobal("CSS", {});
  vi.stubGlobal("ResizeObserver", class { observe() {} unobserve() {} disconnect() {} });
});
afterEach(() => view?.unmount());

it("shows, opens and copies the address of the note which is open now", async () => {
  const { platform } = createTestPlatform();
  const used: string[] = [];
  Object.assign(platform, { openUrl: async (url: string) => void used.push(url), writeClipboard: async (url: string) => void used.push(url) });
  const service = await Service.start(platform, { onState: () => undefined });
  const app: App = { platform, notes: service, engine: service, state: reactive(await service.getState()) as SharedState };
  const open = async (url: string) => {
    const { id } = await service.createNote(url, "page", { title: url });
    return (await NoteSession.open(service, { url, id }))!;
  };
  const session = shallowRef(await open("https://a.example/one"));
  const pane = shallowRef<InstanceType<typeof NotePane>>();
  const host = document.body.appendChild(document.createElement("div"));
  view = createApp({ render: () => h(NotePane, { ref: pane, session: session.value }) });
  view.provide(appKey, app);
  view.mount(host);
  const address = () => host.querySelector(".app-where__link")?.textContent?.trim();
  expect(address()).toBe("a.example/one");

  session.value = await open("https://b.example/two");
  await nextTick();
  expect(address()).toBe("b.example/two");
  pane.value!.run("open-page");
  pane.value!.run("copy-link");
  await vi.waitFor(() => expect(used).toEqual(["https://b.example/two", "https://b.example/two"]));

  session.value = NoteSession.draft(service);
  await nextTick();
  expect(address()).toBeUndefined();
});
