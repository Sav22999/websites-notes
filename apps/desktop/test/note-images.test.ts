/** Pictures in the text: chosen from the menu, and how many of them an account can take */
import { API_MAX_DATA_SIZE } from "@notefox/core";
import { setLocale } from "@notefox/ui";
import { afterEach, beforeAll, beforeEach, expect, it, vi } from "vitest";
import { createApp, h, nextTick, reactive, shallowRef, type App as VueApp } from "vue";
import { appKey, type App } from "../src/app";
import { Service, type SharedState } from "../src/engine/service";
import { NoteSession } from "../src/note-session";
import { messages } from "../src/notify";
import NotePane from "../src/parts/NotePane.vue";
import { createTestPlatform } from "./helpers";

let view: VueApp;
let host: HTMLElement;
let service: Service;
const session = shallowRef<NoteSession>(null!);
const image = new Blob([new Uint8Array(30)], { type: "image/png" });
let chosen: Promise<Blob | null>;

beforeAll(() => {
  setLocale("en");
  Element.prototype.scrollTo = () => undefined;
  // Room for all the buttons of the bar
  Object.defineProperty(HTMLElement.prototype, "clientWidth", { value: 900, configurable: true });
  vi.stubGlobal("CSS", {});
  vi.stubGlobal("ResizeObserver", class { observe() {} unobserve() {} disconnect() {} });
  vi.stubGlobal("createImageBitmap", async () => ({ width: 100, height: 50 }));
});
beforeEach(async () => {
  messages.splice(0);
  chosen = Promise.resolve(image);
  const { platform } = createTestPlatform();
  Object.assign(platform, { pickImage: () => chosen });
  service = await Service.start(platform, { onState: () => undefined });
  const app: App = { platform, notes: service, engine: service, state: reactive(await service.getState()) as SharedState };
  session.value = NoteSession.draft(service);
  host = document.body.appendChild(document.createElement("div"));
  view = createApp({ render: () => h(NotePane, { session: session.value }) });
  view.provide(appKey, app);
  view.mount(host);
  await nextTick();
});
afterEach(() => { view.unmount(); host.remove(); });

const text = () => host.querySelector(".nf-note__text")!;
const choose = () => host.querySelector<HTMLElement>("[aria-label='Insert an image in the text']")!.click();

it("puts the chosen picture in the text and not among the attachments, also in a new note", async () => {
  choose();
  await vi.waitFor(() => expect(text().innerHTML).toMatch(/<img src="data:image\/png;base64,/));
  await vi.waitFor(() => expect(service.store.list()).toHaveLength(1));
  const [{ note }] = service.store.list();
  expect(note.notes).toMatch(/^<img src="data:image\/png;base64,[^"]+">$/);
  expect(note.attachments).toBeUndefined();
});

it("does not put the picture in another note, and says it", async () => {
  let give = (_: Blob) => {};
  chosen = new Promise((resolve) => { give = resolve; });
  choose();
  session.value = NoteSession.draft(service);
  await nextTick();
  give(image);
  await vi.waitFor(() => expect(messages.map(({ title }) => title)).toEqual(["Image not inserted"]));
  expect(text().innerHTML).toBe("");
});

it("has a limit only with an account, where the words keep some room", async () => {
  expect(await service.getFreeSpace()).toBeNull();
  vi.spyOn(service.account, "session", "get").mockReturnValue({ email: "a@example.com", token: "x" } as never);
  const free = (await service.getFreeSpace())!;
  expect(free).toBeGreaterThan(API_MAX_DATA_SIZE * 0.9);
  expect(free).toBeLessThan(API_MAX_DATA_SIZE);
  await service.createNote("https://a.example/", "page", { notes: "a".repeat(1_560_000) });
  expect(await service.getFreeSpace()).toBe(0);
  choose();
  await vi.waitFor(() => expect(messages.map(({ title }) => title)).toEqual(["There is no room for the image"]));
  expect(text().innerHTML).toBe("");
});
