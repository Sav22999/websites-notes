/** From the image to the note: whatever happens in between, the image is in a note or the user is told why not */
import { getNoteScreenshots } from "@notefox/core";
import { setLocale } from "@notefox/ui";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { App } from "../src/app";
import { Service } from "../src/engine/service";
import { NoteSession } from "../src/note-session";
import { messages } from "../src/notify";
import { addShot, shotSources } from "../src/parts/screenshots";
import { t } from "../src/texts";
import { createTestPlatform } from "./helpers";

const PAGE = "https://www.example.com/a";
const IMAGE = "data:image/jpeg;base64,/9j/4AAQ";
let service: Service;
let app: App;
let steps: string[];
let capture: { isAllowed: () => Promise<boolean>; area: () => Promise<Blob | null>; openSettings: () => Promise<void> };

const shotsOf = (list = service.store.list()) => list.map(({ note }) => getNoteScreenshots(note).length);
const titles = () => messages.map(({ title }) => title);
const newNote = () => NoteSession.draft(app.notes, { url: PAGE, kind: "page" });
async function createNote(title = "Mine") {
  const { url, id } = await app.notes.createNote(PAGE, "page", { title });
  return (await NoteSession.open(app.notes, { url, id }))!;
}

beforeAll(() => {
  setLocale("en");
  // jsdom cannot draw
  vi.stubGlobal("createImageBitmap", async () => ({ width: 2880, height: 1800 }));
  vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue({ drawImage: () => undefined } as never);
  vi.spyOn(HTMLCanvasElement.prototype, "toDataURL").mockReturnValue(IMAGE);
});
beforeEach(async () => {
  steps = [];
  capture = { isAllowed: async () => true, area: async () => { steps.push("area"); return new Blob(["x"], { type: "image/png" }); }, openSettings: async () => undefined };
  const { platform } = createTestPlatform();
  Object.assign(platform, { capture });
  Object.assign(platform.window, { hide: async () => void steps.push("hide"), focus: async () => void steps.push("focus") });
  service = await Service.start(platform, { onState: () => undefined });
  app = { platform, notes: service, engine: service, state: {} as App["state"] };
  vi.spyOn(console, "error").mockImplementation(() => undefined);
});
afterEach(() => { messages.splice(0); });

describe("an area of the screen", () => {
  it("goes in the note, which shows it at once", async () => {
    const session = await createNote();
    expect(await addShot(app, session, "area")).toBe("attached");
    expect(steps).toEqual(["hide", "area", "focus"]);
    const [shot] = getNoteScreenshots(session.note.value);
    expect(shot).toMatchObject({ kind: "area", mime: "image/jpeg" });
    expect(await service.loadScreenshot(shot.id)).toBe(IMAGE);
  });

  it("makes the note when it is a new one", async () => {
    const session = newNote();
    expect(await addShot(app, session, "area")).toBe("attached");
    expect(shotsOf()).toEqual([1]);
    expect(getNoteScreenshots(session.note.value)).toHaveLength(1);
  });

  it("does not hide the window without the permission", async () => {
    capture.isAllowed = async () => false;
    expect(await addShot(app, await createNote(), "area")).toBe("not-allowed");
    expect(steps).toEqual([]);
  });

  it("says nothing after Esc, and leaves no empty note", async () => {
    capture.area = async () => null;
    expect(await addShot(app, newNote(), "area")).toBe("nothing");
    expect([titles(), shotsOf(), steps]).toEqual([[], [], ["hide", "focus"]]);
  });

  it("shows the window again and says it when the capture fails", async () => {
    capture.area = async () => { throw new Error("could not create image from rect"); };
    expect(await addShot(app, await createNote(), "area")).toBe("nothing");
    expect([titles(), steps]).toEqual([[t("shots.failed")], ["hide", "focus"]]);
  });

  it("is not lost when the note is deleted in the meantime", async () => {
    const session = await createNote();
    const { area } = capture;
    capture.area = async () => { await app.notes.removeNotes([session.ref.value!]); return area(); };
    await addShot(app, session, "area");
    expect(titles()).toEqual([t("shots.newNote")]);
    expect(service.store.list().map(({ url }) => url)).toEqual([PAGE]);
    expect(shotsOf()).toEqual([1]);
  });

  it("is not lost when another note is opened in the meantime", async () => {
    for (const session of [newNote(), await createNote("")]) {
      const { area } = capture;
      capture.area = async () => { await session.close(); return area(); };
      await addShot(app, session, "area");
    }
    expect(shotsOf()).toEqual([1, 1]);
  });

  it("is refused before the capture when the note is full", async () => {
    const session = await createNote();
    for (let i = 0; i < 20; i++) await addShot(app, session, "area");
    steps = [];
    expect(await addShot(app, session, "area")).toBe("nothing");
    expect([titles(), steps, shotsOf()]).toEqual([[t("shots.tooMany")], [], [20]]);
  });

  it("says it when the image cannot be written", async () => {
    app.notes = { ...app.notes, createNote: service.createNote.bind(service), getNote: service.getNote.bind(service), updateNote: service.updateNote.bind(service), attachImage: async () => { throw new Error("disk full"); } };
    expect(await addShot(app, newNote(), "area")).toBe("nothing");
    expect(titles()).toEqual([t("shots.notSaved")]);
  });

  it("is not offered where the system cannot do it", () => {
    expect(shotSources(app).map(({ id }) => id)).toEqual(["area", "file", "paste"]);
    app.platform.capture = undefined;
    expect(shotSources(app).map(({ id }) => id)).toEqual(["file", "paste"]);
  });
});
