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

it("does not lose the words written without a pause while the note arrives changed from another device", async () => {
  const server = createFakeServer();
  const clock = createClock();
  const { store: other } = await createStore(clock);
  const { store } = await createStore(clock);
  const otherEngine = new SyncEngine(server.api, { session: SESSION }, other, { now: clock.now });
  other.create(PAGE, "page", { notes: "shopping" });
  await otherEngine.sync();

  // As in NoteScreen.vue
  const root = document.createElement("div");
  root.contentEditable = "true";
  document.body.append(root);
  const editor = new NoteEditor(root, { onChange: (html) => void change(store, html) });
  const engine = new SyncEngine(server.api, { session: SESSION }, store, { now: clock.now, beforeMerge: () => editor.flush() });
  await engine.sync();
  editor.setHtml((store.list()[0] as NoteItem).note.notes!);
  store.subscribe(() => editor.updateHtml(store.list()[0]!.note.notes!));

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
