import { describe, expect, it } from "vitest";
import { ensureNoteIds, getDeletedNoteKey, mergeSnapshots, type Note, type Snapshot } from "../src";

const URL = "https://example.com/";
const note = (id: string, text: string, date: string, more: Partial<Note> = {}): Note => ({ "note-id": id, notes: text, "last-update": date, ...more });
const snapshot = (date: string, notes: Note[], more: Partial<Snapshot> = {}): Snapshot => ({
  notefox: {}, settings: {}, "last-update": date, "sticky-notes": {},
  websites: notes.length ? { [URL]: { type: 1, domain: URL, "all-notes": notes } } : {}, ...more,
});
const texts = (s: Snapshot | null | undefined, section = "websites") => (s?.[section]?.[URL]?.["all-notes"] ?? []).map((n: Note) => n.notes);

describe("mergeSnapshots", () => {
  it("keeps the sites that exist on one side only", () => {
    const local = snapshot("2026-12-31 10:00:00", []);
    local.websites = { "https://a.com/": { "all-notes": [note("1", "a", "2026-12-31 10:00:00")] } };
    const server = snapshot("2026-12-31 09:00:00", [note("2", "b", "2026-12-31 09:00:00")]);
    expect(Object.keys(mergeSnapshots(local, server)!.websites!).sort()).toEqual(["https://a.com/", URL]);
  });

  it("takes the newest version of a site", () => {
    const older = snapshot("2026-12-30 10:00:00", [note("1", "old", "2026-12-30 10:00:00")]);
    const newer = snapshot("2026-12-31 10:00:00", [note("1", "new", "2026-12-31 10:00:00")]);
    expect(texts(mergeSnapshots(older, newer))).toEqual(["new"]);
    expect(texts(mergeSnapshots(newer, older))).toEqual(["new"]);
  });

  it("removes a deleted note, but not a version newer than the deletion", () => {
    const deleted = { [getDeletedNoteKey(URL, "1")]: { version: "2026-12-30 10:00:00", moves: 0, at: new Date().toISOString() } };
    const local = snapshot("2026-12-31 10:00:00", [], { "deleted-notes": deleted });
    expect(texts(mergeSnapshots(local, snapshot("2026-12-30 10:00:00", [note("1", "a", "2026-12-30 10:00:00")])))).toEqual([]);
    expect(texts(mergeSnapshots(local, snapshot("2026-12-31 09:00:00", [note("1", "b", "2026-12-31 09:00:00")])))).toEqual(["b"]);
  });

  it("an empty device never deletes the notes of the others", () => {
    const server = snapshot("2026-12-30 10:00:00", [note("1", "a", "2026-12-30 10:00:00")]);
    expect(texts(mergeSnapshots(snapshot("2026-12-31 10:00:00", []), server))).toEqual(["a"]);
  });

  it("an archived note stays in the archive only", () => {
    const server = snapshot("2026-12-30 10:00:00", [note("1", "a", "2026-12-30 10:00:00")]);
    const local = snapshot("2026-12-31 10:00:00", [], {
      "websites-archive": { [URL]: { "all-notes": [note("1", "a", "2026-12-30 10:00:00", { "move-count": 1 })] } },
    });
    const merged = mergeSnapshots(local, server);
    expect(texts(merged)).toEqual([]);
    expect(texts(merged, "websites-archive")).toEqual(["a"]);
  });

  it("keeps the fields it does not know", () => {
    const server = snapshot("2026-12-30 10:00:00", [note("1", "a", "2026-12-30 10:00:00", { future: { a: 1 } })]);
    expect(mergeSnapshots(snapshot("2026-12-29 10:00:00", []), server)!.websites![URL]["all-notes"]![0].future).toEqual({ a: 1 });
  });
});

it("gives the same id to the same note on every device", () => {
  const make = () => ({ [URL]: { "all-notes": [{ notes: "a", "last-update": "2026-12-30 10:00:00" }] } });
  const [a, b]: any[] = [make(), make()];
  ensureNoteIds(a);
  ensureNoteIds(b);
  expect(a[URL]["all-notes"][0]["note-id"]).toBe(b[URL]["all-notes"][0]["note-id"]);
});
