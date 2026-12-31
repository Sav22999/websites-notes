import { describe, expect, it } from "vitest";
import {
  Account, ScreenshotStore, addSearchTerm, applyBackup, findSearchWords, countFilters, createApi, createBackup, createMemorySecrets, createMemoryStore, filterNotes, getDisplayAddress, getNoteKind, getSiteName,
  applyImport, groupBySite, planImport, readBackup, readSavAccountReturn, type HttpRequest,
} from "../src";
import { SESSION, createClock, createFakeServer, createStore, textsOf } from "./helpers";

const PAGE = "https://www.example.com/a";
const IMAGE = "data:image/png;base64,iVBORw0KGgo=";

describe("search and filters", () => {
  it("finds words, labels, colours and sites", async () => {
    const { store, clock } = await createStore();
    store.create(PAGE, "page", { title: "Perché no", notes: "<div>Comprare il latte</div>", "tags-text": ["casa"], "tag-colour": "red" });
    clock.advance(1);
    store.create("https://other.org", "domain", { notes: "Latte e pane", "tag-folder": "Spesa" });
    clock.advance(1);
    store.create("**global", "global", { notes: "Idea" });
    const find = (filters: Parameters<typeof filterNotes>[1]) => filterNotes(store.list(), filters).map((item) => item.site);
    expect(find({})).toEqual(["", "other.org", "example.com"]);
    expect(find({ query: "LATTE" })).toEqual(["other.org", "example.com"]);
    expect(find({ query: "perche latte" })).toEqual(["example.com"]);
    expect(find({ query: "example.com" })).toEqual(["example.com"]);
    expect(find({ query: "spesa" })).toEqual(["other.org"]);
    expect(find({ colours: ["red"] })).toEqual(["example.com"]);
    expect(find({ colours: ["none"], kinds: ["global"] })).toEqual([""]);
    expect(find({ folder: "", tags: ["casa"] })).toEqual(["example.com"]);
    expect(find({ archived: true })).toEqual([]);
    expect(countFilters({ query: "x", folder: "", tags: ["casa"], colours: [] })).toBe(2);
    expect(groupBySite(store.list()).map((group) => group.site)).toEqual(["", "example.com", "other.org"]);
  });

  it("finds the notes with at least one of the terms, each one with all its words", async () => {
    const { store, clock } = await createStore();
    for (const [url, notes] of [["https://a.org", "Pane e latte"], ["https://b.org", "Latte di mandorla"], ["https://c.org", "Perché no"], ["https://d.org", "Altro"]]) {
      store.create(url, "domain", { notes });
      clock.advance(1);
    }
    const find = (filters: Parameters<typeof filterNotes>[1]) => filterNotes(store.list(), { order: "oldest", ...filters }).map((item) => item.site[0]).join("");
    expect(find({ terms: ["pane"] })).toBe("a");
    expect(find({ terms: ["pane", "PERCHE"] })).toBe("ac");
    // What is being written counts too
    expect(find({ terms: ["pane"], query: "mandorla" })).toBe("ab");
    expect(find({ terms: ["mandorla latte", "latte zucchero"] })).toBe("b");
    // Nothing written: no search, also with empty terms
    expect([find({}), find({ terms: [] }), find({ terms: [" "], query: "  " })]).toEqual(["abcd", "abcd", "abcd"]);
    // The filters still apply to all of them
    expect(find({ terms: ["pane", "latte"], site: "b.org" })).toBe("b");
    expect(countFilters({ terms: ["pane"] })).toBe(0);
  });

  it("marks the words of every term, as they are written in the text", () => {
    const mark = (text: string, searches: string | string[]) => findSearchWords(text, searches).map(([start, end]) => text.slice(start, end));
    expect(mark("Perché il latte e il LATTE", "latte PERCHE")).toEqual(["Perché", "latte", "LATTE"]);
    expect(mark("Pane, latte", ["pane", "uova", " "])).toEqual(["Pane"]);
    expect(mark("Perche\u0301 🦊 perché", "perche")).toEqual(["Perche\u0301", "perché"]);
    expect(mark("각하 가", "하")).toEqual(["하"]);
    // One inside the other, or side by side
    expect(mark("casale", ["casa", "sale"])).toEqual(["casale"]);
    expect(mark("a.b (c", ["(", "."])).toEqual([".", "("]);
    expect(findSearchWords("casa", "")).toEqual([]);
  });

  it("adds a term only once", () => {
    expect(addSearchTerm([], "  due   parole ")).toEqual(["due parole"]);
    expect(addSearchTerm(["Perché no"], "perche  NO")).toEqual(["Perché no"]);
    expect(addSearchTerm(["pane"], "  ")).toEqual(["pane"]);
    expect(addSearchTerm(["pane"], "pan")).toEqual(["pane", "pan"]);
  });

  it("knows what an address is", () => {
    expect([getNoteKind("**global"), getNoteKind("https://a.com"), getNoteKind("https://a.com/b"), getNoteKind("https://a.com/b/*")]).toEqual(["global", "domain", "page", "subdomain"]);
    expect([getSiteName(PAGE), getDisplayAddress(PAGE + "/")]).toEqual(["example.com", "example.com/a"]);
  });
});

describe("backup", () => {
  it("goes from one device to another with archive, labels and images", async () => {
    const server = createFakeServer();
    const [a, b] = [await createStore(), await createStore()];
    const images = [a, b].map(({ kv, store }) => new ScreenshotStore(kv, store, server.api, { session: null }));
    const item = a.store.create(PAGE, "page", { notes: "with image", "tags-text": ["t"] });
    expect(await images[0].attach(item, { data: IMAGE, mime: "image/png", w: 1, h: 1 })).toBe("attached");
    a.store.setArchived([a.store.create(PAGE, "page", { notes: "archived" })], true);
    const text = JSON.stringify(await createBackup(a.store, images[0]));

    b.store.create(PAGE, "page", { notes: "already here" });
    const plan = planImport(b.store, readBackup(text)!);
    expect([plan.newCount, plan.identicalCount, plan.conflicts]).toEqual([2, 0, []]);
    expect(await applyBackup(b.store, images[1], plan, new Map(), "overwrite")).toMatchObject({ imported: 2 });
    expect([textsOf(b.store), textsOf(b.store, true), b.store.labels("tag")]).toEqual([["already here", "with image"], ["archived"], [{ name: "t", count: 1 }]]);
    const imported = b.store.list().find(({ note }) => note.attachments)!;
    expect(await images[1].load(imported.note.attachments[0].id)).toBe(IMAGE);
    // The same file again changes nothing
    expect(await applyBackup(b.store, images[1], planImport(b.store, readBackup(text)!), new Map(), "overwrite")).toMatchObject({ imported: 0, unchanged: 2 });
    expect([readBackup("x"), readBackup("[]"), readBackup("{}")]).toEqual([null, null, null]);
  });

  it("removes the dangerous HTML of a file", async () => {
    const { store } = await createStore();
    const backup = readBackup(JSON.stringify({ notefox: { version: "5.1" }, websites: { [PAGE]: { "all-notes": [{ notes: '<img src=x onerror="alert(1)">a' }] } } }))!;
    await applyBackup(store, undefined, planImport(store, backup), new Map(), "overwrite");
    expect(store.list()[0].note.notes).toBe('<img src="x">a');
  });
});

describe("screenshots", () => {
  it("uploads, downloads on another device and deletes only after a day", async () => {
    const server = createFakeServer();
    const clock = createClock();
    const [a, b] = [await createStore(clock), await createStore(clock)];
    const [mine, other] = [a, b].map(({ kv, store }) => new ScreenshotStore(kv, store, server.api, { session: SESSION }, () => clock.now().getTime()));
    const item = a.store.create(PAGE, "page", { notes: "a" });
    await mine.attach(item, { data: IMAGE, mime: "image/png", w: 1, h: 1 }, { kind: "photo" });
    const { id } = a.store.get(item)!.note.attachments[0];
    await mine.sync();
    expect([...server.images.keys()]).toEqual([id]);
    expect(await other.load(id)).toBe(IMAGE);
    mine.detach(item, id);
    await mine.sync();
    expect(server.images.size).toBe(1);
    clock.advance(25 * 60 * 60);
    await mine.sync();
    expect([server.images.size, a.kv.data.has("screenshot:" + id)]).toEqual([0, false]);
  });

  it("refuses what is not an image and stops at twenty", async () => {
    const server = createFakeServer();
    const { store, kv } = await createStore();
    const screenshots = new ScreenshotStore(kv, store, server.api, { session: null });
    const item = store.create(PAGE, "page", { notes: "a" });
    expect(await screenshots.attach(item, { data: "data:image/svg+xml;base64,AAAA", mime: "", w: 1, h: 1 })).toBe("not-valid");
    for (let i = 0; i < 20; i++) await screenshots.attach(item, { data: IMAGE, mime: "image/png", w: 1, h: 1 });
    expect(await screenshots.attach(item, { data: IMAGE, mime: "image/png", w: 1, h: 1 })).toBe("too-many");
  });
});

describe("Account", () => {
  const ids = { "login-id": "a".repeat(64), token: "b".repeat(64) };
  const createAccount = (answers: Record<string, unknown>) => {
    const sent: { path: string; body: any }[] = [];
    const secrets = createMemorySecrets();
    const api = createApi(async ({ url, body }: HttpRequest) => {
      const path = url.replace(/^.*\/v2\//, "").replace(/\/$/, "");
      sent.push({ path, body: JSON.parse(body!) });
      return { status: 200, text: JSON.stringify({ code: 200, data: answers[path] ?? null }) };
    });
    return { account: new Account(api, secrets, "app"), sent, secrets, api };
  };

  it("signs in with the code sent by email, and remembers the session but not the password", async () => {
    const { account, secrets, api, sent } = createAccount({ login: { "otp-required": true, "login-id": ids["login-id"] }, "login/verify": { ...ids, username: "Sara", expiry: null } });
    expect(await account.signIn("s@example.com", "secret-password")).toMatchObject({ step: "code", loginId: ids["login-id"] });
    expect(account.session).toBeNull();
    expect((await account.confirmSignIn(ids["login-id"], "s@example.com", "secret-password", " ab12cd ")).step).toBe("signed-in");
    expect(sent.at(-1)!.body["verification-code"]).toBe("AB12CD");
    expect([...secrets.data.values()].join()).not.toContain("secret-password");
    const again = new Account(api, secrets, "app");
    expect(await again.load()).toMatchObject({ username: "Sara", email: "s@example.com" });
    await again.signOut();
    expect([again.session, secrets.data.size]).toEqual([null, 0]);
  });

  it("completes SavAccount only with the state it has asked for", async () => {
    const start = { url: "https://account.example/authorize", flow: "secret-flow", state: "st", "redirect-uri": "https://www.notefox.eu/my/savaccount/" };
    const { account, sent } = createAccount({ "savaccount/start": start, "savaccount/finish": { result: "session", ...ids, username: "Sara", email: "s@example.com" } });
    const flow = await account.startSavAccount("it");
    if (!("flow" in flow)) throw new Error("no flow");
    expect(await account.finishSavAccount(flow, "notefox://savaccount?code=c&state=other&iss=i")).toEqual({ step: "error", code: 441 });
    expect(sent).toHaveLength(1);
    expect(await account.finishSavAccount(flow, "notefox://savaccount?code=c&state=st&iss=i")).toMatchObject({ step: "signed-in", session: { email: "s@example.com" } });
    expect(sent.at(-1)!.body).toEqual({ flow: "secret-flow", code: "c", state: "st", iss: "i", source: "app" });
    expect(readSavAccountReturn("https://evil.example/my/savaccount/?code=c&state=st")).toBeNull();
  });

  it("asks the password when the account exists but is not linked", async () => {
    const { account } = createAccount({ "savaccount/finish": { result: "link-required", ticket: "t", email: "s@example.com" } });
    const flow = { url: "", flow: "f", state: "st", redirectUri: "" };
    expect(await account.finishSavAccount(flow, "notefox://savaccount?code=c&state=st")).toEqual({ step: "link", ticket: "t", email: "s@example.com", name: "" });
  });
});

it("a store without data is empty", async () => {
  expect((await createStore(createClock(), createMemoryStore())).store.list()).toEqual([]);
});

it("gives a new date to what is imported over a newer note, so that the other devices keep it", () => {
  const websites = (notes: string, date: string) => ({ "https://a.com": { type: 1, domain: "", "all-notes": [{ "note-id": "n", notes, title: "Shopping", "last-update": date }] } });
  const [mine, file] = [websites("milk", "2026-12-20 10:00:00"), websites("milk and bread", "2026-12-10 10:00:00")];
  for (const choice of ["overwrite", "merge"] as const) {
    const [note] = applyImport(mine, file, new Map(), choice).websites["https://a.com"]["all-notes"]!;
    expect(note.notes).toContain("bread");
    expect(note["last-update"]! > "2026-12-20 10:00:00").toBe(true);
  }
  expect(applyImport(mine, file, new Map(), "skip").websites["https://a.com"]["all-notes"]![0]["last-update"]).toBe("2026-12-20 10:00:00");
});
