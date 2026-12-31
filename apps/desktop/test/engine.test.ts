import { describe, expect, it, vi } from "vitest";
import { buildMacMenu, commandForKey, showShortcut } from "../src/commands";
import { isWriting } from "../src/composables";
import { completeAddress, toPlace } from "../src/engine/place";
import { SyncScheduler } from "../src/engine/scheduler";
import { Service, type SharedState } from "../src/engine/service";
import { readSettings } from "../src/engine/settings";
import { keepOnScreen, placeSticky, placeTab, readStickies, windowLabel } from "../src/engine/stickies";
import { NoteSession } from "../src/note-session";
import { createTestPlatform } from "./helpers";

async function start(platform = createTestPlatform()) {
  const states: Partial<SharedState>[] = [];
  const service = await Service.start(platform.platform, { onState: (state) => states.push(state) });
  return { ...platform, service, states };
}

describe("note session", () => {
  it("creates the note only when something is written, and keeps the same session", async () => {
    const { service } = await start();
    const session = NoteSession.draft(service);
    await session.change({ "tag-colour": "red" });
    expect(service.store.list()).toHaveLength(0);
    const { id } = session;
    await session.change({ notes: "ciao" });
    expect(session.id).toBe(id);
    expect(service.store.list().map(({ note }) => [note.notes, note["tag-colour"]])).toEqual([["ciao", "red"]]);
    await session.change({ title: "Titolo" });
    expect(service.store.list()).toHaveLength(1);
    expect(service.store.list()[0].note.title).toBe("Titolo");
  });

  it("does not create two notes when it is saved twice at the same time", async () => {
    const { service } = await start();
    const session = NoteSession.draft(service);
    session.type({ notes: "a" });
    const first = session.save();
    session.type({ notes: "ab" });
    await Promise.all([first, session.save()]);
    expect(service.store.list().map(({ note }) => note.notes)).toEqual(["ab"]);
  });

  it("removes the note left empty and sees the one deleted elsewhere", async () => {
    const { service } = await start();
    const item = service.store.create("**global", "global", { notes: "testo" });
    const session = (await NoteSession.open(service, item))!;
    await session.change({ notes: "" });
    await session.close();
    expect(service.store.list()).toHaveLength(0);
    await session.reload();
    expect(session.missing.value).toBe(true);
    expect(await NoteSession.open(service, item)).toBeNull();
  });

  it("keeps what is being written when the note changes outside", async () => {
    const { service } = await start();
    const item = service.store.create("**global", "global", { title: "A", notes: "testo" });
    const session = (await NoteSession.open(service, item))!;
    session.type({ notes: "testo nuovo" });
    service.store.update(item, { title: "B" });
    await session.reload();
    expect(session.note.value).toMatchObject({ title: "B", notes: "testo nuovo" });
    await session.save();
    expect(service.store.get(item)!.note).toMatchObject({ title: "B", notes: "testo nuovo" });
  });
});

describe("sticky notes of the desktop", () => {
  it("opens, remembers and closes them with their note", async () => {
    const { service, windows, platform } = await start();
    const item = service.store.create("https://example.com", "domain", { notes: "testo" });
    await service.openSticky(item);
    expect(windows.get(windowLabel("sticky", item))).toMatchObject({ kind: "sticky", bare: true, onTop: true });
    await service.updateSticky(item, { theme: "cyan", rect: { x: 5, y: 60, width: 300, height: 200 } });
    // The note of the web page is not touched: that field belongs to the extension
    expect(service.store.get(item)!.note.sticky).toBe(false);

    windows.clear();
    await service.flush();
    const again = await Service.start(platform, { onState: () => undefined, closeTime: 10 });
    await again.reopenStickies({ x: 0, y: 25, width: 1440, height: 800 });
    expect(windows.get(windowLabel("sticky", item))!.rect).toEqual({ x: 5, y: 60, width: 300, height: 200 });
    again.store.remove([item]);
    expect(await again.getSticky(item)).toBeNull();
    await vi.waitFor(() => expect(windows.size).toBe(0));
  });

  it("follows the note to another address", async () => {
    const { service, windows } = await start();
    const item = service.store.create("https://example.com", "domain", { notes: "testo" });
    await service.openSticky(item);
    await service.updateSticky(item, { theme: "pink" });
    const moved = (await service.changePlace(item, "https://example.org/a", "page"))!;
    expect(Array.from(windows.keys())).toEqual([windowLabel("sticky", moved)]);
    expect((await service.getSticky(moved))!.theme).toBe("pink");
  });

  it("reduces many notes without covering any tab", async () => {
    const { service } = await start();
    const area = { x: 0, y: 25, width: 1440, height: 800 };
    const items = Array.from({ length: 9 }, (_, index) => service.store.create("**global", "global", { notes: `nota ${index}` }));
    for (const item of items) await service.openSticky(item);
    // All together, as at the start of the app, with the places of the tabs of the previous version: 42 px high
    for (const [index, item] of items.entries()) await service.updateSticky(item, { minimized: true, tab: { y: 100 + index * 50, side: "right" } });
    const rects = (await Promise.all(items.map((item) => service.reduceSticky(item, area)))).map((rect) => rect!);
    for (const [index, a] of rects.entries()) {
      expect(a.y).toBeGreaterThanOrEqual(25);
      expect(a.y + a.height).toBeLessThanOrEqual(825);
      for (const b of rects.slice(index + 1)) expect(a.x !== b.x || Math.abs(a.y - b.y) >= 96).toBe(true);
    }
    // Seven on one edge, the others on the opposite one
    expect(rects.filter((rect) => rect.x === 0).length).toBeGreaterThan(0);
    // The place chosen by hand is kept, when it is free
    await service.updateSticky(items[0], { minimized: false });
    await service.closeSticky(items[1]);
    expect(await service.reduceSticky(items[0], area, { y: 700, side: "left" })).toMatchObject({ x: 0, width: 44, height: 96 });
  });

  it("stays inside the screen", () => {
    const area = { x: 0, y: 25, width: 1000, height: 700 };
    expect(keepOnScreen({ x: 2400, y: -300, width: 300, height: 200 }, area)).toEqual({ x: 700, y: 25, width: 300, height: 200 });
    expect(keepOnScreen({ x: 0, y: 0, width: 5000, height: 10 }, area)).toEqual({ x: 0, y: 25, width: 1000, height: 120 });
    const first = placeSticky([], area);
    const second = placeSticky([first], area);
    expect(second).not.toEqual(first);
    expect(placeTab({ x: 650, y: 690, width: 300, height: 200 }, area, null)).toEqual({ side: "right", x: 956, y: 629, width: 44, height: 96 });
    expect(placeTab({ x: 10, y: 100, width: 300, height: 200 }, area, null)).toMatchObject({ side: "left", x: 0, y: 100 });
    expect(readStickies('[{"url":"a","id":"b"},{"url":"a","id":"b","rect":{"x":1,"y":2,"width":3,"height":4},"theme":"no","opacity":9}]'))
      .toEqual([{ url: "a", id: "b", rect: { x: 1, y: 2, width: 3, height: 4 }, theme: "yellow", opacity: 1, onTop: true, minimized: false, tab: null }]);
    expect(readStickies("{broken")).toEqual([]);
  });
});

describe("export", () => {
  it("saves only the chosen notes with their labels, without the deletions", async () => {
    const { service, saved } = await start();
    const kept = service.store.create("https://a.it", "domain", { notes: "uno", "tags-text": ["x"], "tag-folder": "Casa" });
    service.store.create("https://b.it", "domain", { notes: "due", "tags-text": ["y"], "tag-folder": "Lavoro" });
    await service.exportNotes([kept.key]);
    const backup = JSON.parse(saved[0].text);
    expect(saved[0].name).toMatch(/^notefox-\d{4}-\d\d-\d\d\.json$/);
    expect(Object.keys(backup.websites)).toEqual(["https://a.it"]);
    expect(backup["labels-registry"]).toMatchObject({ tags: ["x"], folders: ["Casa"] });
    expect(backup["deleted-notes"]).toBeUndefined();
  });

  it("imports a backup made by the app itself", async () => {
    const first = await start();
    first.service.store.create("https://a.it", "domain", { title: "T", notes: "uno" });
    const text = await first.service.buildBackup(null);
    const second = await start();
    expect(second.service.readImport("file.json", text)).toMatchObject({ count: 1, plan: { newCount: 1 } });
    expect(await second.service.applyImport(new Map(), "skip")).toMatchObject({ imported: 1 });
    expect(second.service.store.list()[0].note.title).toBe("T");
    expect(second.service.readImport("x.json", "{}").plan).toBeNull();
  });
});

describe("two versions of a note", () => {
  it("is asked once for each version and can join them", async () => {
    const platform = createTestPlatform();
    const first = await start(platform);
    const item = first.service.store.create("**global", "global", { notes: "uno" });
    first.service.store.applySync({ versions: [{ url: item.url, id: item.id, at: first.service.store.date(), reason: "conflict", origin: "this-device", note: { ...item.note, notes: "due" } }] });
    const [version] = first.service.listConflicts();
    await first.service.solveConflict(version, "merge");
    expect(first.service.store.get(item)!.note.notes).toContain("uno");
    expect(first.service.store.get(item)!.note.notes).toContain("due");
    expect(first.service.listConflicts()).toHaveLength(0);
    // The version is still there for its 30 days, but it is not asked again after a restart
    await first.service.flush();
    const again = await start(platform);
    expect(again.service.store.versions()).toHaveLength(1);
    expect(again.service.state.conflicts).toBe(0);
  });
});

describe("when to synchronise", () => {
  it("waits after an error and goes back to normal", async () => {
    const delays: number[] = [];
    let task: () => void = () => undefined;
    const status = { value: "offline" };
    const sync = vi.fn(async () => ({ status: status.value, code: null, lastSync: null }) as never);
    const scheduler = new SyncScheduler({ sync, isSignedIn: () => true, setTimer: (run, delay) => { task = run; delays.push(delay); return delays.length; }, clearTimer: () => undefined }, () => 0);
    await scheduler.runNow();
    await scheduler.runNow();
    scheduler.changed();
    expect(delays).toEqual([15_000, 30_000]);
    status.value = "synced";
    task();
    await vi.waitFor(() => expect(delays.at(-1)).toBe(300_000));
    scheduler.changed();
    expect(delays.at(-1)).toBe(2500);
    status.value = "needs-login";
    const before = delays.length;
    await scheduler.runNow();
    expect(delays).toHaveLength(before);
  });

  it("does nothing without an account", async () => {
    const sync = vi.fn();
    const scheduler = new SyncScheduler({ sync, isSignedIn: () => false });
    scheduler.changed();
    await scheduler.runNow();
    expect(sync).not.toHaveBeenCalled();
  });
});

describe("addresses, settings and shortcuts", () => {
  it("completes an address and refuses what is not one", () => {
    expect(completeAddress(" notefox.eu/help ")).toBe("https://notefox.eu/help");
    expect(completeAddress("http://localhost/a")).toBe("http://localhost/a");
    for (const text of ["", "ciao", "due parole.it", "javascript:alert(1)", "file:///etc/passwd", "ftp://a.it"]) expect(completeAddress(text)).toBeNull();
    expect(toPlace("page", "https://a.it/b?c=1#d")).toEqual({ url: "https://a.it/b", kind: "page" });
    expect(toPlace("page", "https://a.it/b?c=1#d", { "consider-parameters": true })!.url).toBe("https://a.it/b?c=1");
    expect(toPlace("domain", "a.it/b/c")).toEqual({ url: "https://a.it", kind: "domain" });
    expect(toPlace("global", "")).toEqual({ url: "**global", kind: "global" });
  });

  it("reads the settings also when they are damaged", () => {
    expect(readSettings("{no")).toMatchObject({ theme: "auto", tray: true, trayIcon: "auto" });
    expect([readSettings('{"trayIcon":"green"}').trayIcon, readSettings('{"trayIcon":"red"}').trayIcon]).toEqual(["green", "auto"]);
    expect([readSettings("{}").hiddenFormats, readSettings('{"hiddenFormats":["code","later","color"]}').hiddenFormats, readSettings('{"hiddenFormats":{}}').hiddenFormats]).toEqual([[], ["color", "code"], []]);
    expect(readSettings('{"theme":"blue-dark","textSize":7,"tray":"yes","stickyOpacity":0}')).toMatchObject({ theme: "blue-dark", textSize: 1, tray: true, stickyOpacity: 0.2 });
  });

  it("shows and recognises the shortcuts of each system", () => {
    expect(showShortcut("Alt+CommandOrControl+N", "mac")).toBe("⌥⌘N");
    expect(showShortcut("Alt+CommandOrControl+N", "windows")).toBe("Ctrl+Alt+N");
    const key = (init: KeyboardEventInit) => new KeyboardEvent("keydown", init);
    expect(commandForKey(key({ key: "n", metaKey: true }), "mac")).toBe("new-note");
    expect(commandForKey(key({ key: "N", ctrlKey: true, shiftKey: true }), "linux")).toBe("new-sticky");
    expect(commandForKey(key({ key: "n", ctrlKey: true }), "mac")).toBeNull();
    expect(commandForKey(key({ key: "i", ctrlKey: true }), "windows")).toBeNull();
    expect(commandForKey(key({ key: "/", ctrlKey: true, shiftKey: true }), "windows")).toBe("shortcuts");
  });

  it("does not take a note away with the keys which delete a word or a line", () => {
    document.body.innerHTML = '<button></button><input><div contenteditable="true"><b>testo</b></div>';
    expect(["button", "input", "b"].map((name) => isWriting(document.querySelector(name)))).toEqual([false, true, true]);
    expect(isWriting(null)).toBe(false);
    const items = buildMacMenu().flatMap((group) => ("items" in group && group.items) || []) as { id?: string; accelerator?: string }[];
    expect(items.find(({ id }) => id === "delete")).toMatchObject({ accelerator: undefined });
    expect(items.find(({ id }) => id === "archive")?.accelerator).toBe("CmdOrCtrl+Shift+A");
  });
});
