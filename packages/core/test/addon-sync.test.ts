/**
 * The background scripts of a real version of the add-on and an app, on the same account of a local server.
 * It needs what server.test.ts needs, and a copy of the add-on (5.1 or later):
 *   NOTEFOX_ADDON_DIR=../websites-notes NOTEFOX_TEST_API=http://127.0.0.1:8791/api/v2 NOTEFOX_TEST_OUTBOX=<folder> npm test
 */
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { createContext, runInContext } from "node:vm";
import { describe, expect, it } from "vitest";
import { Account, NoteStore, SyncEngine, createApi, createMemorySecrets, createMemoryStore, formatSnapshotDate, type Transport } from "../src";

const DIR = process.env.NOTEFOX_ADDON_DIR ?? "";
const URL = process.env.NOTEFOX_TEST_API ?? "";
const OUTBOX = process.env.NOTEFOX_TEST_OUTBOX ?? "";
const isAvailable = existsSync(join(DIR, "manifest.json")) && DIR !== "" && /^http:\/\/(127\.0\.0\.1|localhost)[:/]/.test(URL) && OUTBOX !== "";
const PASSWORD = "Fake-password-1";
const copy = <T>(value: T): T => (value === undefined ? value : JSON.parse(JSON.stringify(value)));

/** Everything the background asks to the browser which is not the storage: it is there, and it does nothing */
const nothing: any = new Proxy(function () {}, { get: (_, key) => (key === "then" ? undefined : nothing), apply: () => Promise.resolve(undefined) });

function createStorage(values: Record<string, any>) {
  return {
    values,
    get: async (keys?: string | string[] | null) => {
      const names = keys === undefined || keys === null ? Object.keys(values) : ([] as string[]).concat(keys);
      return copy(Object.fromEntries(names.filter((name) => values[name] !== undefined).map((name) => [name, values[name]])));
    },
    set: async (items: Record<string, any>) => void Object.assign(values, copy(items)),
    remove: async (keys: string | string[]) => ([] as string[]).concat(keys).forEach((key) => delete values[key]),
  };
}

function createAddOn(session: { loginId: string; token: string }, websites: any) {
  const local = createStorage({ websites, settings: { "api-endpoint": URL, "sync-automatically": false }, storage: "local", "last-update": "2026-12-20 10:00:00" });
  const sync = createStorage({ "notefox-account": { "login-id": session.loginId, token: session.token } });
  // The files of the add-on are read from its folder
  const HOME = "moz-extension://test/";
  const runtime = new Proxy({ getURL: (file: string) => HOME + file } as any, { get: (target, key) => target[key] ?? nothing });
  const fetchFile = (url: any, options?: any) => (String(url).startsWith(HOME) ? Promise.resolve(new Response(readFileSync(join(DIR, String(url).slice(HOME.length))))) : fetch(url, options));
  const browser = new Proxy({ runtime, storage: { local, sync, onChanged: nothing } }, { get: (target: any, key) => target[key] ?? nothing });
  const context = createContext({
    browser, chrome: browser, console: { ...console, log() {}, warn() {}, error() {} }, fetch: fetchFile, navigator: { userAgent: "Firefox", language: "en" }, crypto, TextEncoder, URL: globalThis.URL,
    setTimeout: () => 0, setInterval: () => 0, clearTimeout() {}, clearInterval() {},
  });
  const { background } = JSON.parse(readFileSync(join(DIR, "manifest.json"), "utf8"));
  runInContext(background.scripts.map((file: string) => readFileSync(join(DIR, file), "utf8")).join("\n;\n"), context);
  /** As its pages do: the note leaves its address, and its deletion is recorded */
  const remove = async (url: string) => {
    (context as any).removed = [{ url, notes: copy(local.values.websites[url]["all-notes"]) }];
    await runInContext("recordDeletedNotes(removed)", context);
    delete local.values.websites[url];
  };
  return { local: local.values, remove, sync: () => runInContext("syncPull()", context) as Promise<unknown>, version: JSON.parse(readFileSync(join(DIR, "manifest.json"), "utf8")).version };
}

const transport: Transport = async ({ url, method, headers, body }) => {
  const response = await fetch(url, { method, headers, body });
  return { status: response.status, text: await response.text() };
};

async function createDevice() {
  const api = createApi(transport, URL);
  const store = await NoteStore.open(createMemoryStore());
  const account = new Account(api, createMemorySecrets(), "app");
  return { store, account, engine: new SyncEngine(api, account, store) };
}

function readCode(email: string): string {
  const mails = readdirSync(OUTBOX).sort().map((file) => readFileSync(join(OUTBOX, file), "utf8")).filter((text) => text.startsWith(email + "\n"));
  return mails.at(-1)?.split("\n").slice(2).join("\n").match(/\b[2-9A-HJ-NP-Z]{6}\b/g)?.at(-1) ?? "";
}

describe.skipIf(!isAvailable)("an app and the add-on on the same account", { timeout: 120_000 }, () => {
  it("nothing is lost from the notes of the add-on, and both see the changes of the other", async () => {
    const email = `addon-${Date.now()}@example.com`;
    const signIn = async (device: Awaited<ReturnType<typeof createDevice>>) => {
      let answer = await device.account.signIn(email, PASSWORD);
      if (answer.step === "code") answer = await device.account.confirmSignIn(answer.loginId, email, PASSWORD, readCode(email));
      expect(answer.step).toBe("signed-in");
      return device.account.session!;
    };
    const app = await createDevice();
    expect(await app.account.signUp("Test", email, PASSWORD)).toMatchObject({ code: 200 });
    expect(await app.account.confirmSignUp(email, PASSWORD, readCode(email))).toMatchObject({ code: 200 });

    // Notes as they are in the add-on, also from its older versions: one note directly in the address, no ids
    const websites = {
      "https://example.com": { type: 1, domain: "", notes: "old format", title: "Old", "last-update": "2024-03-01 09:00:00", "tag-colour": "red" },
      "https://example.com/recipes": {
        type: 2, domain: "https://example.com", "all-notes": [
          { notes: "<b>eggs</b> and <mark>flour</mark>", title: "Shopping 🦊", "last-update": "2026-12-20 10:00:00", "tag-folder": "Home", "tags-text": ["food"], sticky: true, coords: { x: "10px", y: "20px" }, "field-of-the-future": 7 },
          { notes: "second note", title: "", "last-update": "2026-12-19 10:00:00", "sticky-theme": "lime" },
        ],
      },
      "**global": { type: 0, domain: "", "all-notes": [{ notes: "everywhere", title: "", "last-update": "2026-12-18 10:00:00" }] },
    };
    const addOn = createAddOn(await signIn(await createDevice()), websites);
    await addOn.sync();
    expect(addOn.local["sync-status"]).toBe("synced");

    await signIn(app);
    expect((await app.engine.sync()).status).toBe("synced");
    const texts = () => app.store.list().filter(({ archived }) => !archived).map(({ note }) => note.notes).sort();
    expect(texts()).toEqual(["<b>eggs</b> and <mark>flour</mark>", "everywhere", "old format", "second note"]);
    const shopping = app.store.list().find(({ note }) => note.title === "Shopping 🦊")!;
    expect(shopping.note).toMatchObject({ "tag-folder": "Home", "tags-text": ["food"], sticky: true, coords: { x: "10px", y: "20px" }, "field-of-the-future": 7 });

    // From the app to the add-on
    app.store.update(shopping, { notes: "<b>eggs</b>, flour and butter" });
    app.store.create("https://example.org/new", "page", { notes: "written in the app", title: "App" });
    app.store.remove([app.store.list().find(({ note }) => note.notes === "second note")!]);
    app.store.setArchived([app.store.list().find(({ note }) => note.notes === "everywhere")!], true);
    expect((await app.engine.sync()).status).toBe("synced");
    await addOn.sync();
    const inAddOn = (key: string) => Object.values<any>(addOn.local[key] ?? {}).flatMap((entry) => entry["all-notes"]);
    expect(inAddOn("websites").map((note) => note.notes).sort()).toEqual(["<b>eggs</b>, flour and butter", "old format", "written in the app"]);
    expect(inAddOn("websites-archive").map((note) => note.notes)).toEqual(["everywhere"]);
    expect(inAddOn("websites").find((note) => note.title === "Shopping 🦊")).toMatchObject({ sticky: true, coords: { x: "10px", y: "20px" }, "field-of-the-future": 7 });

    // From the add-on to the app
    const page = addOn.local.websites["https://example.com/recipes"]["all-notes"][0];
    page.notes = "from the browser";
    page["last-update"] = addOn.local["last-update"] = formatSnapshotDate(new Date(Date.now() + 1000));
    await addOn.sync();
    expect((await app.engine.sync()).status).toBe("synced");
    expect(texts()).toEqual(["from the browser", "old format", "written in the app"]);

    // A note which disappears without being recorded as deleted comes back, and the deleted ones do not
    app.store.create("https://example.com/recipes", "page", { notes: "not deleted by anybody" });
    await app.engine.sync();
    await addOn.sync();
    const entry = addOn.local.websites["https://example.com/recipes"];
    expect(entry["all-notes"].map((note: any) => note.notes).sort()).toEqual(["from the browser", "not deleted by anybody"]);
    entry["all-notes"] = entry["all-notes"].filter((note: any) => note.notes === "from the browser");
    entry["all-notes"][0].notes = "from the browser, again";
    entry["all-notes"][0]["last-update"] = addOn.local["last-update"] = formatSnapshotDate(new Date(Date.now() + 5000));
    await addOn.sync();
    await app.engine.sync();
    await addOn.sync();
    await app.engine.sync();
    const all = ["from the browser, again", "not deleted by anybody", "old format", "written in the app"];
    expect(texts()).toEqual(all);
    expect(inAddOn("websites").map((note) => note.notes).sort()).toEqual(all);

    // Nothing left to exchange: the two do not keep on sending their own version. 5.1 may write once more, with its own "notefox" section
    const expectSilence = async () => {
      await addOn.sync();
      await app.engine.sync();
      const revision = addOn.local["sync-revision"];
      for (let i = 0; i < 3; i++) {
        await addOn.sync();
        await app.engine.sync();
      }
      await addOn.sync();
      expect(addOn.local["sync-revision"]).toBe(revision);
    };
    await expectSilence();

    // The page has the date of this very second, or it is ahead: the new note is seen there at once
    for (const [text, seconds] of [["same second", 0], ["page ahead", 30]] as const) {
      entry["all-notes"] = addOn.local.websites["https://example.com/recipes"]["all-notes"];
      entry["all-notes"][0]["last-update"] = addOn.local["last-update"] = formatSnapshotDate(new Date(Date.now() + seconds * 1000));
      addOn.local.websites["https://example.com/recipes"] = entry;
      await addOn.sync();
      await app.engine.sync();
      app.store.create("https://example.com/recipes", "page", { notes: text });
      await app.engine.sync();
      await addOn.sync();
      expect(inAddOn("websites").map((note) => note.notes)).toContain(text);
    }

    // Deleted in the add-on, after another change, by who did not know what had been written in the app: it comes back on both
    const address = "https://example.org/new";
    app.store.update(app.store.list().find(({ note }) => note.notes === "written in the app")!, { notes: "written while it was deleted" });
    const deleted = addOn.local.websites[address]["all-notes"][0];
    deleted.notes = "changed before the deletion";
    deleted["last-update"] = addOn.local["last-update"] = formatSnapshotDate(new Date(Date.now() + 60_000));
    await addOn.remove(address);
    await addOn.sync();
    await app.engine.sync();
    await addOn.sync();
    expect(texts()).toContain("written while it was deleted");
    expect(addOn.local.websites[address]["all-notes"].map((note: any) => note.notes)).toEqual(["written while it was deleted"]);
    await expectSilence();

    // Deleted by who knew its text: it does not come back
    await addOn.remove(address);
    await addOn.sync();
    await app.engine.sync();
    await expectSilence();
    expect(texts()).not.toContain("written while it was deleted");
    expect(addOn.local.websites[address]).toBeUndefined();
  });
});
