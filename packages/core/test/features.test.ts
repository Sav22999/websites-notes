import { describe, expect, it } from "vitest";
import {
  Account, ScreenshotStore, addSearchTerm, applyBackup, findSearchWords, countFilters, createApi, createBackup, createMemorySecrets, createMemoryStore, filterNotes, findPagePhrase, getDisplayAddress, getNoteKind, getSiteName, hasSavedPages, joinSearch,
  applyImport, groupBySite, planImport, readBackup, readSavAccountReturn, readSearchTerm, type HttpRequest, type SearchTerm,
} from "../src";
import { SESSION, createClock, createFakeServer, createStore, textsOf } from "./helpers";

const PAGE = "https://www.example.com/a";
const IMAGE = "data:image/png;base64,iVBORw0KGgo=";
/** As a person writes them: "+vue", "-senior" */
const toTerms = (...texts: string[]) => texts.reduce<SearchTerm[]>(addSearchTerm, []);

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
    expect(find({ terms: toTerms("pane") })).toBe("a");
    expect(find({ terms: toTerms("pane", "PERCHE") })).toBe("ac");
    // What is being written counts too, with its sign
    expect(find({ terms: toTerms("pane"), query: "mandorla" })).toBe("ab");
    expect(find({ terms: toTerms("latte"), query: "-pane" })).toBe("b");
    expect(find({ terms: toTerms("latte"), query: "+pane" })).toBe("a");
    expect(find({ terms: toTerms("mandorla latte", "latte zucchero") })).toBe("b");
    // Nothing written: no search
    expect([find({}), find({ terms: [] }), find({ terms: [{ text: " ", mode: "must", where: "all" }], query: "  " })]).toEqual(["abcd", "abcd", "abcd"]);
    // The filters still apply to all of them
    expect(find({ terms: toTerms("pane", "latte"), site: "b.org" })).toBe("b");
    expect(countFilters({ terms: toTerms("pane") })).toBe(0);
  });

  /** The same six notes with which every Notefox client is tried */
  async function createJobNotes() {
    const { store, clock } = await createStore();
    for (const [title, notes, content] of [
      ["Sviluppatore front-end, Torino", "React e TypeScript, due giorni in ufficio. Chiedere dello stipendio.", "cerchiamo sviluppatore react, contratto indeterminato, lavoro ibrido"],
      ["Sviluppatore web senior", "React da remoto, ma vogliono dieci anni di esperienza.", "senior react engineer, full remote"],
      ["Grafica per app mobili", "Figma e un po’ di Vue. Azienda piccola, mi piace.", "designer figma e vue, lavoro da remoto"],
      ["Sviluppatore full stack", "Vue e PHP, tutto da remoto. Rispondere entro il 10 gennaio.", "sviluppatore vue php, da remoto"],
      ["Corso di Vue gratuito", "Dodici lezioni, utile per gli annunci che lo chiedono.", "corso vue online, componenti e stato"],
      ["Tirocinio in redazione", "Scrittura e correzione di testi, niente programmazione.", "tirocinio sei mesi a Milano"],
    ]) {
      store.create(`https://annunci.example/${store.list().length}`, "page", { title, notes, content });
      clock.advance(1);
    }
    return store.list();
  }

  it("follows the rule of every term", async () => {
    const notes = await createJobNotes();
    const count = (...texts: string[]) => filterNotes(notes, { terms: toTerms(...texts) }).length;
    expect(notes).toHaveLength(6);
    expect([count("vue", "react"), count("vue", "react", "-senior"), count("+vue", "+php"), count("-vue"), count("+tirocinio", "-milano")]).toEqual([5, 4, 1, 3, 0]);
    expect(filterNotes(notes, { terms: toTerms("vue", "react", "+remoto", "-senior") }).map(({ note }) => note.title)).toEqual(["Sviluppatore full stack", "Grafica per app mobili"]);
  });

  it("looks for a term where it is told to", async () => {
    const notes = await createJobNotes();
    const count = (text: string, where: SearchTerm["where"], searchPages?: boolean) => filterNotes(notes, { terms: [{ text, mode: "any", where }], searchPages }).length;
    expect([count("remoto", "all"), count("remoto", "note"), count("remoto", "page")]).toEqual([3, 2, 2]);
    // Without the pages only who asks for them finds them
    expect([count("remoto", "all", false), count("remoto", "page", false)]).toEqual([2, 2]);
    // One word in the note, the other in the page
    expect([count("figma designer", "all"), count("figma designer", "note"), count("grafica designer", "page")]).toEqual([1, 0, 0]);
    expect([hasSavedPages(notes), hasSavedPages([])]).toEqual([true, false]);
  });

  it("shows the phrase of the page when a word is only there", async () => {
    const notes = await createJobNotes();
    const [first, designer] = ["Sviluppatore front-end, Torino", "Grafica per app mobili"].map((title) => notes.find(({ note }) => note.title === title)!);
    expect(findPagePhrase(designer, toTerms("remoto"))).toBe("designer figma e vue, lavoro da remoto");
    expect(findPagePhrase(designer, toTerms("vue"))).toBeNull();
    expect(findPagePhrase(designer, toTerms("-remoto"))).toBeNull();
    expect(findPagePhrase(designer, toTerms("remoto"), false)).toBeNull();
    expect(findPagePhrase(designer, [{ text: "remoto", mode: "any", where: "note" }])).toBeNull();
    expect(findPagePhrase(first, toTerms("remoto"))).toBeNull();
    const phrase = (content: string, text = "zebra") => findPagePhrase({ ...first, note: { ...first.note, content } }, toTerms(text));
    expect(phrase("Prima frase. Qui   c'è una\tZèbra strana! Altra frase.")).toBe("Qui c'è una Zèbra strana");
    expect(phrase("Titolo\nzebra")).toBe("zebra");
    const long = phrase(`${"parola ".repeat(60)}zebra ${"altro ".repeat(60)}`)!;
    expect(long).toMatch(/^…parola .*zebra altro.*…$/);
    expect(long.length).toBeLessThan(150);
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
    // Not what must not be there, nor what is searched only in the saved page
    const terms: SearchTerm[] = [{ text: "pane", mode: "must", where: "note" }, { text: "latte", mode: "not", where: "all" }, { text: "uova", mode: "any", where: "page" }];
    expect(findSearchWords("pane latte uova", terms)).toEqual([[0, 4]]);
  });

  it("reads the rule from the sign", () => {
    const read = (text: string) => { const term = readSearchTerm(text); return term && `${term.mode} ${term.text}`; };
    expect([" due   parole ", "+vue", "-senior", "\u2212senior", "\u2013senior", "\u2014senior", "+ vue"].map(read))
      .toEqual(["any due parole", "must vue", "not senior", "not senior", "not senior", "not senior", "any + vue"]);
    expect(["-", "+", "- senior", "front-end", "c++", "", "  "].map(read)).toEqual(["any -", "any +", "any - senior", "any front-end", "any c++", null, null]);
    expect(joinSearch(toTerms("vue"), " -senior ")).toEqual([{ text: "vue", mode: "any", where: "all" }, { text: "senior", mode: "not", where: "all" }]);
  });

  it("adds a term only once", () => {
    const terms = toTerms("Perché no", "pane");
    expect(terms.map(({ text }) => text)).toEqual(["Perché no", "pane"]);
    expect(addSearchTerm(terms, "perche  NO")).toEqual(terms);
    expect(addSearchTerm(terms, "  ")).toEqual(terms);
    expect(addSearchTerm(terms, "pan")).toHaveLength(3);
    // Again with another rule: it changes, in its own place
    const placed: SearchTerm[] = [{ ...terms[0], where: "note" }, terms[1]];
    expect(addSearchTerm(placed, "-PERCHÉ no")).toEqual([{ text: "Perché no", mode: "not", where: "note" }, terms[1]]);
    expect(addSearchTerm(addSearchTerm(terms, "+pane"), "pane")).toEqual(terms);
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
