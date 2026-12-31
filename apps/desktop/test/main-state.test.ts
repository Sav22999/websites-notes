import { beforeEach, expect, it } from "vitest";
import { reactive } from "vue";
import type { App } from "../src/app";
import { Service, type SharedState } from "../src/engine/service";
import { createMainState } from "../src/main-state";
import { createTestPlatform } from "./helpers";

let app: App & { engine: Service };
beforeEach(async () => {
  const { platform } = createTestPlatform();
  const state = reactive({}) as SharedState;
  const engine = await Service.start(platform, { onState: (next) => void Object.assign(state, next) });
  app = { platform, notes: engine, engine, state: Object.assign(state, await engine.getState()) };
});

it("opens a new note where it can be seen, from every section", async () => {
  const main = createMainState(app);
  for (const section of ["sites", "settings", "notes", "folders"] as const) {
    main.goTo(section);
    await main.newNote();
    expect([section, main.section.value, main.session.value?.ref.value]).toEqual([section, section === "folders" ? "folders" : "notes", null]);
  }
  main.goTo("notes", { archive: true });
  await main.newNote();
  expect(main.archive.value).toBe(false);
  // From the page of a website the note keeps its place
  main.goTo("sites", { site: "a.example" });
  await main.newNote({ url: "https://a.example", kind: "domain" });
  expect([main.section.value, main.session.value!.place]).toEqual(["notes", { url: "https://a.example", kind: "domain" }]);
});

it("finds the notes with the rules of the terms and with the text which is being written", async () => {
  for (const [title, notes] of [["Vue", "remoto"], ["React", "remoto senior"], ["React", "in sede"], ["Cucina", "remoto"]]) await app.engine.createNote("https://a.example/x", "page", { title, notes });
  app.state.revision++;
  const main = createMainState(app);
  const found = () => main.list.value.map(({ note }) => `${note.title} ${note.notes}`).sort();
  main.filters.terms = [{ text: "vue", mode: "any", where: "all" }, { text: "react", mode: "any", where: "all" }];
  expect(found()).toEqual(["React in sede", "React remoto senior", "Vue remoto"]);
  main.filters.query = "+remoto";
  expect(found()).toEqual(["React remoto senior", "Vue remoto"]);
  main.filters.terms.push({ text: "senior", mode: "not", where: "note" });
  expect(found()).toEqual(["Vue remoto"]);
  main.clearFilters();
  expect([found().length, main.searches.value]).toEqual([4, []]);
});
