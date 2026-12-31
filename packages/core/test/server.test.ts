/**
 * Account and synchronisation with the real code of the server, on a local copy with an empty database.
 * The copy writes its emails in a folder instead of sending them:
 *   NOTEFOX_TEST_API=http://127.0.0.1:8791/api/v2 NOTEFOX_TEST_OUTBOX=<folder> npm test
 */
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { beforeAll, describe, expect, it } from "vitest";
import {
  Account, NoteStore, ScreenshotStore, SyncEngine, createApi, createMemorySecrets, createMemoryStore, ensureNoteIds, formatSnapshotDate, getNoteScreenshots,
  mergeSnapshots, parseSnapshotDate, type Snapshot, type SyncReport, type Transport,
} from "../src";
import { textsOf } from "./helpers";

const URL = process.env.NOTEFOX_TEST_API ?? "";
const OUTBOX = process.env.NOTEFOX_TEST_OUTBOX ?? "";
// Never the real server
const isAvailable = /^http:\/\/(127\.0\.0\.1|localhost)[:/]/.test(URL) && OUTBOX !== "";

const PAGE = "https://example.com/a";
const PASSWORD = "Fake-password-1";
const PIXEL = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==";

const network = { isOffline: false };
const transport: Transport = async ({ url, method, headers, body }) => {
  if (network.isOffline) throw new Error("offline");
  const response = await fetch(url, { method, headers, body });
  return { status: response.status, text: await response.text() };
};
const api = createApi(transport, URL);

/** The last code sent to this address */
function readCode(email: string): string {
  const mails = readdirSync(OUTBOX).sort().map((file) => readFileSync(join(OUTBOX, file), "utf8")).filter((text) => text.startsWith(email + "\n"));
  const codes = mails.flatMap((text) => text.split("\n").slice(2).join("\n").match(/\b[2-9A-HJ-NP-Z]{6}\b/g) ?? []);
  return codes[codes.length - 1] ?? "";
}

async function createDevice() {
  const kv = createMemoryStore();
  const store = await NoteStore.open(kv);
  const account = new Account(api, createMemorySecrets(), "app");
  const screenshots = new ScreenshotStore(kv, store, api, account);
  const reports: SyncReport[] = [];
  const engine = new SyncEngine(api, account, store, { afterNotes: () => screenshots.sync(), onReport: (report) => reports.push(report) });
  return { store, account, screenshots, engine, reports };
}
type Device = Awaited<ReturnType<typeof createDevice>>;

let count = 0;
async function createAccount(): Promise<string> {
  const email = `test-${Date.now()}-${count++}@example.com`;
  const { account } = await createDevice();
  expect(await account.signUp("Tèst 🦊", email, PASSWORD)).toMatchObject({ code: 200 });
  expect((await account.confirmSignUp(email, PASSWORD, "WWWWWW")).code).not.toBe(200);
  expect(await account.confirmSignUp(email, PASSWORD, readCode(email))).toMatchObject({ code: 200 });
  return email;
}

async function signIn(email: string, password = PASSWORD): Promise<Device> {
  const device = await createDevice();
  let answer = await device.account.signIn(email, password);
  if (answer.step === "code") answer = await device.account.confirmSignIn(answer.loginId, email, password, readCode(email).toLowerCase());
  expect(answer.step).toBe("signed-in");
  return device;
}

describe.skipIf(!isAvailable)("with the code of the server", { timeout: 120_000 }, () => {
  let email = "";
  beforeAll(async () => {
    email = await createAccount();
  }, 120_000);

  it("signs in, also with a wrong password before", async () => {
    const device = await createDevice();
    expect(await device.account.signIn(email, "Wrong-password-1")).toMatchObject({ step: "error", code: 410 });
    const { account } = await signIn(email);
    expect(account.session).toMatchObject({ username: "Tèst 🦊", email });
    const current = (await account.listSessions())!.find((session) => session.current)!;
    expect(Math.abs(Date.now() - parseSnapshotDate(current.since))).toBeLessThan(60_000);
  });

  it("synchronises two devices, offline too, and keeps both texts of a note changed twice", async () => {
    const [a, b] = [await signIn(email), await signIn(email)];
    const item = a.store.create(PAGE, "page", { notes: "one <b>bold</b> 🦊", title: "Title", "tag-colour": "red", "tags-text": ["work"] });
    expect((await a.engine.sync()).status).toBe("synced");
    expect((await b.engine.sync()).status).toBe("synced");
    expect(b.store.list()).toEqual(a.store.list());

    network.isOffline = true;
    a.store.update(item, { notes: "changed on a" });
    b.store.update(b.store.list()[0], { notes: "changed on b" });
    b.store.create(PAGE, "page", { notes: "written offline" });
    expect((await a.engine.sync()).status).toBe("offline");
    expect(b.store.countPending()).toBe(2);
    network.isOffline = false;
    await Promise.all([a.engine.sync(), b.engine.sync()]);
    await a.engine.sync();
    await b.engine.sync();
    expect(textsOf(a.store)).toEqual(textsOf(b.store));
    expect(textsOf(a.store)).toHaveLength(2);
    const both = [...textsOf(a.store), ...a.store.versions().map((version) => version.note.notes), ...b.store.versions().map((version) => version.note.notes)];
    expect(both).toEqual(expect.arrayContaining(["changed on a", "changed on b", "written offline"]));

    // A deletion arrives too
    a.store.remove(a.store.list());
    await a.engine.sync();
    await b.engine.sync();
    expect(b.store.list()).toEqual([]);
  });

  it("shares the notes with the add-on 5.1, in both directions", async () => {
    const other = await createAccount();
    const phone = await signIn(other);
    const browser = await signIn(other);
    const credentials = { "login-id": browser.account.session!.loginId, token: browser.account.session!.token, service: "notefox" };
    const now = () => formatSnapshotDate(new Date());
    const addOn = {
      local: {
        notefox: { version: "5.1" }, settings: { "open-default": "page" }, "sticky-notes": {}, storage: "local", "last-update": now(),
        websites: { [PAGE]: { type: 1, domain: "https://example.com", "all-notes": [{ notes: "from the add-on", title: "", "last-update": now(), "tags-text": ["shopping"] }] } },
      } as any as Snapshot,
      revision: 0,
      async sync() {
        ensureNoteIds(addOn.local.websites);
        const { code, data } = await api.call("data/get", credentials);
        if (code === 200) addOn.local = JSON.parse(JSON.stringify(mergeSnapshots(addOn.local, JSON.parse(data.data))));
        const answer = await api.call("data/insert", { ...credentials, data: JSON.stringify(addOn.local), "updated-locally": now(), "base-revision": code === 200 ? data.revision : 0 });
        expect(answer.code).toBe(200);
      },
    };
    await addOn.sync();
    phone.store.create("https://notefox.eu/help", "page", { notes: "from the phone" });
    expect((await phone.engine.sync()).status).toBe("synced");
    expect(textsOf(phone.store)).toEqual(["from the add-on", "from the phone"]);
    await addOn.sync();
    expect(addOn.local.websites["https://notefox.eu/help"]["all-notes"][0].notes).toBe("from the phone");
    expect((addOn.local.settings as any)["open-default"]).toBe("page");

    // Changed on the phone, then in the browser
    await new Promise((resolve) => setTimeout(resolve, 1100));
    phone.store.update(phone.store.list().find(({ note }) => note.notes === "from the add-on")!, { notes: "changed on the phone" });
    await phone.engine.sync();
    await addOn.sync();
    expect(addOn.local.websites[PAGE]["all-notes"].map((note) => note.notes)).toEqual(["changed on the phone"]);
  });

  it("sends the screenshots and receives them", async () => {
    const [a, b] = [await signIn(email), await signIn(email)];
    const item = a.store.create(PAGE, "page", { notes: "with an image" });
    expect(await a.screenshots.attach(item, { data: PIXEL, mime: "image/png", w: 1, h: 1 })).toBe("attached");
    await a.engine.sync();
    await b.engine.sync();
    const received = b.store.list().find(({ note }) => note.notes === "with an image")!;
    const [screenshot] = getNoteScreenshots(received.note);
    expect(await b.screenshots.load(screenshot.id)).toBe(PIXEL);
    expect((await b.account.getScreenshotSpace())!.used).toBeGreaterThan(0);
  });

  it("closes the other sessions when the password changes, and the notes stay", async () => {
    const other = await createAccount();
    const [a, b] = [await signIn(other), await signIn(other)];
    a.store.create(PAGE, "page", { notes: "still here" });
    await a.engine.sync();
    await b.engine.sync();
    expect((await a.account.requestPasswordChange(PASSWORD, "Fake-password-2")).code).toBe(200);
    expect((await a.account.confirmPasswordChange(PASSWORD, "Fake-password-2", readCode(other))).code).toBe(200);
    expect((await a.engine.sync()).status).toBe("synced");
    expect((await b.engine.sync()).status).toBe("needs-login");
    expect(textsOf(b.store)).toEqual(["still here"]);
    const c = await signIn(other, "Fake-password-2");
    await c.engine.sync();
    expect(textsOf(c.store)).toEqual(["still here"]);
  });

  it("asks the code by email until the user turns it off", async () => {
    const other = await createAccount();
    const { account } = await signIn(other);
    expect(await account.getTwoFactor()).toBe(true);
    const device = await createDevice();
    const answer = await device.account.signIn(other, PASSWORD);
    expect(answer.step).toBe("code");
    if (answer.step !== "code") return;
    expect((await device.account.confirmSignIn(answer.loginId, other, PASSWORD, "WWWWWW")).step).toBe("error");
    expect((await device.account.resendSignInCode(answer.loginId, other, PASSWORD)).code).toBe(200);
    expect((await device.account.confirmSignIn(answer.loginId, other, PASSWORD, readCode(other))).step).toBe("signed-in");
    expect((await device.account.requestTwoFactorOff(PASSWORD)).code).toBe(200);
    expect((await device.account.confirmTwoFactorOff(PASSWORD, readCode(other))).code).toBe(200);
    expect(await device.account.getTwoFactor()).toBe(false);
    expect((await (await createDevice()).account.signIn(other, PASSWORD)).step).toBe("signed-in");
    expect((await account.enableTwoFactor(PASSWORD)).code).toBe(200);
    expect(await account.getTwoFactor()).toBe(true);
  });

  it("closes a session, signs out and deletes the account", async () => {
    const other = await createAccount();
    const [a, b] = [await signIn(other), await signIn(other)];
    const others = (await a.account.listSessions())!.filter((session) => !session.current);
    expect(others.length).toBeGreaterThan(0);
    for (const { id } of others) expect((await a.account.revokeSession(id)).code).toBe(200);
    expect((await b.engine.sync()).status).toBe("needs-login");
    expect((await a.account.requestDeletion(PASSWORD)).code).toBe(200);
    expect((await a.account.confirmDeletion(PASSWORD, readCode(other))).code).toBe(200);
    expect(a.account.session).toBeNull();
    expect((await b.account.signIn(other, PASSWORD)).step).toBe("error");
  });
});
