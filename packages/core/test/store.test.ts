import { describe, expect, it } from "vitest";
import { NoteStore, createMemoryStore, formatSnapshotDate, parseSnapshotDate } from "../src";
import { createClock, createStore, textsOf } from "./helpers";

const PAGE = "https://example.com/a";

describe("dates", () => {
  it("reads the dates of the snapshot as local time", () => {
    const date = new Date(2026, 11, 31, 9, 5, 7);
    expect(formatSnapshotDate(date)).toBe("2026-12-31 09:05:07");
    expect(parseSnapshotDate("2026-12-31 09:05:07")).toBe(date.getTime());
    expect([parseSnapshotDate(undefined), parseSnapshotDate(""), parseSnapshotDate("never")]).toEqual([0, 0, 0]);
  });
});

describe("NoteStore", () => {
  it("finds the notes again after a restart", async () => {
    const { store, kv, clock } = await createStore();
    const item = store.create(PAGE, "page", { title: "A", notes: "<b>text</b>", "tags-text": ["Work "], "tag-folder": "Home" });
    await store.flush();
    const again = await NoteStore.open(kv, { now: clock.now });
    expect(again.get(item)?.note).toEqual(item.note);
    expect(again.get(item)?.entry).toMatchObject({ type: 2, domain: "https://example.com" });
    expect(again.labels("tag")).toEqual([{ name: "work", count: 1 }]);
    expect(again.labels("folder")).toEqual([{ name: "Home", count: 1 }]);
    expect(again.countPending()).toBe(1);
  });

  it("cleans the text before saving it and does not touch an equal note", async () => {
    const { store, clock } = await createStore();
    const item = store.create("**global", "global", { notes: '<p style="color:red" onclick="x()">a</p><script>b</script>' });
    expect(item.note.notes).toBe("<p>a</p>");
    const date = item.note["last-update"];
    clock.advance(60);
    expect(store.update(item, { notes: "<p>a</p>" })!.note["last-update"]).toBe(date);
    expect(store.update(item, { notes: "<p>b</p>" })!.note["last-update"]).not.toBe(date);
  });

  it("records a deletion, and an undone deletion wins over it", async () => {
    const { store } = await createStore();
    const item = store.create(PAGE, "page", { notes: "a" });
    const removed = store.remove([item]);
    expect(store.list()).toEqual([]);
    const record = store.buildSnapshot()["deleted-notes"]![item.key];
    expect(record).toMatchObject({ version: item.note["last-update"], moves: 0 });
    store.undoRemove(removed);
    expect(store.get(item)?.note["move-count"]).toBe(1);
    expect(store.buildSnapshot()["deleted-notes"]).toBeUndefined();
  });

  it("archives and restores counting the moves", async () => {
    const { store } = await createStore();
    const a = store.create(PAGE, "page", { notes: "a" });
    store.create(PAGE, "page", { notes: "b" });
    store.setArchived([a], true);
    expect([textsOf(store), textsOf(store, true)]).toEqual([["b"], ["a"]]);
    store.setArchived([a], false);
    expect(textsOf(store)).toEqual(["a", "b"]);
    expect(store.get(a)!.note["move-count"]).toBe(2);
    expect(store.buildSnapshot()["websites-archive"]).toBeUndefined();
  });

  it("moves a note to another address, as a deletion from the first one", async () => {
    const { store } = await createStore();
    const item = store.create(PAGE, "page", { notes: "a" });
    const moved = store.changeAddress(item, "**global", "global")!;
    expect(moved).toMatchObject({ kind: "global", site: "", id: item.id });
    expect(store.get(item)).toBeUndefined();
    expect(Object.keys(store.buildSnapshot()["deleted-notes"]!)).toEqual([item.key]);
  });

  it("renames and removes the labels without deleting the notes", async () => {
    const { store } = await createStore();
    const item = store.create(PAGE, "page", { notes: "a", "tags-text": ["one", "two"], "tag-folder": "Old" });
    store.changeLabel("tag", "one", "Two");
    store.changeLabel("folder", "Old", "New");
    expect(store.get(item)!.note).toMatchObject({ "tags-text": ["two"], "tag-folder": "New" });
    store.changeLabel("folder", "New", null);
    expect(store.get(item)!.note["tag-folder"]).toBe("");
    expect(store.labels("folder")).toEqual([]);
    expect(store.buildSnapshot()["labels-registry"].changes.folders.New.deleted).toBe(true);
  });

  it("keeps the fields it does not know", async () => {
    const kv = createMemoryStore({ "notes:websites": JSON.stringify({ [PAGE]: { type: 2, domain: "https://example.com", x: 1, "all-notes": [{ "note-id": "1", notes: "a", future: [1] }] } }) });
    const { store } = await createStore(createClock(), kv);
    store.update({ url: PAGE, id: "1" }, { title: "T" });
    expect(store.buildSnapshot().websites![PAGE]).toMatchObject({ x: 1, "all-notes": [{ future: [1], title: "T", notes: "a" }] });
  });

  it("writes again after a failed write, without losing anything", async () => {
    const kv = createMemoryStore();
    const write = kv.write;
    let failures = 1;
    kv.write = async (changes) => {
      if (failures-- > 0) throw new Error("disk full");
      return write(changes);
    };
    const errors: unknown[] = [];
    const store = await NoteStore.open(kv, { onSaveError: (error) => errors.push(error) });
    store.create(PAGE, "page", { notes: "a" });
    await new Promise((resolve) => setTimeout(resolve));
    expect(errors).toHaveLength(1);
    store.create(PAGE, "page", { notes: "b" });
    await store.flush();
    expect(textsOf(await NoteStore.open(kv))).toEqual(["a", "b"]);
  });
});
