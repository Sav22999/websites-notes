import { describe, expect, it } from "vitest";
import {
  MESSAGES_INTERVAL, NoteStore, ServerMessages, chooseMessages, compareVersions, createApi, createMemoryStore, type HttpRequest, type MessageReader,
} from "../src";

const NOW = Date.parse("2027-01-05T12:00:00Z");
const READER: MessageReader = { product: "mobile", system: "ios", version: "6.0", language: "it-IT", hasAccount: false };
const message = (changes: Record<string, unknown> = {}) => ({
  id: 12, kind: "news", products: [], systems: [], languages: [], account: "all", "version-min": null, "version-max": null, start: null, end: null, url: null,
  texts: { en: { title: "News", text: "Text", button: "" }, it: { title: "Novità", text: "Testo", button: "" } }, ...changes,
});
const isShown = (changes: Record<string, unknown>, reader: Partial<MessageReader> = {}) => chooseMessages([message(changes)], { ...READER, ...reader }, new Set(), NOW).length === 1;

describe("which messages are for this person", () => {
  it("looks at product, system, language and account", () => {
    expect(isShown({})).toBe(true);
    expect([isShown({ products: ["desktop", "mobile"] }), isShown({ products: ["desktop"] })]).toEqual([true, false]);
    expect([isShown({ systems: ["ios"] }), isShown({ systems: ["android"] }), isShown({ systems: ["ios"] }, { system: null })]).toEqual([true, false, false]);
    expect([isShown({ languages: ["IT"] }), isShown({ languages: ["en"] }), isShown({ languages: ["it-IT"] }), isShown({ languages: ["it-CH"] })]).toEqual([true, false, true, false]);
    expect([isShown({ account: "with" }), isShown({ account: "without" }), isShown({ account: "with" }, { hasAccount: true }), isShown({ account: "without" }, { hasAccount: true })])
      .toEqual([false, true, true, false]);
  });

  it("compares the versions by their numbers", () => {
    expect([compareVersions("6.10", "6.9") > 0, compareVersions("6.0", "6.0.0"), compareVersions("6", "6.0.1") < 0, compareVersions("5.9.9", "6") < 0]).toEqual([true, 0, true, true]);
    expect([isShown({ "version-min": "6.0", "version-max": "6.0.0" }), isShown({ "version-min": "6.0.1" }), isShown({ "version-max": "5.9" }), isShown({ "version-min": "6.9" }, { version: "6.10" })])
      .toEqual([true, false, false, true]);
  });

  it("follows the dates, both included", () => {
    expect([isShown({ start: "2027-01-05T12:00:00Z", end: "2027-01-05T12:00:00Z" }), isShown({ start: "2027-01-05T12:00:01Z" }), isShown({ end: "2027-01-05T11:59:59Z" })]).toEqual([true, false, false]);
  });

  it("skips what it does not know", () => {
    for (const changes of [
      { kind: "party" }, { account: "maybe" }, { region: ["eu"] }, { products: "mobile" }, { "version-min": "six" }, { start: "soon" }, { id: "12" }, { texts: null },
      { texts: { en: { title: "News", text: "Text", button: "", html: "<b>" } } }, { texts: { en: { title: 1, text: "" } } }, { texts: { de: { title: "Nur deutsch", text: "", button: "" } } },
    ]) expect(isShown(changes), JSON.stringify(changes)).toBe(false);
    expect(chooseMessages([null, 3, "x", [], message()], READER, new Set(), NOW)).toHaveLength(1);
  });

  it("reads the text in the language of the interface, then without the region, then in English", () => {
    const texts = { en: { title: "en", text: "" }, pt: { title: "pt", text: "" }, "pt-BR": { title: "br", text: "" }, fr: { title: " ", text: "" } };
    const read = (language: string) => chooseMessages([message({ texts })], { ...READER, language }, new Set(), NOW)[0].title;
    expect(["pt-BR", "pt-PT", "pt_br", "fr", "de"].map(read)).toEqual(["br", "pt", "br", "en", "en"]);
  });

  it("opens only an https address", () => {
    const link = (url: unknown) => chooseMessages([message({ url, texts: { en: { title: "a", text: "b", button: " Go " } } })], READER, new Set(), NOW)[0].link;
    expect(link("https://www.notefox.eu/help/")).toEqual({ url: "https://www.notefox.eu/help/", label: "Go" });
    expect([link("http://www.notefox.eu/"), link("javascript:alert(1)"), link("/help"), link(null)]).toEqual([null, null, null, null]);
  });

  it("shows the warnings first, then the newest", () => {
    const list = [message({ id: 1, start: "2027-01-01T00:00:00Z" }), message({ id: 2, start: "2027-01-03T00:00:00Z" }), message({ id: 3, kind: "warning" }), message({ id: 4 }), message({ id: 5 })];
    expect(chooseMessages(list, READER, new Set([4]), NOW).map(({ id }) => id)).toEqual([3, 2, 1, 5]);
  });
});

describe("the list of the messages", () => {
  function create() {
    const server = { requests: [] as HttpRequest[], messages: [message()] as unknown[], isOffline: false, status: 200 };
    const clock = { now: NOW };
    const kv = createMemoryStore();
    const api = createApi(async (request) => {
      if (server.isOffline) throw new Error("offline");
      server.requests.push(request);
      return { status: server.status, text: server.status === 200 ? JSON.stringify({ status: "Successful", code: 200, data: { messages: server.messages } }) : "<html>" };
    });
    return { server, clock, kv, open: () => new ServerMessages(api, kv, () => clock.now) };
  }

  it("is asked at most every six hours, also after closing the app, and says nothing about the person", async () => {
    const { server, clock, open } = create();
    const box = open();
    await Promise.all([box.refresh(), box.refresh()]);
    expect(server.requests).toEqual([{
      url: "https://www.notefox.eu/api/v2/messages/", method: "POST", body: "{}", headers: { "Content-Type": "application/json", "User-Agent": "Notefox", "Accept-Language": "*" },
    }]);
    expect(box.choose(READER)).toEqual({ notice: { id: 12, kind: "news", title: "Novità", text: "Testo", link: null }, important: null });
    clock.now += MESSAGES_INTERVAL - 1;
    const again = open();
    await again.refresh();
    expect([server.requests.length, again.choose(READER).notice?.id]).toEqual([1, 12]);
    clock.now += 1;
    server.messages = [];
    await again.refresh();
    expect([server.requests.length, again.choose(READER).notice]).toEqual([2, null]);
    // The clock was years ahead
    clock.now -= 10 * MESSAGES_INTERVAL;
    await again.refresh();
    expect(server.requests).toHaveLength(3);
  });

  it("keeps the last list without the network or with an error, and says nothing", async () => {
    const { server, clock, open } = create();
    const box = open();
    await box.refresh();
    clock.now += MESSAGES_INTERVAL;
    server.isOffline = true;
    await box.refresh();
    expect(box.choose(READER).notice?.id).toBe(12);
    clock.now += 11 * 60 * 1000;
    server.isOffline = false;
    server.status = 503;
    await box.refresh();
    expect([server.requests.length, box.choose(READER).notice?.id]).toEqual([2, 12]);
    await box.refresh();
    expect(server.requests).toHaveLength(2);
  });

  it("never shows again what was closed, and does not take it out of the device", async () => {
    const { server, clock, kv, open } = create();
    server.messages = [message(), message({ id: 13, kind: "important" }), message({ id: 14, kind: "important", start: "2027-01-02T00:00:00Z" })];
    const box = open();
    await box.refresh();
    expect(box.choose(READER).important?.id).toBe(14);
    await Promise.all([box.close(14), box.close(12)]);
    clock.now += MESSAGES_INTERVAL;
    const again = open();
    await again.refresh();
    expect(again.choose(READER)).toMatchObject({ notice: null, important: { id: 13 } });
    const store = await NoteStore.open(kv);
    store.create("https://example.com", "domain", { notes: "Nota" });
    expect(JSON.stringify([store.buildSnapshot(), store.list()])).not.toContain("server-messages");
  });

  it("starts also with data which cannot be read", async () => {
    const { kv, open } = create();
    await kv.write({ "server-messages": "{", "server-messages-closed": "null" });
    const box = open();
    await box.refresh();
    expect(box.choose(READER).notice?.id).toBe(12);
  });
});
