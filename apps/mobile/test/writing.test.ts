import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { NoteEditor } from "../../../packages/ui/src/editor/NoteEditor";
import { SyncEngine, type NoteItem, type NoteStore } from "@notefox/core";
import { SESSION, createClock, createFakeServer, createStore, textsOf } from "../../../packages/core/test/helpers";

const PAGE = "https://example.com/a";

beforeEach(() => void vi.useFakeTimers());
afterEach(() => void vi.useRealTimers());

function type(root: HTMLElement, text: string) {
  const node = root.firstChild as Text;
  node.insertData(node.length, text);
  root.dispatchEvent(new InputEvent("input", { inputType: "insertText", bubbles: true }));
}
const change = (store: NoteStore, notes: string) => store.update(store.list()[0]!, { notes });

/** The same note on this phone, open as in NoteScreen.vue, and on another device */
async function openNote() {
  const server = createFakeServer();
  const clock = createClock();
  const { store: other } = await createStore(clock);
  const { store } = await createStore(clock);
  const otherEngine = new SyncEngine(server.api, { session: SESSION }, other, { now: clock.now });
  other.create(PAGE, "page", { notes: "shopping" });
  await otherEngine.sync();

  const root = document.createElement("div");
  root.contentEditable = "true";
  document.body.append(root);
  const ref = { url: PAGE, id: other.list()[0]!.id };
  const editor = new NoteEditor(root, { onChange: (html) => void store.update(ref, { notes: html }) });
  const engine = new SyncEngine(server.api, { session: SESSION }, store, { now: clock.now, beforeMerge: () => editor.flush() });
  await engine.sync();
  editor.setHtml(store.get(ref)!.note.notes!);
  store.subscribe(() => {
    const item = store.get(ref);
    if (item) editor.updateHtml(item.note.notes!);
  });
  return { clock, other, otherEngine, store, engine, root, editor };
}

it("does not lose the words written without a pause while the note arrives changed from another device", async () => {
  const { clock, other, otherEngine, store, engine, root, editor } = await openNote();
  clock.advance(60);
  change(other, "shopping on saturday");
  await otherEngine.sync();
  clock.advance(1);
  for (const word of [" eggs", " milk"]) {
    type(root, word);
    vi.advanceTimersByTime(100);
  }
  await engine.sync();
  type(root, " bread");
  vi.advanceTimersByTime(1000);
  await engine.sync();

  expect(root.textContent).toBe("shopping eggs milk bread");
  expect(textsOf(store)).toEqual(["shopping eggs milk bread"]);
  expect(store.versions().map((version) => version.note.notes)).toContain("shopping on saturday");
  editor.destroy();
});

it.each([["without a pause", 100], ["and already saved", 1000]])("keeps a note deleted on another device while it is being written here, %s", async (_, pause) => {
  const { clock, other, otherEngine, store, engine, root, editor } = await openNote();
  clock.advance(60);
  other.remove(other.list());
  await otherEngine.sync();
  clock.advance(1);
  type(root, " eggs milk");
  vi.advanceTimersByTime(pause);
  await engine.sync();
  expect(textsOf(store)).toEqual(["shopping eggs milk"]);
  // It comes back on the other device too
  await otherEngine.sync();
  expect(textsOf(other)).toEqual(["shopping eggs milk"]);
  editor.destroy();
});

it("does not lose a letter whose accent is still to be chosen", async () => {
  const { clock, other, otherEngine, store, engine, root, editor } = await openNote();
  clock.advance(60);
  change(other, "shopping on saturday");
  await otherEngine.sync();
  clock.advance(1);
  root.dispatchEvent(new CompositionEvent("compositionstart", { bubbles: true }));
  (root.firstChild as Text).appendData(" caffè");
  root.dispatchEvent(new InputEvent("input", { inputType: "insertCompositionText", bubbles: true, isComposing: true }));
  await engine.sync();
  expect(textsOf(store)).toEqual(["shopping caffè"]);
  expect(root.textContent).toBe("shopping caffè");
  editor.destroy();
});
