/**
 * The same random histories with two versions of the add-on: a new one must never lose a text which the old one kept.
 * The clocks are right and nothing happens twice in the same second. It needs a copy of both versions:
 *   NOTEFOX_OLD_ADDON_DIR=<5.1> NOTEFOX_ADDON_DIR=<6.0> npx vitest run packages/core/test/addon-comparison.test.ts
 * NOTEFOX_RANDOM_RUNS for more histories, NOTEFOX_RANDOM_START for other ones.
 */
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { Script, createContext, runInContext } from "node:vm";
import { describe, expect, it } from "vitest";
import { formatSnapshotDate } from "../src";

const [OLD, NEW] = [process.env.NOTEFOX_OLD_ADDON_DIR ?? "", process.env.NOTEFOX_ADDON_DIR ?? ""];
const isAvailable = [OLD, NEW].every((dir) => dir !== "" && existsSync(join(dir, "js/sync-service.js")));
const RUNS = Number(process.env.NOTEFOX_RANDOM_RUNS ?? 1000);
const FIRST = Number(process.env.NOTEFOX_RANDOM_START ?? 0);
const PAGES = ["https://example.com/a", "https://example.com/b"];
const STORES = ["websites", "websites-archive"] as const;
const START = Date.UTC(2026, 11, 31, 8);

type Action = ["sync"] | ["new", text: string, url: string] | ["edit" | "colour", text: string, value: string] | ["archive" | "delete", text: string];
interface Step { wait: number; device: number; action: Action }
interface Clock { time: number }

const copy = (value: any) => (value === undefined ? undefined : JSON.parse(JSON.stringify(value)));
const isFilled = (value: unknown) => value !== undefined;

function createServer() {
  const server = {
    revision: 0,
    data: null as string | null,
    get: () => (server.revision === 0 ? { code: 201, data: null } : { code: 200, data: { revision: server.revision, data: server.data } }),
    insert: (_id: string, _token: string, _date: string, data: string, base: number) => {
      if (base !== server.revision) return { code: 409, data: { revision: server.revision, data: server.data } };
      server.data = data;
      return { code: 200, data: { revision: ++server.revision } };
    },
  };
  return server;
}

function createStorage(values: Record<string, any>) {
  const toKeys = (keys: any) => (keys == null ? Object.keys(values) : [keys].flat());
  return {
    get: async (keys: any) => Object.fromEntries(toKeys(keys).filter((key: string) => isFilled(values[key])).map((key: string) => [key, copy(values[key])])),
    set: async (changes: any) => Object.keys(changes).filter((key) => isFilled(changes[key])).forEach((key) => (values[key] = copy(changes[key]))),
    remove: async (keys: any) => toKeys(keys).forEach((key: string) => delete values[key]),
  };
}

/** The scripts of an add-on are read and compiled only once */
const scripts = new Map<string, Script[]>();
function getScripts(dir: string): Script[] {
  if (!scripts.has(dir)) {
    const read = (file: string) => readFileSync(join(dir, "js", file), "utf8");
    const background = read("background.js");
    const pick = (name: string) => new RegExp(`^function ${name}\\([\\s\\S]*?^}`, "m").exec(background)![0];
    const fields = /NOTE_FIELDS = (\[[\s\S]*?\]);/.exec(background)![1];
    const sources = [read("note-identity.js"), read("sync-service.js"), `var NOTE_FIELDS = ${fields};`, ...["migrateEntryToAllNotes", "migrateWebsites", "getEntryLastUpdate"].map(pick)];
    scripts.set(dir, sources.map((source) => new Script(source)));
  }
  return scripts.get(dir)!;
}

/** The synchronisation of the add-on, with what a person does in it */
function createDevice(dir: string, server: ReturnType<typeof createServer>, clock: Clock) {
  const local: Record<string, any> = {};
  const now = () => formatSnapshotDate(new Date(clock.time));
  const browser = { storage: { local: createStorage(local), sync: createStorage({ "notefox-account": { "login-id": "id", token: "token" } }) } };
  const context: any = createContext({
    browser, sync_local: browser.storage.local, console: { log() {}, warn() {}, error() {} }, URL, crypto, setTimeout, getDate: now, onError() {}, syncUpdateFromServer() {},
    settings_json: {}, notefox_json: { version: "test" }, correctDatetime: (date: string) => date || now(),
    API_CODE_CONFLICT: 409, isConflict: (code: number) => code === 409, isNetworkFailure: () => false, needsKey: () => false, isRateLimited: () => false,
    apiDataGet: async () => copy(server.get()), apiDataInsert: async (...values: Parameters<typeof server.insert>) => copy(server.insert(...values)),
  });
  getScripts(dir).forEach((script) => script.runInContext(context));
  // From 6.0 the date of a change is never before the ones of its page
  const getChangeDate = runInContext('typeof getChangeDate === "function" ? getChangeDate : getDate', context);

  const list = () => STORES.flatMap((store) => Object.keys(local[store] ?? {}).flatMap((url) => local[store][url]["all-notes"].map((note: any) => ({ store, url, note }))));
  const put = (store: string, url: string, note: any) => {
    local[store] ??= {};
    local[store][url] ??= { type: 2, domain: "https://example.com", "all-notes": [] };
    local[store][url]["all-notes"].push(note);
  };
  const takeAway = ({ store, url, note }: ReturnType<typeof list>[number]) => {
    const notes = local[store][url]["all-notes"];
    notes.splice(notes.indexOf(note), 1);
    if (notes.length === 0) delete local[store][url];
  };
  const sync = async () => {
    clock.time += 1000;
    await context.syncPull();
  };

  return {
    sync,
    texts: () => list().map(({ note }) => note.notes as string),
    /** @returns false when the note is not here (in the other version it was) */
    async act(action: Action): Promise<boolean> {
      const [kind, text, value] = action;
      if (kind === "sync") await sync();
      else if (kind === "new") put("websites", value!, { title: "P", notes: text, content: "", "tag-colour": "none", "last-update": getChangeDate(local.websites?.[value!]) });
      else {
        const item = list().find(({ note }) => note.notes === text);
        if (!item) return false;
        const { store, url, note } = item;
        const entry = local[store][url];
        if (kind === "edit" || kind === "colour") Object.assign(note, { [kind === "edit" ? "notes" : "tag-colour"]: value, "last-update": getChangeDate(entry) });
        if (kind === "delete") await context.recordDeletedNotes([{ url, notes: entry["all-notes"], indexes: [entry["all-notes"].indexOf(note)] }]);
        if (kind === "delete" || kind === "archive") takeAway(item);
        if (kind === "archive") put(store === "websites" ? "websites-archive" : "websites", url, Object.assign(note, { "moved-at": now(), "move-count": (Number(note["move-count"]) || 0) + 1 }));
      }
      if (kind !== "sync") {
        local["last-update"] = now();
        STORES.forEach((store) => local[store] && context.ensureNoteIds(local[store]));
      }
      return true;
    },
  };
}

/** Do some steps, then synchronise until everything is still. The steps are chosen while they are done, or they are the given ones */
async function play(dir: string, deviceCount: number, next: (devices: ReturnType<typeof createDevice>[], index: number) => Step | undefined) {
  const clock: Clock = { time: START };
  const server = createServer();
  const devices = Array.from({ length: deviceCount }, () => createDevice(dir, server, clock));
  const steps: Step[] = [];
  const written: string[] = [];
  /** Replaced or deleted by somebody who was reading them */
  const known = new Set<string>();
  for (let step = next(devices, 0); step; step = next(devices, steps.length)) {
    steps.push(step);
    clock.time += step.wait;
    if (!(await devices[step.device]!.act(step.action))) continue;
    const [kind, text, value] = step.action;
    if (kind === "new") written.push(text);
    if (kind === "edit") written.push(value);
    if (kind === "edit" || kind === "delete") known.add(text);
  }
  for (let i = 0; i < 4; i++) for (const device of devices) await device.sync();
  const kept = new Set([...known, ...devices.flatMap((device) => device.texts())]);
  return { steps, kept, lost: written.filter((text) => !kept.has(text)) };
}

function createRandom(run: number) {
  let seed = run * 7919 + 13;
  const random = (max: number) => Math.floor((seed = (seed * 48271) % 2147483647) / 2147483647 * max);
  for (let i = 0; i < 5; i++) random(2);
  return random;
}

function chooseStep(random: ReturnType<typeof createRandom>, devices: ReturnType<typeof createDevice>[], index: number): Step {
  const wait = [2, 6, 120][random(3)]! * 1000;
  const device = random(devices.length);
  const texts = devices[device]!.texts();
  const choice = random(11);
  const text = texts[random(texts.length || 1)];
  const step = (action: Action): Step => ({ wait, device, action });
  if (choice < 4) return step(["sync"]);
  if (choice < 5 || text === undefined) return step(["new", `text ${index}`, PAGES[random(2)]!]);
  if (choice < 8) return step(["edit", text, `text ${index}`]);
  if (choice < 9) return step(["delete", text]);
  return step(choice < 10 ? ["archive", text] : ["colour", text, `colour ${index}`]);
}

/** Somebody else has rewritten or deleted the same note without knowing this text: one of the two has to give way */
function hasRivals(steps: Step[], text: string): boolean {
  const previous = new Map(steps.flatMap(({ action }) => (action[0] === "edit" ? [[action[2], action[1]] as const] : [])));
  const getHistory = (item: string): string[] => [item, ...(previous.has(item) ? getHistory(previous.get(item)!) : [])];
  const mine = getHistory(text);
  const isSameNote = (item: string) => getHistory(item).at(-1) === mine.at(-1);
  return steps.some(({ action }) => (action[0] === "edit" && isSameNote(action[2]) && !mine.includes(action[2])) || (action[0] === "delete" && isSameNote(action[1])));
}

describe.skipIf(!isAvailable)("two versions of the add-on", { timeout: 600_000 }, () => {
  it("the new one never loses a text which nobody else has touched", async () => {
    const problems = [];
    let lostByOld = 0;
    for (let run = FIRST; run < FIRST + RUNS; run++) {
      const random = createRandom(run);
      const count = 2 + random(2);
      const length = 6 + random(14);
      const recent = await play(NEW, count, (devices, index) => (index < length ? chooseStep(random, devices, index) : undefined));
      const old = await play(OLD, count, (_, index) => recent.steps[index]);
      lostByOld += old.lost.filter((text) => !hasRivals(recent.steps, text)).length;
      const lost = recent.lost.filter((text) => !hasRivals(recent.steps, text));
      const history = recent.steps.map(({ device, action }) => `${"ABC"[device]}: ${action.join(", ")}`).join(" | ");
      if (lost.length > 0) problems.push({ run, lost, keptByOld: lost.filter((text) => old.kept.has(text)), history });
    }
    console.info(`${RUNS} histories: the old version loses ${lostByOld} texts, the new one ${problems.flatMap(({ lost }) => lost).length}`);
    expect(problems).toEqual([]);
  });
});
