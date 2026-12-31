/**
 * Two or three devices which write, delete, archive and synchronise in a random order, also with their clocks behind or ahead:
 * they end with the same notes, no text is lost, nothing comes back when who deleted it had read it, and then they have nothing to send. The histories are always the same ones.
 * To try more of them: NOTEFOX_RANDOM_RUNS=1000 npm test
 */
import { describe, expect, it } from "vitest";
import { SyncEngine, type NoteItem, type NoteStore } from "../src";
import { SESSION, createClock, createFakeServer, createStore } from "./helpers";

const RUNS = Number(process.env.NOTEFOX_RANDOM_RUNS ?? 150);
const PAGES = ["https://example.com/a", "https://example.com/b"];

function createRandom(run: number) {
  let seed = run * 7919 + 13;
  const random = (max: number) => Math.floor(((seed = (seed * 48271) % 2147483647) / 2147483647) * max);
  for (let i = 0; i < 5; i++) random(2);
  return random;
}

async function play(run: number, offsets: number[]) {
  const random = createRandom(run);
  const server = createFakeServer();
  const start = new Date(2026, 9, 1, 12, 0, 0).getTime();
  const written: string[] = [];
  /** The note of every text, and the text it has taken the place of */
  const origins = new Map<string, { id: string; previous?: string }>();
  /** Replaced or deleted by somebody who was reading them */
  const known = new Set<string>();
  /** What every device has read, and who has deleted every note */
  const seen: Set<string>[] = [];
  const deletedBy = new Map<string, Set<number>>();
  const wronglyRestored: string[] = [];
  const devices = await Promise.all(Array.from({ length: 2 + random(2) }, async (_, device) => {
    const clock = createClock(new Date(start + offsets[random(offsets.length)]! * 1000));
    const { store } = await createStore(clock);
    const restoreVersion = store.restoreVersion.bind(store);
    seen[device] = new Set();
    // Only the synchronisation uses it here: who has deleted the note must not have known this text
    store.restoreVersion = (version) => {
      if ([...(deletedBy.get(version.id) ?? [])].every((other) => seen[other]!.has(version.note.notes))) wronglyRestored.push(version.note.notes);
      return restoreVersion(version);
    };
    return { clock, store, engine: new SyncEngine(server.api, { session: SESSION }, store, { now: clock.now }) };
  }));
  const log: string[] = [];
  const write = (device: number, store: NoteStore, item?: NoteItem) => {
    const text = `text ${written.length + 1}`;
    written.push(text);
    if (item) known.add(item.note.notes);
    if (item) store.update(item, { notes: text });
    const { id } = item ?? store.create(PAGES[random(PAGES.length)]!, "page", { notes: text });
    origins.set(text, { id, previous: item?.note.notes });
    log.push(`${device}: ${item?.note.notes ?? "new"} -> ${text}`);
  };

  for (let steps = 6 + random(14); steps > 0; steps--) {
    const seconds = [0, 1, 5, 120][random(4)]!;
    devices.forEach(({ clock }) => clock.advance(seconds));
    const index = random(devices.length);
    const { store, engine } = devices[index]!;
    const notes = store.list();
    const action = random(11);
    const item = notes[random(notes.length || 1)];
    if (action < 4) {
      await engine.sync();
      log.push(`${index}: sync`);
    } else if (action < 5 || !item) write(index, store);
    else if (action < 8) write(index, store, item);
    else if (action < 9) {
      known.add(item.note.notes);
      deletedBy.set(item.id, (deletedBy.get(item.id) ?? new Set()).add(index));
      store.remove([item]);
      log.push(`${index}: delete ${item.note.notes}`);
    } else if (action < 10) {
      store.setArchived([item], !item.archived);
      log.push(`${index}: archive or back ${item.note.notes}`);
    } else {
      store.update(item, { "tag-colour": `colour${steps}` });
      log.push(`${index}: colour of ${item.note.notes}`);
    }
    store.list().forEach(({ note }) => seen[index]!.add(note.notes));
  }

  const syncAll = async () => { for (const { engine } of devices) await engine.sync(); };
  for (let i = 0; i < 4; i++) await syncAll();
  const { revision } = server;
  for (let i = 0; i < 2; i++) await syncAll();

  const texts = devices.map(({ store }) => store.list().map(({ note, archived }) => note.notes + (archived ? " (archived)" : "")).sort().join(", "));
  const live = new Set(devices.flatMap(({ store }) => store.list().map(({ note }) => note.notes)));
  /** Nobody else has written in the note or deleted it: its text can't be only among the versions */
  const isWithoutRivals = (text: string) => {
    const { id } = origins.get(text)!;
    const before = new Set<string>();
    for (let previous: string | undefined = text; previous; previous = origins.get(previous)?.previous) before.add(previous);
    return !deletedBy.has(id) && written.every((other) => origins.get(other)!.id !== id || before.has(other));
  };
  const kept = new Set(devices.flatMap(({ store }) => [...store.list(), ...store.versions()].map(({ note }) => note.notes)));
  return {
    log,
    differences: new Set(texts).size - 1,
    lost: written.filter((text) => !known.has(text) && !kept.has(text)),
    setAside: written.filter((text) => !known.has(text) && !live.has(text) && isWithoutRivals(text)),
    wronglyRestored,
    writesAfterTheEnd: server.revision - revision,
  };
}

describe("random histories of some devices", { timeout: 300_000 }, () => {
  it.each([
    ["the same time", [0]],
    ["one second of difference", [0, 1, -1]],
    ["other time zones", [0, 60, -3600, -32400, 3600]],
  ])("with %s", async (_, offsets) => {
    const problems = [];
    for (let run = 0; run < RUNS; run++) {
      const { log, ...result } = await play(run, offsets);
      if (result.differences + result.lost.length + result.setAside.length + result.wronglyRestored.length + result.writesAfterTheEnd > 0) problems.push({ run, ...result, log: log.join(" | ") });
    }
    expect(problems).toEqual([]);
  });
});
