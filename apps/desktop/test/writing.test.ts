/** What is being written while the same note changes on another device: nothing of the two may be lost */
import { NfNoteText, setLocale, type NoteEditor } from "@notefox/ui";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { createApp, h, type App } from "vue";
// @ts-expect-error plain JavaScript, also run by hand
import { CODE, createTestServer } from "../scripts/test-server.mjs";
import { Service } from "../src/engine/service";
import { NoteSession, type SessionNotes } from "../src/note-session";
import { createTestPlatform } from "./helpers";

const PAGE = "https://www.example.com/a";
const pause = (time: number) => new Promise((resolve) => setTimeout(resolve, time));
const textsOf = (service: Service) => service.store.list().map(({ note }) => note.notes);
const versionsOf = (service: Service) => service.store.versions().map(({ note, reason, origin }) => [note.notes, reason, origin]);
let views: App[] = [];

beforeAll(() => setLocale("en"));
afterEach(() => {
  views.forEach((view) => view.unmount());
  views = [];
});

async function createDevice(server: ReturnType<typeof createTestServer>) {
  const { platform } = createTestPlatform();
  platform.transport = async ({ url, body }) => {
    const [code, data = null] = server.answer(url.replace(/^.*\/api\/v2\/|\/$/g, ""), JSON.parse(String(body ?? "{}")));
    return { status: code < 300 ? 200 : code, text: JSON.stringify({ code, data }) };
  };
  let changed = () => {};
  const service = await Service.start(platform, { onState: ({ revision }) => { if (revision) changed(); } });
  return { service, onChange: (handler: () => void) => { changed = handler; } };
}

/** Two computers with the same note, open on the first one as in a pane of the app */
async function open(isOtherWindow: boolean) {
  const server = createTestServer();
  server.state.otp = false;
  const here = await createDevice(server);
  const there = await createDevice(server);
  there.service.store.create(PAGE, "page", { title: "List", notes: "shopping" });
  for (const { service } of [there, here]) {
    await service.signIn(server.user.email, server.user.password);
    await vi.waitFor(() => expect(textsOf(service)).toEqual(["shopping"]));
    await service.syncNow();
  }

  // The other windows reach the engine through messages: later, and with copies of the data
  const copy = (value: unknown) => (value === undefined ? undefined : JSON.parse(JSON.stringify(value)));
  const remote = new Proxy(here.service, {
    get: (service, method) => async (...args: unknown[]) => {
      await pause(3);
      const answer = copy(await (service[method as keyof Service] as (...args: unknown[]) => unknown).apply(service, copy(args)));
      await pause(3);
      return answer;
    },
  });
  const notes: SessionNotes = isOtherWindow ? remote : here.service;
  const session = (await NoteSession.open(notes, here.service.store.list()[0]))!;
  here.onChange(() => void session.reload());

  const root = document.createElement("div");
  document.body.append(root);
  let editor!: NoteEditor;
  const view = createApp({
    render: () => h(NfNoteText, {
      noteId: session.id, title: session.note.value.title, html: session.note.value.notes ?? "",
      onReady: (ready: NoteEditor) => { editor = ready; }, "onUpdate:html": (html: string) => session.type({ notes: html }),
    }),
  });
  view.mount(root);
  views.push(view);
  session.flushEditor = () => editor.flush();

  const text = root.querySelector<HTMLElement>(".nf-note__text")!;
  const type = (words: string) => {
    const walker = document.createTreeWalker(text, NodeFilter.SHOW_TEXT);
    let node = walker.nextNode() as Text;
    while (walker.nextNode()) node = walker.currentNode as Text;
    node.insertData(node.length, words);
    text.dispatchEvent(new InputEvent("input", { inputType: "insertText", bubbles: true }));
  };
  return { server, here: here.service, there: there.service, session, text, type };
}

describe.each([["the main window", false], ["another window", true]])("writing in %s", (_name, isOtherWindow) => {
  it("keeps the words written without a pause, and the text of the other device among the versions", async () => {
    const { here, there, text, type } = await open(isOtherWindow);
    there.store.update(there.store.list()[0], { notes: "shopping on saturday" });
    await there.syncNow();
    let synced: Promise<void> | null = null;
    for (const [index, word] of [" eggs", " milk", " bread", " salt", " tea"].entries()) {
      type(word);
      await pause(60);
      if (index === 1) synced = here.syncNow();
    }
    await synced;
    await pause(700);
    expect(text.textContent).toBe("shopping eggs milk bread salt tea");
    expect(textsOf(here)).toEqual(["shopping eggs milk bread salt tea"]);
    expect(versionsOf(here)).toEqual([["shopping on saturday", "conflict", "other-device"]]);
    expect(here.state.conflicts).toBe(1);
    await here.syncNow();
    await there.syncNow();
    expect(textsOf(there)).toEqual(["shopping eggs milk bread salt tea"]);
  });

  it("does the same when the words are waiting to be saved", async () => {
    const { here, there, text, type } = await open(isOtherWindow);
    there.store.update(there.store.list()[0], { title: "Saturday", notes: "shopping on saturday" });
    await there.syncNow();
    type(" eggs");
    await pause(260);
    await here.syncNow();
    await pause(700);
    expect(text.textContent).toBe("shopping eggs");
    // Only the text was being written: the title comes from the other device
    expect(here.store.list()[0].note).toMatchObject({ title: "Saturday", notes: "shopping eggs" });
    expect(versionsOf(here)).toEqual([["shopping on saturday", "conflict", "other-device"]]);
  });

  it("keeps the words in a new note when the other device deletes the note", async () => {
    const { here, there, session, text, type } = await open(isOtherWindow);
    there.store.remove(there.store.list());
    await there.syncNow();
    type(" eggs");
    await pause(60);
    await here.syncNow();
    // On a slow computer the save arrives later: the words have to come back, not within a given time
    await vi.waitFor(() => expect(textsOf(here)).toEqual(["shopping eggs"]), 10_000);
    expect(session.missing.value).toBe(false);
    expect(text.textContent).toBe("shopping eggs");
    type(" milk");
    await vi.waitFor(() => expect(textsOf(here)).toEqual(["shopping eggs milk"]), 10_000);
  });

  it("does not bring back a note deleted here", async () => {
    const { here, session, type } = await open(isOtherWindow);
    type(" eggs");
    await session.save();
    expect(textsOf(here)).toEqual(["shopping eggs"]);
    await here.removeNotes([session.ref.value!]);
    await pause(700);
    expect(textsOf(here)).toEqual([]);
    expect(session.missing.value).toBe(true);
  });

  it("puts nothing aside when nobody else writes", async () => {
    const { here, text, type } = await open(isOtherWindow);
    for (const word of [" <eggs>", " &", "  milk", "\u00a0", " bread "]) {
      type(word);
      await pause(word === " &" ? 620 : 210);
      if (word === "  milk") await here.syncNow();
    }
    await pause(700);
    await here.syncNow();
    expect(text.textContent).toBe("shopping <eggs> &  milk\u00a0 bread ");
    expect(versionsOf(here)).toEqual([]);
  });
});

it("puts aside as replaced, not as a conflict, the text of another window of this computer", async () => {
  const { service } = await createDevice(createTestServer());
  const item = service.store.create(PAGE, "page", { notes: "shopping" });
  const [one, two] = (await Promise.all([NoteSession.open(service, item), NoteSession.open(service, item)])) as NoteSession[];
  one.type({ notes: "shopping eggs" });
  two.type({ notes: "shopping milk" });
  await one.save();
  await two.save();
  expect(textsOf(service)).toEqual(["shopping milk"]);
  expect(versionsOf(service)).toEqual([["shopping eggs", "replaced", undefined]]);
  expect(service.state.conflicts).toBe(0);
});
