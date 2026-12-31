/**
 * The same functions, in the code of the add-on and here, on thousands of random cases.
 * It needs a copy of the add-on:  NOTEFOX_ADDON_DIR=../websites-notes npm test
 */
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { applyImport, detectImportConflicts, ensureNoteIds, formatSnapshotDate, getDeletedNoteKey, getDomainKey, getPageKey, buildSyncBase, mergeSnapshots, mergeTwoNotes, mergeWithBase, normalizeLabelsRegistry, removeNotesFoundIn } from "../src";

const DIR = process.env.NOTEFOX_ADDON_DIR ?? "";
const isAvailable = DIR !== "" && existsSync(join(DIR, "js/definitions.js"));

function loadAddOn(): any {
  const read = (file: string) => readFileSync(join(DIR, "js", file), "utf8");
  const pick = (source: string, names: string[]) => names.map((name) => {
    const match = new RegExp(`^function ${name}\\([\\s\\S]*?^}`, "m").exec(source);
    if (!match) throw new Error(`${name} is not in the add-on anymore`);
    return match[0];
  }).join("\n");
  const definitions = read("definitions.js");
  const is6 = existsSync(join(DIR, "js/note-address.js"));
  const names = Array.from(definitions.matchAll(/^function (\w+)\(/gm), (match) => match[1]);
  const wanted = [...(names.includes("getImportedNoteDate") ? ["getDate"] : []), "migrateEntryToAllNotes", "migrateWebsites", ...names.slice(names.indexOf("generateSecureUUID"))]
    .filter((name) => name !== "resolvePopupTabIndex" && names.includes(name));
  const sync = read("sync-service.js");
  // From 6.0
  const withBase = ["getNoteState", "matchNotesWithoutId", "mergeWithBase", "formatSyncDate"].filter((name) => sync.includes(`function ${name}(`));
  const exported = [
    "mergeSnapshots", "detectImportConflicts", "applyImportWithResolutions", "removeNotesFoundIn", "mergeTwoNotes", "normalizeLabelsRegistry",
    "getDomainUrl", "getPageUrl", ...(withBase.includes("mergeWithBase") ? ["mergeWithBase", "getNoteState"] : []),
  ];
  return new Function("browser", "settings_json", [
    /^const NOTE_FIELDS.*$/m.exec(definitions)?.[0] ?? "", "const IMPORT_SIMILARITY_THRESHOLD = 0.3;",
    pick(definitions, [...new Set(wanted)]), read("note-identity.js"),
    pick(read("background.js"), ["getEntryLastUpdate"]), pick(sync, ["syncDateToTime", "mergeWebsitesDictByRecency", "getSyncNotes", "isSameSyncNote", "compareSyncNotes", "mergeArchives", "reconcileArchive", "mergeLabelsRegistriesForSync", "mergeSnapshots", ...withBase]),
    // The merge writes the date of now
    withBase.length > 0 ? "if (browser.now) getDate = () => browser.now;" : "",
    // Up to 5.1 in the popup, from 6.0 in their own file
    is6 ? "let _domainUrl, _pageUrl, _allPossibleUrls;" : "",
    pick(read(is6 ? "note-address.js" : "script.js"), ["getDomainUrl", "getPageUrl", "getTheProtocol"]),
    `return { ${exported.join(", ")}, is6: ${is6} };`,
  ].join("\n"));
}

describe.skipIf(!isAvailable)("same results as the add-on", { timeout: 60_000 }, () => {
  const load = isAvailable ? loadAddOn() : null;
  let seed = 11;
  // The high part of the number: the last digits of this generator repeat after a few calls
  const random = (max: number) => Math.floor((seed = (seed * 48271) % 2147483647) / 2147483647 * max);
  const pick = <T>(values: T[]) => values[random(values.length)];
  const texts = ["", "milk and bread", "milk, bread and eggs", "<div>call Anna</div><div>at 10</div>", "<b>call Anna</b><br>at 11", "l&#39;altra nota", "日本語のメモ", "x"];
  const date = () => `2026-12-${10 + random(9)} 10:0${random(6)}:00`;
  const note = (): any => ({
    notes: pick(texts), title: pick(["", "", "Shopping", "shopping ", "Work"]), "last-update": date(), "tags-text": pick([[], ["a"], ["A ", "b"]]),
    "tag-folder": pick(["", "Home"]), "tag-colour": pick([undefined, "none", "red"]), ...(random(2) ? { "note-id": "id" + random(5) } : {}), ...(random(4) ? {} : { "move-count": 1 + random(3), "moved-at": date() }),
  });
  const urls = ["**global", "https://a.com", "https://a.com/x", "https://a.com/x/*"];
  const websites = () => Object.fromEntries(urls.filter(() => random(3) > 0).map((url) => [url, { type: 1, domain: "", ...(random(3) ? {} : { "tag-colour": "blue" }), "all-notes": Array.from({ length: 1 + random(3) }, note) }]));
  const copy = (value: any) => JSON.parse(JSON.stringify(value));
  const withoutIds = (value: any) => JSON.parse(JSON.stringify(value), (key, item) => (key === "note-id" && !String(item).startsWith("id") ? "new" : item));

  it("mergeSnapshots", () => {
    const addOn = load({}, {});
    for (let i = 0; i < 3000; i++) {
      const snapshot = () => ({ notefox: { v: random(9) }, settings: { a: random(3) }, websites: websites(), "websites-archive": websites(), "sticky-notes": {}, storage: "local", "last-update": date(), "labels-registry": { tags: [pick(["a", "b"])], folders: [], changes: { tags: { a: { at: date(), deleted: random(2) === 0 } }, folders: {} } } });
      const [a, b] = [snapshot(), snapshot()];
      expect(mergeSnapshots(copy(a), copy(b))).toEqual(addOn.mergeSnapshots(copy(a), copy(b)));
    }
  });

  it.skipIf(!isAvailable || !load({}, {}).mergeWithBase)("mergeWithBase", () => {
    const now = new Date(2026, 11, 20, 12, 0, 0);
    const addOn = load({ now: formatSnapshotDate(now) }, {});
    let puts = 0;
    for (let i = 0; i < 6000; i++) {
      // Three states of the same notes, as the ones of two devices after a synchronisation
      const change = (value: any, isOld: boolean) => {
        const result = copy(value);
        for (const store of [result.websites, result["websites-archive"]]) {
          for (const url of Object.keys(store)) {
            store[url]["all-notes"] = store[url]["all-notes"].flatMap((item: any) => {
              const action = random(8);
              if (action === 0) return [];
              if (action === 1) return [{ ...item, notes: `${item.notes} ${pick(["", "and more", "today"])}`, "last-update": date() }];
              if (action === 2) return [item, note()];
              return [item];
            });
            if (isOld) store[url]["all-notes"].forEach((item: any) => delete item["note-id"]);
          }
        }
        const id = `id${random(5)}`;
        const deleted = random(3) ? {} : { "deleted-notes": { [`${pick(urls)}\n${id}`]: { version: date(), moves: 0, at: date() } } };
        return { ...result, ...deleted, "last-update": date() };
      };
      const start = { notefox: { v: 1 }, settings: { a: 1 }, websites: websites(), "websites-archive": random(2) ? websites() : {}, "sticky-notes": {}, storage: "local", "last-update": date() };
      ensureNoteIds(start.websites);
      ensureNoteIds(start["websites-archive"]);
      const [local, server] = [change(start, false), change(start, random(4) === 0)];
      ensureNoteIds(local.websites);
      ensureNoteIds(local["websites-archive"]);
      const base = random(4) ? buildSyncBase(copy(start)) : null;
      // Every client writes the base in its own way
      const addOnBase = base && Object.fromEntries((["websites", "websites-archive"] as const).flatMap((store) => Object.entries<any>(start[store])
        .flatMap(([url, entry]) => entry["all-notes"].map((item: any) => [getDeletedNoteKey(url, item["note-id"]), addOn.getNoteState(item)]))));
      const mine = mergeWithBase(copy(local), copy(server), base, now);
      expect(mine.snapshot).toEqual(addOn.mergeWithBase(copy(local), copy(server), addOnBase));
      puts += mine.recovered;
    }
    expect(puts).toBeGreaterThan(1000);
  });

  it("import of a backup", () => {
    const addOn = load({}, {});
    for (let i = 0; i < 500; i++) {
      const [existing, imported] = [websites(), websites()];
      const [mine, theirs] = [detectImportConflicts(existing, imported), addOn.detectImportConflicts(existing, imported)];
      expect(mine.conflicts.map((conflict) => conflict.key)).toEqual(theirs.conflicts.map((conflict: any) => conflict.conflictKey));
      expect([mine.newCount, mine.identicalCount, mine.newNotes]).toEqual([theirs.newNotesCount, theirs.identicalCount, theirs.newNotesOnExistingUrls]);
      const choice = pick(["skip", "overwrite", "merge"] as const);
      // Since 6.0 what is imported takes the date of now when it is older than what was there
      const now = formatSnapshotDate(new Date()).slice(0, 10);
      // What is imported is cleaned here (cleanNoteHtml), which writes the same character in another way
      const comparable = (value: any) => JSON.parse(JSON.stringify(withoutIds(value)), (key, item) => (key === "last-update" && (!addOn.is6 || item.startsWith(now)) ? "now" : typeof item === "string" ? item.replaceAll("&#39;", "'") : item));
      expect(comparable(applyImport(existing, imported, new Map(), choice))).toEqual(comparable(addOn.applyImportWithResolutions(existing, imported, new Map(), choice)));
      expect(removeNotesFoundIn(existing, imported)).toEqual(addOn.removeNotesFoundIn(existing, imported));
      const [a, b] = [note(), note()];
      expect(copy(mergeTwoNotes(a, b))).toEqual(copy(addOn.mergeTwoNotes(a, b)));
    }
  });

  it("labels and addresses", () => {
    const registry = { tags: ["B", " a", "", 3, "b"], folders: ["X", "x ", "X"], changes: { tags: { a: { at: "2026-12-01 10:00:00" } }, folders: { x: {} } } };
    expect(normalizeLabelsRegistry(registry)).toEqual(load({}, {}).normalizeLabelsRegistry(registry));
    const addresses = [
      "https://example.com", "https://example.com/", "http://www.example.com/a/b/?x=1&y=2#z", "https://example.com/a#b?c", "http://localhost:3000/a",
      "https://en.wikipedia.org/wiki/File:Fox.jpg", "https://example.com?x=1", "https://example.com/a?u=https://b.com/c#d",
    ];
    for (const address of addresses) {
      for (const sections of [true, false]) {
        for (const parameters of [true, false]) {
          const settings = { "consider-sections": sections, "consider-parameters": parameters };
          // The functions of the add-on remember the first page of the popup in "this"
          const call = (name: string) => load({}, settings)[name].call({}, address);
          expect([getDomainKey(address), getPageKey(address, settings)]).toEqual([call("getDomainUrl"), call("getPageUrl")]);
        }
      }
    }
  });
});
