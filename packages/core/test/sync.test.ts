import { describe, expect, it } from "vitest";
import { SyncEngine, createApi, ensureNoteIds, formatSnapshotDate, getDeletedNoteKey, mergeSnapshots, parseSnapshotDate, type NoteStore, type Session, type Snapshot, type SyncReport } from "../src";
import { SESSION, createClock, createFakeServer, createStore, textsOf } from "./helpers";

const PAGE = "https://example.com/a";

async function createDevice(server: ReturnType<typeof createFakeServer>, clock: ReturnType<typeof createClock>, session: Session | null = SESSION) {
  const { store, kv } = await createStore(clock);
  const account = { session };
  const reports: SyncReport[] = [];
  const engine = new SyncEngine(server.api, account, store, { now: clock.now, onReport: (report) => reports.push(report) });
  return { store, kv, engine, account, reports };
}

/** The add-on 5.1, as it is in js/sync-service.js: it only knows mergeSnapshots() */
function createAddOn(server: ReturnType<typeof createFakeServer>, local: Snapshot) {
  const addOn = { local, revision: null as number | null, pushes: 0 };
  const push = () => {
    server.data = JSON.stringify(addOn.local);
    addOn.revision = ++server.revision;
    addOn.pushes++;
  };
  return Object.assign(addOn, {
    sync() {
      ensureNoteIds(addOn.local.websites);
      if (server.data === null) return push();
      const remote = JSON.parse(server.data);
      if (addOn.revision !== server.revision) addOn.local = JSON.parse(JSON.stringify(mergeSnapshots(addOn.local, remote)));
      addOn.revision = server.revision;
      if (JSON.stringify(addOn.local) !== JSON.stringify(remote)) push();
    },
  });
}

/** The same server, which answers with "data" instead of the notes it has: it refuses every write with its revision */
function createBrokenServer(server: ReturnType<typeof createFakeServer>, data: string | null, lastRevision = server.revision) {
  return createApi(async ({ url }) => {
    const code = url.includes("data/insert") ? 409 : 200;
    return { status: code, text: JSON.stringify({ code, data: url.includes("last-update") ? { revision: lastRevision } : { revision: server.revision, data } }) };
  });
}

const texts = (snapshot: Snapshot, url = PAGE) => (snapshot.websites?.[url]?.["all-notes"] ?? []).map((note) => note.notes).sort();
const edit = (store: NoteStore, text: string, to: string) => store.update(store.list().find((item) => item.note.notes === text)!, { notes: to });

describe("SyncEngine", () => {
  it("brings the notes of a device to another one", async () => {
    const server = createFakeServer();
    const clock = createClock();
    const [a, b] = [await createDevice(server, clock), await createDevice(server, clock)];
    a.store.create(PAGE, "page", { notes: "one" });
    expect((await a.engine.sync()).status).toBe("synced");
    expect(a.store.countPending()).toBe(0);
    await b.engine.sync();
    expect(textsOf(b.store)).toEqual(["one"]);
    // Nothing new: only the cheap question
    server.calls.length = 0;
    await Promise.all([a.engine.sync(), b.engine.sync()]);
    expect(server.calls).toEqual(["data/get/last-update", "data/get/last-update"]);
  });

  it("joins the notes already on the device to the ones of the account, also at the first sign-in", async () => {
    const server = createFakeServer();
    const clock = createClock();
    const [a, b] = [await createDevice(server, clock), await createDevice(server, clock)];
    a.store.create(PAGE, "page", { notes: "from a" });
    await a.engine.sync();
    b.store.create(PAGE, "page", { notes: "from b" });
    b.store.create("**global", "global", { notes: "global" });
    await b.engine.sync();
    await a.engine.sync();
    expect(textsOf(b.store)).toEqual(["from a", "from b", "global"]);
    expect(textsOf(a.store)).toEqual(["from a", "from b", "global"]);
  });

  describe("a text which the merge leaves out", () => {
    it("is among the versions when the note had also been archived", async () => {
      const server = createFakeServer();
      const clock = createClock();
      const [a, b] = [await createDevice(server, clock), await createDevice(server, clock)];
      const note = a.store.create(PAGE, "page", { notes: "start" });
      await a.engine.sync();
      await b.engine.sync();
      clock.advance(10);
      b.store.setArchived([note], true);
      b.store.update(note, { notes: "from b" });
      clock.advance(10);
      a.store.update(note, { notes: "from a" });
      await a.engine.sync();
      await b.engine.sync();
      expect(textsOf(b.store)).toEqual(["from a"]);
      expect(b.store.versions().map((version) => [version.note.notes, version.origin])).toEqual([["from b", "this-device"]]);
    });

    it("is not among them when the note had only been archived", async () => {
      const server = createFakeServer();
      const clock = createClock();
      const [a, b] = [await createDevice(server, clock), await createDevice(server, clock)];
      const note = a.store.create(PAGE, "page", { notes: "start" });
      await a.engine.sync();
      await b.engine.sync();
      clock.advance(10);
      b.store.setArchived([note], true);
      clock.advance(10);
      a.store.update(note, { notes: "from a" });
      await a.engine.sync();
      await b.engine.sync();
      expect(textsOf(b.store)).toEqual(["from a"]);
      expect(b.store.versions()).toEqual([]);
    });

    it("brings the note back when who deleted it did not know that text, whatever the clocks say", async () => {
      const server = createFakeServer();
      const [clock, behind] = [createClock(), createClock()];
      const [a, b] = [await createDevice(server, clock), await createDevice(server, behind)];
      a.store.create(PAGE, "page", { notes: "start" });
      await a.engine.sync();
      await b.engine.sync();
      behind.advance(-3600);
      clock.advance(10);
      edit(a.store, "start", "from a");
      clock.advance(10);
      a.store.remove(a.store.list());
      edit(b.store, "start", "from b");
      await a.engine.sync();
      for (const device of [b, a, b]) await device.engine.sync();
      expect([textsOf(a.store), textsOf(b.store)]).toEqual([["from b"], ["from b"]]);
    });
  });

  describe("with the clock of a device behind the other one", () => {
    /** A note deleted on B and changed on A: the change wins, and the deletion stays recorded */
    async function restoreNote(offset: number) {
      const server = createFakeServer();
      const [clock, otherClock] = [createClock(), createClock()];
      const [a, b] = [await createDevice(server, clock), await createDevice(server, otherClock)];
      const advance = (seconds: number) => [clock, otherClock].forEach((item) => item.advance(seconds));
      const syncAll = async () => { for (const device of [a, b, a, b]) await device.engine.sync(); };
      a.store.create(PAGE, "page", { notes: "start", "tags-text": ["work"] });
      await syncAll();
      advance(10);
      b.store.remove(b.store.list());
      await b.engine.sync();
      advance(10);
      edit(a.store, "start", "changed");
      await syncAll();
      expect([textsOf(a.store), textsOf(b.store)]).toEqual([["changed"], ["changed"]]);
      advance(100);
      otherClock.advance(offset);
      return { a, b, advance, syncAll };
    }

    it.each([60, 0, -3600, -9 * 3600])("keeps the changes of a note which had been deleted and came back (%i seconds)", async (offset) => {
      const { a, b, syncAll } = await restoreNote(offset);
      edit(b.store, "changed", "from b");
      await b.engine.sync();
      await syncAll();
      expect([textsOf(a.store), textsOf(b.store)]).toEqual([["from b"], ["from b"]]);
      // The next one too, and the ones of the other device
      edit(b.store, "from b", "from b again");
      await syncAll();
      edit(a.store, "from b again", "from a");
      await syncAll();
      expect([textsOf(a.store), textsOf(b.store)]).toEqual([["from a"], ["from a"]]);
    });

    it.each([60, -3600])("keeps both texts when the other device has changed it too (%i seconds)", async (offset) => {
      const { a, b, advance, syncAll } = await restoreNote(offset);
      edit(b.store, "changed", "from b");
      await b.engine.sync();
      advance(120);
      edit(a.store, "changed", "from a");
      await syncAll();
      expect(textsOf(a.store)).toEqual(textsOf(b.store));
      expect([...textsOf(a.store), ...[a, b].flatMap(({ store }) => store.versions().map((version) => version.note.notes))]).toEqual(expect.arrayContaining(["from a", "from b"]));
    });

    it.each([3600, 1, 0])("gives the add-on 5.1 a new note and a change of an address whose date is ahead of %i seconds", async (seconds) => {
      const server = createFakeServer();
      const clock = createClock();
      const app = await createDevice(server, clock);
      const ahead = formatSnapshotDate(new Date(clock.now().getTime() + seconds * 1000));
      const addOn = createAddOn(server, { websites: { [PAGE]: { type: 1, domain: "https://example.com", "all-notes": [{ notes: "of the add-on", "last-update": ahead }] } }, "last-update": ahead });
      addOn.sync();
      await app.engine.sync();
      app.store.create(PAGE, "page", { notes: "of the app" });
      await app.engine.sync();
      addOn.sync();
      expect(texts(addOn.local)).toEqual(["of the add-on", "of the app"]);
      await app.engine.sync();
      expect(textsOf(app.store)).toEqual(["of the add-on", "of the app"]);
      edit(app.store, "of the add-on", "changed in the app");
      await app.engine.sync();
      addOn.sync();
      expect(texts(addOn.local)).toEqual(["changed in the app", "of the app"]);
    });

    it("does not bring back a note whose text was known to who has deleted it, when elsewhere only its colour has changed", async () => {
      const server = createFakeServer();
      const clock = createClock();
      const [a, b] = [await createDevice(server, clock), await createDevice(server, clock)];
      const note = a.store.create(PAGE, "page", { notes: "known" });
      for (const { engine } of [a, b]) await engine.sync();
      clock.advance(10);
      a.store.update(note, { "tag-colour": "red" });
      await a.engine.sync();
      clock.advance(10);
      edit(b.store, "known", "changed here");
      clock.advance(10);
      b.store.remove(b.store.list());
      for (const { engine } of [b, a, b]) await engine.sync();
      expect([a, b].map(({ store }) => textsOf(store))).toEqual([[], []]);
    });

    it.each(["restored", "moved to another page"])("gives the add-on 5.1 a note %s, whatever the date of the page", async (action) => {
      const server = createFakeServer();
      const clock = createClock();
      const app = await createDevice(server, clock);
      const old = formatSnapshotDate(new Date(clock.now().getTime() - 100_000));
      const [first, second] = [PAGE, "https://example.com/b"];
      const createPage = (...notes: string[]) => ({ type: 2, domain: "https://example.com", "all-notes": notes.map((text) => ({ notes: text, "last-update": old })) });
      const addOn = createAddOn(server, { websites: { [first]: createPage("stays", "goes"), [second]: createPage("other") }, "last-update": old });
      addOn.sync();
      await app.engine.sync();
      const item = app.store.list().find(({ note }) => note.notes === "goes")!;
      if (action === "restored") app.store.remove([item]);
      await app.engine.sync();
      addOn.sync();
      const target = action === "restored" ? first : second;
      const page = addOn.local.websites![target]!["all-notes"]![0]!;
      page.notes = "of the add-on";
      page["last-update"] = addOn.local["last-update"] = formatSnapshotDate(new Date(clock.now().getTime() + 3600_000));
      addOn.sync();
      await app.engine.sync();
      if (action === "restored") app.store.restoreVersion({ url: first, id: item.id, note: item.note, at: old, reason: "replaced" });
      else app.store.changeAddress(item, second, "page");
      await app.engine.sync();
      addOn.sync();
      expect(texts(addOn.local, target)).toEqual(["goes", "of the add-on"]);
    });

    it("keeps a change made with the clock behind to a note which had just been archived, and is deleted elsewhere", async () => {
      const server = createFakeServer();
      const [a, b] = [await createDevice(server, createClock()), await createDevice(server, createClock(new Date(Date.now() - 3600_000)))];
      a.store.create(PAGE, "page", { notes: "old" });
      for (const { engine } of [a, b]) await engine.sync();
      for (const { store } of [a, b]) store.setArchived(store.list(), true);
      a.store.remove(a.store.list());
      edit(b.store, "old", "changed there");
      for (const { engine } of [a, b, a]) await engine.sync();
      expect([a, b].map(({ store }) => store.list().map(({ note }) => note.notes))).toEqual([["changed there"], ["changed there"]]);
    });

    it.each([[0, false], [0, true], [3600, false], [3600, true]])("keeps a change to an archived note made %i seconds behind, with another change on the server: %s", async (behind, isServerChanged) => {
      const server = createFakeServer();
      const [clock, late] = [createClock(), createClock()];
      const [a, b] = [await createDevice(server, clock), await createDevice(server, late)];
      const note = a.store.create(PAGE, "page", { notes: "first" });
      for (const { engine } of [a, b]) await engine.sync();
      [clock, late].forEach((item) => item.advance(60));
      a.store.setArchived([note], true);
      for (const { engine } of [a, b]) await engine.sync();
      clock.advance(10);
      late.advance(10 - behind);
      if (isServerChanged) a.store.create("https://example.com/other", "page", { notes: "other" });
      await a.engine.sync();
      b.store.update(note, { notes: "changed" });
      for (const { engine } of [b, a, b, a]) await engine.sync();
      expect([a, b].map(({ store }) => textsOf(store, true))).toEqual([["changed"], ["changed"]]);
      expect(b.store.versions()).toEqual([]);
    });

    describe("a new text against the one of the last synchronisation", () => {
      const prepare = async () => {
        const server = createFakeServer();
        const clock = createClock();
        const [a, b] = [await createDevice(server, clock), await createDevice(server, clock)];
        const syncAll = async () => { for (const { engine } of [b, a, b, a]) await engine.sync(); };
        await b.engine.sync();
        const note = a.store.create(PAGE, "page", { notes: "old text" });
        await a.engine.sync();
        clock.advance(60);
        return { server, clock, a, b, note, syncAll };
      };

      it("wins when the other device has only put the note back in its page", async () => {
        const { clock, a, b, note, syncAll } = await prepare();
        b.store.create(PAGE, "page", { notes: "note of B" });
        clock.advance(60);
        a.store.update(note, { notes: "NEW TEXT" });
        clock.advance(60);
        await syncAll();
        expect([a, b].map(({ store }) => textsOf(store))).toEqual([["NEW TEXT", "note of B"], ["NEW TEXT", "note of B"]]);
        expect([a, b].map(({ store }) => store.versions())).toEqual([[], []]);
      });

      it("wins also when it is written after the other device has put the note back", async () => {
        const { clock, a, b, note, syncAll } = await prepare();
        b.store.create(PAGE, "page", { notes: "note of B" });
        clock.advance(60);
        await b.engine.sync();
        a.store.update(note, { notes: "NEW TEXT" });
        await syncAll();
        expect([a, b].map(({ store }) => textsOf(store))).toEqual([["NEW TEXT", "note of B"], ["NEW TEXT", "note of B"]]);
        expect([a, b].map(({ store }) => store.versions())).toEqual([[], []]);
      });

      it("wins when it comes from the web page, which writes the snapshot of the server", async () => {
        const { server, clock, a, b, syncAll } = await prepare();
        b.store.create(PAGE, "page", { notes: "note of B" });
        clock.advance(60);
        const snapshot = JSON.parse(server.data!);
        Object.assign(snapshot.websites[PAGE]["all-notes"][0], { notes: "from the web", "last-update": formatSnapshotDate(clock.now()) });
        Object.assign(server, { data: JSON.stringify({ ...snapshot, "last-update": formatSnapshotDate(clock.now()) }), revision: server.revision + 1 });
        clock.advance(60);
        await syncAll();
        expect([a, b].map(({ store }) => textsOf(store))).toEqual([["from the web", "note of B"], ["from the web", "note of B"]]);
      });

      it("wins when the other device has changed only the colour, later", async () => {
        const { server, clock, a, b, note, syncAll } = await prepare();
        await syncAll();
        a.store.update(note, { notes: "NEW TEXT" });
        clock.advance(60);
        b.store.update(note, { "tag-colour": "red" });
        await syncAll();
        expect([a, b].map(({ store }) => textsOf(store))).toEqual([["NEW TEXT"], ["NEW TEXT"]]);
        // The copy with the other colour has the known text: nothing has been lost
        expect([a, b].map(({ store }) => store.versions())).toEqual([[], []]);
        const { revision } = server;
        await syncAll();
        expect(server.revision).toBe(revision);
      });

      const cases = [false, true].flatMap((withColour) => [false, true].flatMap((isWrittenAfter) => [false, true].flatMap((isWriterFirst) => [false, true].map((withOther) => ({ withColour, isWrittenAfter, isWriterFirst, withOther })))));
      it.each(cases)("wins when the other device has archived the note: %o", async ({ withColour, isWrittenAfter, isWriterFirst, withOther }) => {
        const { server, clock, a, b, note, syncAll } = await prepare();
        if (withOther) a.store.create(PAGE, "page", { notes: "other" });
        for (let i = 0; i < 2; i++) await syncAll();
        clock.advance(60);
        if (!isWrittenAfter) b.store.update(note, { notes: "NEW TEXT" });
        clock.advance(60);
        if (withColour) a.store.update(note, { "tag-colour": "red" });
        clock.advance(5);
        a.store.setArchived([note], true);
        clock.advance(60);
        if (isWrittenAfter) b.store.update(note, { notes: "NEW TEXT" });
        if (!isWriterFirst) await a.engine.sync();
        for (let i = 0; i < 3; i++) await syncAll();
        // It stays where the newest of its versions is
        const expected = isWrittenAfter ? [["NEW TEXT", ...(withOther ? ["other"] : [])], []] : [withOther ? ["other"] : [], ["NEW TEXT"]];
        expect([a, b].map(({ store }) => [textsOf(store), textsOf(store, true)])).toEqual([expected, expected]);
        expect([a, b].map(({ store }) => store.versions())).toEqual([[], []]);
        const { revision } = server;
        await syncAll();
        expect(server.revision).toBe(revision);
      });

      const archivedHere = [false, true].flatMap((isArchivedFirst) => [false, true].flatMap((isOtherFirst) => [false, true].map((isOtherLast) => ({ isArchivedFirst, isOtherFirst, isOtherLast }))));
      it.each(archivedHere)("wins from the archive when the other device has put the note back in its page: %o", async ({ isArchivedFirst, isOtherFirst, isOtherLast }) => {
        const { server, clock, a, b, note, syncAll } = await prepare();
        if (!isOtherLast) b.store.create(PAGE, "page", { notes: "note of B" });
        clock.advance(60);
        if (isArchivedFirst) a.store.setArchived([note], true);
        clock.advance(5);
        a.store.update(note, { notes: "NEW TEXT" });
        clock.advance(5);
        if (!isArchivedFirst) a.store.setArchived([note], true);
        clock.advance(60);
        if (isOtherLast) b.store.create(PAGE, "page", { notes: "note of B" });
        if (!isOtherFirst) await a.engine.sync();
        for (let i = 0; i < 3; i++) await syncAll();
        // Who synchronises first decides where the note stays, never its text
        const expected = isOtherFirst ? [["NEW TEXT", "note of B"], []] : [["note of B"], ["NEW TEXT"]];
        expect([a, b].map(({ store }) => [textsOf(store), textsOf(store, true)])).toEqual([expected, expected]);
        expect([a, b].map(({ store }) => store.versions())).toEqual([[], []]);
        const { revision } = server;
        await syncAll();
        expect(server.revision).toBe(revision);
      });

      it.each([["first", true], ["last", false]])("wins when both devices have archived the note and the one which has written synchronises %s", async (_, isWriterFirst) => {
        const { server, clock, a, b, note, syncAll } = await prepare();
        await syncAll();
        a.store.update(note, { notes: "NEW TEXT" });
        clock.advance(5);
        a.store.setArchived([note], true);
        clock.advance(60);
        b.store.setArchived([note], true);
        if (isWriterFirst) await a.engine.sync();
        for (let i = 0; i < 2; i++) await syncAll();
        expect([a, b].map(({ store }) => [textsOf(store), textsOf(store, true)])).toEqual([[[], ["NEW TEXT"]], [[], ["NEW TEXT"]]]);
        expect([a, b].map(({ store }) => store.versions())).toEqual([[], []]);
        const { revision } = server;
        await syncAll();
        expect(server.revision).toBe(revision);
      });

      it("does not win when both devices have written: the newest one stays, the other one is among the versions", async () => {
        const { clock, a, b, note, syncAll } = await prepare();
        await syncAll();
        a.store.update(note, { notes: "from A" });
        clock.advance(60);
        b.store.update(note, { notes: "from B" });
        await syncAll();
        expect([a, b].map(({ store }) => textsOf(store))).toEqual([["from B"], ["from B"]]);
        expect(a.store.versions().map((version) => version.note.notes)).toEqual(["from A"]);
      });

      // For 6.0.1, together with the add-on: A creates a note and synchronises; B, which does not have it yet, writes in the same page
      // and the merge puts the note of A back with a newer date; A deletes the note before it receives that merge
      it.todo("a deleted note which nobody else has touched does not come back");
    });

    it("does not run ahead of the clock while somebody is writing", async () => {
      const server = createFakeServer();
      const clock = createClock();
      const { store, engine } = await createDevice(server, clock);
      const note = store.create(PAGE, "page", { notes: "a" });
      await engine.sync();
      for (let i = 0; i < 20; i++) store.update(note, { notes: "a".repeat(i + 2) });
      expect(parseSnapshotDate(store.get(note)!.note["last-update"]) - clock.now().getTime()).toBeLessThanOrEqual(1000);
    });

    it("keeps a label changed there, and deletes the note when it is deleted again", async () => {
      const { a, b, syncAll } = await restoreNote(-3600);
      b.store.changeLabel("tag", "work", "home");
      await syncAll();
      expect(a.store.list()[0]!.note["tags-text"]).toEqual(["home"]);
      b.store.remove(b.store.list());
      await b.engine.sync();
      await syncAll();
      expect([textsOf(a.store), textsOf(b.store)]).toEqual([[], []]);
    });
  });

  it("keeps the words which are still being written when the same note arrives from another device", async () => {
    const server = createFakeServer();
    const clock = createClock();
    const a = await createDevice(server, clock);
    a.store.create(PAGE, "page", { notes: "shopping" });
    await a.engine.sync();

    // An editor gives its text to the store only after a pause, and shows again what is in the store when it changes
    const { store } = await createStore(clock);
    let writing: string | null = null;
    const engine = new SyncEngine(server.api, { session: SESSION }, store, {
      now: clock.now,
      beforeMerge: () => {
        if (writing !== null) edit(store, "shopping", writing);
        writing = null;
      },
    });
    await engine.sync();
    clock.advance(60);
    edit(a.store, "shopping", "shopping on saturday");
    await a.engine.sync();
    clock.advance(1);
    writing = "shopping eggs milk";
    await engine.sync();
    expect(textsOf(store)).toEqual(["shopping eggs milk"]);
    // The other text isn't lost: it is among the versions of the note
    expect(store.versions().map((version) => version.note.notes)).toContain("shopping on saturday");
  });

  it("does not overwrite data written between the first question and the first write", async () => {
    const server = createFakeServer();
    const clock = createClock();
    const [a, b] = [await createDevice(server, clock), await createDevice(server, clock)];
    b.store.create("https://b.com", "domain", { notes: "b" });
    a.store.create(PAGE, "page", { notes: "a" });
    server.beforeInsert = () => {
      server.data = JSON.stringify(b.store.buildSnapshot());
      server.revision = 1;
    };
    await a.engine.sync();
    expect(textsOf(a.store)).toEqual(["a", "b"]);
    expect(Object.keys(JSON.parse(server.data!).websites).sort()).toEqual(["https://b.com", PAGE].sort());
  });

  it("keeps two changes to different notes of the same page", async () => {
    const server = createFakeServer();
    const clock = createClock();
    const [a, b] = [await createDevice(server, clock), await createDevice(server, clock)];
    a.store.create(PAGE, "page", { notes: "one" });
    a.store.create(PAGE, "page", { notes: "two" });
    await a.engine.sync();
    await b.engine.sync();
    clock.advance(60);
    edit(a.store, "one", "one changed");
    clock.advance(60);
    edit(b.store, "two", "two changed");
    await b.engine.sync();
    await a.engine.sync();
    await b.engine.sync();
    expect(textsOf(a.store)).toEqual(["one changed", "two changed"]);
    expect(textsOf(b.store)).toEqual(["one changed", "two changed"]);
    expect(a.store.versions()).toEqual([]);
  });

  it("on a real conflict the newest version wins and the other one stays on the device", async () => {
    const server = createFakeServer();
    const clock = createClock();
    const [a, b] = [await createDevice(server, clock), await createDevice(server, clock)];
    a.store.create(PAGE, "page", { notes: "start" });
    await a.engine.sync();
    await b.engine.sync();
    clock.advance(60);
    edit(a.store, "start", "early version");
    clock.advance(60);
    edit(b.store, "start", "late version");
    await b.engine.sync();
    await a.engine.sync();
    expect(textsOf(a.store)).toEqual(["late version"]);
    expect(a.reports.at(-1)!.conflicts).toMatchObject([{ note: { notes: "early version" }, origin: "this-device", reason: "conflict" }]);
    expect(server.data).not.toContain("early version");
    a.store.restoreVersion(a.store.versions()[0]);
    clock.advance(1);
    await a.engine.sync();
    await b.engine.sync();
    expect(textsOf(b.store)).toEqual(["early version"]);
    expect(a.store.versions()).toMatchObject([{ note: { notes: "late version" }, reason: "replaced" }]);
    clock.advance(31 * 24 * 60 * 60);
    expect(a.store.versions()).toEqual([]);
  });

  it("deletes on every device, but not a version changed after the deletion", async () => {
    const server = createFakeServer();
    const clock = createClock();
    const [a, b] = [await createDevice(server, clock), await createDevice(server, clock)];
    a.store.create(PAGE, "page", { notes: "one" });
    a.store.create(PAGE, "page", { notes: "two" });
    await a.engine.sync();
    await b.engine.sync();
    clock.advance(60);
    a.store.remove(a.store.list());
    await a.engine.sync();
    edit(b.store, "two", "two changed");
    await b.engine.sync();
    await a.engine.sync();
    expect(textsOf(b.store)).toEqual(["two changed"]);
    expect(textsOf(a.store)).toEqual(["two changed"]);
  });

  it("works offline and sends everything later", async () => {
    const server = createFakeServer();
    const device = await createDevice(server, createClock());
    server.isOffline = true;
    device.store.create(PAGE, "page", { notes: "a" });
    expect((await device.engine.sync()).status).toBe("offline");
    expect(device.store.countPending()).toBe(1);
    server.isOffline = false;
    expect((await device.engine.sync()).status).toBe("synced");
    expect([device.store.countPending(), server.revision]).toEqual([0, 1]);
  });

  it("sends what was written while it was sending", async () => {
    const server = createFakeServer();
    const device = await createDevice(server, createClock());
    device.store.create(PAGE, "page", { notes: "a" });
    server.beforeInsert = () => void device.store.create(PAGE, "page", { notes: "b" });
    await device.engine.sync();
    expect(texts(JSON.parse(server.data!))).toEqual(["a", "b"]);
    expect(device.store.syncState.pending).toBe(false);
  });

  it("keeps the notes when the session is over, and never writes over data it cannot read", async () => {
    const server = createFakeServer();
    const device = await createDevice(server, createClock());
    device.store.create(PAGE, "page", { notes: "a" });
    server.failWith = { status: 401, text: JSON.stringify({ code: 404, data: null }) };
    expect((await device.engine.sync()).status).toBe("needs-login");
    // A page of the hosting, not an answer of the API
    server.failWith = { status: 403, text: "<html>" };
    expect((await device.engine.sync()).status).toBe("offline");
    server.failWith = null;
    Object.assign(server, { data: "{broken", revision: 3 });
    expect((await device.engine.sync()).status).toBe("failed");
    expect([server.data, server.revision, textsOf(device.store)]).toEqual(["{broken", 3, ["a"]]);
  });

  it("changes nothing when the server refuses a write with data which cannot be read", async () => {
    const server = createFakeServer();
    const clock = createClock();
    const [a, b] = [await createDevice(server, clock), await createDevice(server, clock)];
    a.store.create(PAGE, "page", { notes: "one" });
    await a.engine.sync();
    await b.engine.sync();
    const before = a.store.syncState;
    b.store.create(PAGE, "page", { notes: "from b" });
    await b.engine.sync();
    const good = server.data!;
    clock.advance(60);
    a.store.create(PAGE, "page", { notes: "from a" });
    // The server knows that something is there, but it cannot decrypt it
    for (const broken of [null, "", "{}", "[]", "null", "{broken", '{"websites":"x"}', '"text"']) {
      // Found out when reading, or only when writing: the revision changes between the first question and the write
      for (const lastRevision of [server.revision, before.revision!]) {
        const engine = new SyncEngine(createBrokenServer(server, broken, lastRevision), a.account, a.store, { now: clock.now });
        expect([broken, lastRevision, (await engine.sync()).status]).toEqual([broken, lastRevision, "failed"]);
      }
      expect([server.data, server.revision]).toEqual([good, 2]);
      expect(a.store.syncState).toMatchObject({ revision: before.revision, base: before.base, pending: true });
      expect(textsOf(a.store)).toEqual(["from a", "one"]);
    }
    // It works again: nothing of the two devices is lost
    expect((await a.engine.sync()).status).toBe("synced");
    await b.engine.sync();
    expect([textsOf(a.store), textsOf(b.store)]).toEqual([["from a", "from b", "one"], ["from a", "from b", "one"]]);
  });

  it("keeps what it knows of the server until an empty server accepts the notes", async () => {
    const server = createFakeServer();
    const device = await createDevice(server, createClock());
    device.store.create(PAGE, "page", { notes: "one" });
    await device.engine.sync();
    const before = device.store.syncState;
    const real = [server.data, server.revision] as const;
    Object.assign(server, { data: null });
    // "No data", but the write is refused: it was not empty
    server.beforeInsert = () => Object.assign(server, { data: "", revision: real[1] });
    expect((await device.engine.sync()).status).toBe("failed");
    expect(device.store.syncState).toMatchObject({ revision: before.revision, base: before.base });
    expect(server.data).toBe("");
  });

  it("puts back a note which disappeared without being deleted, and never one which was deleted", async () => {
    const server = createFakeServer();
    const clock = createClock();
    const [a, b] = [await createDevice(server, clock), await createDevice(server, clock)];
    for (const notes of ["kept", "lost", "deleted", "deleted long ago"]) a.store.create(PAGE, "page", { notes });
    const remove = (store: NoteStore, text: string) => store.remove(store.list().filter((item) => item.note.notes === text));
    remove(a.store, "deleted long ago");
    await a.engine.sync();
    await b.engine.sync();
    clock.advance(60);
    remove(a.store, "deleted");
    await a.engine.sync();
    expect(textsOf(a.store)).toEqual(["kept", "lost"]);

    // An old client changes a note, drops another one without recording it and brings back the deleted one
    const snapshot: Snapshot = JSON.parse(server.data!);
    const entry = snapshot.websites![PAGE];
    clock.advance(60);
    const deleted = b.store.list().find((item) => item.note.notes === "deleted")!.note;
    const kept = entry["all-notes"]!.find((note) => note.notes === "kept")!;
    entry["all-notes"] = [{ ...kept, notes: "kept, changed", "last-update": a.store.date() }, deleted];
    snapshot["last-update"] = a.store.date();
    Object.assign(server, { data: JSON.stringify(snapshot), revision: server.revision + 1 });
    for (let i = 0; i < 3; i++) {
      clock.advance(60);
      await b.engine.sync();
      await a.engine.sync();
      expect([textsOf(a.store), textsOf(b.store), texts(JSON.parse(server.data!))]).toEqual([["kept, changed", "lost"], ["kept, changed", "lost"], ["kept, changed", "lost"]]);
    }
    expect([a.store.versions(), b.store.versions()]).toEqual([[], []]);
    // Then nobody writes any more
    const { revision } = server;
    await a.engine.sync();
    await b.engine.sync();
    expect(server.revision).toBe(revision);
  });

  it("recognises a note which an old client sends back without its id", async () => {
    const server = createFakeServer();
    const clock = createClock();
    const device = await createDevice(server, clock);
    const note = device.store.create(PAGE, "page", { notes: "call Anna about the boiler on Monday" });
    await device.engine.sync();
    const snapshot: Snapshot = JSON.parse(server.data!);
    clock.advance(60);
    const old = snapshot.websites![PAGE]["all-notes"]![0];
    delete old["note-id"];
    Object.assign(old, { notes: "call Anna about the boiler on Tuesday morning", "last-update": device.store.date() });
    Object.assign(snapshot.websites![PAGE], { "last-update": device.store.date() });
    Object.assign(server, { data: JSON.stringify({ ...snapshot, "last-update": device.store.date() }), revision: server.revision + 1 });
    await device.engine.sync();
    expect(device.store.list().map((item) => [item.id, item.note.notes])).toEqual([[note.id, "call Anna about the boiler on Tuesday morning"]]);
  });

  it("keeps the fields of the add-on it does not use, as the theme of a sticky note", async () => {
    const server = createFakeServer();
    const clock = createClock();
    const [a, b] = [await createDevice(server, clock), await createDevice(server, clock)];
    const item = { "note-id": "x", title: "", notes: "one", "last-update": a.store.date(), "sticky-theme": "lime", sticky: true };
    Object.assign(server, { data: JSON.stringify({ websites: { [PAGE]: { type: 2, domain: "https://example.com", "all-notes": [item] } }, "last-update": a.store.date() }), revision: 1 });
    await a.engine.sync();
    await b.engine.sync();
    clock.advance(60);
    edit(a.store, "one", "two");
    await a.engine.sync();
    await b.engine.sync();
    expect(JSON.parse(server.data!).websites[PAGE]["all-notes"]).toMatchObject([{ notes: "two", "sticky-theme": "lime", sticky: true }]);
    expect(b.store.list()[0].note).toMatchObject({ notes: "two", "sticky-theme": "lime" });
  });

  it("sends everything again when the server has nothing anymore", async () => {
    const server = createFakeServer();
    const a = await createDevice(server, createClock());
    a.store.create(PAGE, "page", { notes: "one" });
    await a.engine.sync();
    a.store.create(PAGE, "page", { notes: "two" });
    await a.engine.sync();
    Object.assign(server, { data: null, revision: 0 });
    expect((await a.engine.sync()).status).toBe("synced");
    expect(textsOf(a.store).sort()).toEqual(["one", "two"]);
    expect(texts(JSON.parse(server.data!))).toEqual(["one", "two"]);
  });

  it("never replaces the settings of the add-on", async () => {
    const server = createFakeServer();
    const clock = createClock();
    const settings = { theme: "dark", "consider-parameters": true };
    server.data = JSON.stringify({ notefox: { version: "5.1" }, settings, websites: {}, "sticky-notes": { coords: { x: "1px" } }, storage: "local", "last-update": "2026-01-01 10:00:00" });
    server.revision = 5;
    const device = await createDevice(server, clock);
    device.store.create(PAGE, "page", { notes: "a" });
    await device.engine.sync();
    expect(JSON.parse(server.data!)).toMatchObject({ settings, storage: "local", "sticky-notes": { coords: { x: "1px" } } });
    // Changed by the add-on while this device changes a note later
    const changed = { ...JSON.parse(server.data!), settings: { ...settings, theme: "light" } };
    Object.assign(server, { data: JSON.stringify(changed), revision: 9 });
    clock.advance(3600);
    device.store.create(PAGE, "page", { notes: "b" });
    await device.engine.sync();
    expect(JSON.parse(server.data!).settings.theme).toBe("light");
    expect(device.store.sharedSettings.theme).toBe("light");
  });

  it("recognises the notes of another account", async () => {
    const server = createFakeServer();
    const device = await createDevice(server, createClock());
    device.store.create(PAGE, "page", { notes: "a" });
    expect(device.engine.hasNotesOfAnotherAccount(SESSION)).toBe(false);
    await device.engine.sync();
    expect(device.engine.hasNotesOfAnotherAccount({ ...SESSION, email: " SARA@example.com" })).toBe(false);
    expect(device.engine.hasNotesOfAnotherAccount({ ...SESSION, email: "other@example.com" })).toBe(true);
    await device.store.clear();
    expect([textsOf(device.store), device.store.syncState.revision]).toEqual([[], null]);
  });
});

describe("together with the add-on 5.1", () => {
  it("both end with the same notes, and then nobody writes anymore", async () => {
    const server = createFakeServer();
    const clock = createClock();
    const device = await createDevice(server, clock);
    const addOn = createAddOn(server, { notefox: { version: "5.1" }, settings: { theme: "dark" }, websites: { [PAGE]: { type: 2, domain: "https://example.com", "all-notes": [{ notes: "old", title: "", "last-update": device.store.date() }] } }, "last-update": device.store.date() });
    addOn.sync();
    await device.engine.sync();
    clock.advance(60);
    // Both add a note to the same page before synchronising: 5.1 alone would keep one address only
    device.store.create(PAGE, "page", { notes: "from the phone" });
    clock.advance(60);
    addOn.local.websites![PAGE]["all-notes"]!.push({ "note-id": "x", notes: "from the add-on", "last-update": device.store.date() });
    addOn.local["last-update"] = device.store.date();
    addOn.sync();
    await device.engine.sync();
    addOn.sync();
    await device.engine.sync();
    const all = ["from the add-on", "from the phone", "old"];
    expect(textsOf(device.store)).toEqual(all);
    expect(texts(addOn.local)).toEqual(all);
    const { revision } = server;
    for (let i = 0; i < 4; i++) {
      addOn.sync();
      await device.engine.sync();
    }
    // The add-on may write once more to put its own "notefox" section, this client never answers to that
    expect(server.revision - revision).toBeLessThanOrEqual(1);
  });

  it("a deletion made here reaches the add-on, and one made there arrives here", async () => {
    const server = createFakeServer();
    const clock = createClock();
    const device = await createDevice(server, clock);
    device.store.create(PAGE, "page", { notes: "a" });
    device.store.create(PAGE, "page", { notes: "b" });
    await device.engine.sync();
    const addOn = createAddOn(server, { notefox: { version: "5.1" }, settings: {}, websites: {}, "last-update": "2026-01-01 10:00:00" });
    addOn.sync();
    expect(texts(addOn.local)).toEqual(["a", "b"]);
    clock.advance(60);
    device.store.remove([device.store.list()[0]]);
    await device.engine.sync();
    addOn.sync();
    expect(texts(addOn.local)).toEqual(["b"]);
    clock.advance(60);
    const [note] = addOn.local.websites![PAGE]["all-notes"]!;
    addOn.local["deleted-notes"] = { ...addOn.local["deleted-notes"], [getDeletedNoteKey(PAGE, note["note-id"]!)]: { version: note["last-update"]!, moves: 0, at: device.store.date() } };
    addOn.local.websites = {};
    addOn.local["last-update"] = device.store.date();
    addOn.sync();
    await device.engine.sync();
    expect(device.store.list()).toEqual([]);
  });

  it("never loses a note, whatever two devices and an add-on do", async () => {
    let seed = 7;
    const random = (max: number) => (seed = (seed * 1103515245 + 12345) % 2147483648) % max;
    for (let round = 0; round < 60; round++) {
      const server = createFakeServer();
      const clock = createClock();
      const devices = [await createDevice(server, clock), await createDevice(server, clock)];
      const addOn = createAddOn(server, { notefox: { version: "5.1" }, settings: {}, websites: {}, "last-update": "2026-01-01 10:00:00" });
      const created = new Set<string>();
      for (let step = 0; step < 25; step++) {
        clock.advance(1 + random(90));
        const device = devices[random(2)];
        const url = ["https://a.com/1", "https://a.com/2"][random(2)];
        const action = random(5);
        if (action <= 1) {
          const name = `n${step}`;
          device.store.create(url, "page", { title: name, notes: name });
          created.add(name);
        } else if (action === 2) {
          const items = device.store.list();
          if (items.length > 0) device.store.update(items[random(items.length)], { notes: `edit ${step}` });
        } else if (action === 3) await device.engine.sync();
        else addOn.sync();
      }
      for (let i = 0; i < 3; i++) {
        for (const device of devices) await device.engine.sync();
        addOn.sync();
      }
      for (const device of devices) await device.engine.sync();
      const titles = devices.map((device) => device.store.list().map((item) => item.note.title).sort());
      expect(titles[0]).toEqual([...created].sort());
      expect(titles[1]).toEqual(titles[0]);
    }
  }, 60_000);
});

it("knows the case the add-on alone does not solve: two devices adding a note to the same page", () => {
  const entry = (...notes: string[]) => ({ [PAGE]: { type: 2, "all-notes": notes.map((text, index) => ({ "note-id": text, notes: text, "last-update": `2026-12-31 10:0${index}:0${text.length}` })) } });
  const merged = mergeSnapshots({ websites: entry("a", "bb"), "last-update": "2026-12-31 10:01:02" }, { websites: entry("a", "ccc"), "last-update": "2026-12-31 10:01:03" })!;
  expect(texts(merged)).toEqual(["a", "ccc"]);
});
