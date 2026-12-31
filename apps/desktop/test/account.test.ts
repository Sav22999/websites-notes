import { createMemoryStore } from "@notefox/core";
import { setLocale } from "@notefox/ui";
import { beforeAll, describe, expect, it, vi } from "vitest";
// @ts-expect-error plain JavaScript, also run by hand
import { CODE, createTestServer } from "../scripts/test-server.mjs";
import { diffTexts } from "../src/diff";
import { connectToEngine, serveWindows } from "../src/engine/bridge";
import { Service, type SharedState } from "../src/engine/service";
import type { Platform } from "../src/platform";
import { describeSync } from "../src/sync-view";
import { createTestPlatform } from "./helpers";

beforeAll(() => setLocale("en"));

async function start(server = createTestServer(), kv = createMemoryStore()) {
  const test = createTestPlatform();
  const opened: string[] = [];
  Object.assign(test.platform, {
    kv, openUrl: async (url: string) => void opened.push(url),
    async transport(request: { url: string; body?: string }) {
      if (server.state.offline) throw new Error("offline");
      const [code, data = null] = server.answer(request.url.replace(/^.*\/api\/v2\/|\/$/g, ""), JSON.parse(request.body ?? "{}"));
      return { status: code < 300 ? 200 : code, text: JSON.stringify({ code, data }) };
    },
  });
  const service = await Service.start(test.platform, { onState: () => undefined });
  return { ...test, service, server, opened };
}
async function signIn(service: Service, server: ReturnType<typeof createTestServer>) {
  const first = await service.signIn(server.user.email, server.user.password);
  if (first.step !== "code") throw new Error(first.step);
  return service.confirmSignIn(first.loginId, server.user.email, server.user.password, CODE);
}

describe("account", () => {
  it("signs in with the code, sends the notes and gets those of another computer", async () => {
    const one = await start();
    one.service.store.create("**global", "global", { notes: "dal primo" });
    expect((await signIn(one.service, one.server)).step).toBe("signed-in");
    await vi.waitFor(() => expect(one.server.state.revision).toBe(1));

    const two = await start(one.server);
    two.service.store.create("https://www.example.com", "domain", { notes: "dal secondo" });
    await signIn(two.service, one.server);
    await vi.waitFor(() => expect(two.service.store.list().map(({ note }) => note.notes).sort()).toEqual(["dal primo", "dal secondo"]));
    await one.service.syncNow();
    expect(one.service.store.list()).toHaveLength(2);
  });

  it("keeps the notes and asks to sign in again when the session is closed elsewhere", async () => {
    const { service, server } = await start();
    await signIn(service, server);
    server.state.sessions.clear();
    service.store.create("**global", "global", { notes: "scritta dopo" });
    await service.syncNow();
    expect(service.state.sync.status).toBe("needs-login");
    expect(describeSync(service.state).action).toBe("sign-in");
    expect(service.store.list()).toHaveLength(1);
  });

  it("opens the notes without waiting for the keychain, and signs in when it answers", async () => {
    const { service, server, platform } = await start();
    await signIn(service, server);
    await vi.waitFor(() => expect(service.state.sync.status).toBe("synced"));
    let unlock = () => {};
    const locked = new Promise<void>((resolve) => { unlock = resolve; });
    const secrets = { ...platform.secrets, get: async (key: string) => { await locked; return platform.secrets.get(key); } };
    const later = await Service.start({ ...platform, secrets }, { onState: () => undefined, keychainTime: 10 });
    expect(later.state.account).toBeNull();
    unlock();
    await vi.waitFor(() => expect(later.state.account?.email).toBe(server.user.email));
    await vi.waitFor(() => expect(later.state.sync.status).toBe("synced"));
  });

  it("does not let another page stop the sign-in with SavAccount", async () => {
    const { service, server, opened } = await start();
    expect(await service.finishSavAccount(`notefox://savaccount?code=${CODE}&state=x`)).toBeNull();
    await service.startSavAccount();
    expect(opened).toEqual(["https://savaccount.invalid/authorize"]);
    expect(await service.finishSavAccount(`notefox://savaccount?code=${CODE}&state=wrong`)).toBeNull();
    const address = `notefox://savaccount?code=${CODE}&state=${server.state.flow.state}&iss=x`;
    expect((await service.finishSavAccount(address))?.step).toBe("signed-in");
    expect(await service.finishSavAccount(address)).toBeNull();
  });
});

describe("other windows", () => {
  it("reach the notes but nothing of the account", async () => {
    const { platform, service } = await start();
    const listeners: { label: string; event: string; handler: (payload: any) => void }[] = [];
    const windowOf = (label: string) => ({
      ...platform, label,
      listen: async (event: string, handler: (payload: any) => void) => { listeners.push({ label, event, handler }); return () => undefined; },
      emit: async (target: string | null, event: string, payload: unknown) => listeners.filter((item) => item.event === event && (target === null || item.label === target)).forEach((item) => item.handler(payload)),
    }) as unknown as Platform;
    const main = windowOf("main");
    await serveWindows(main, service);
    const quick = windowOf("quick");
    const notes = await connectToEngine(quick, () => undefined);
    const { url, id } = await notes.createNote("**global", "global", { notes: "veloce" });
    expect((await notes.getNote({ url, id }))?.note.notes).toBe("veloce");

    const answers: any[] = [];
    await quick.listen("engine-answer", (answer) => answers.push(answer));
    await quick.emit("main", "engine-call", { id: 99, from: "quick", method: "signIn", args: ["a", "b"] });
    await vi.waitFor(() => expect(answers).toHaveLength(1));
    expect(answers[0].error).toContain("Not allowed");
  });

  it("never take the answer given to another window", async () => {
    const { platform, service } = await start();
    const listeners: { event: string; handler: (payload: any) => void }[] = [];
    // The worst case: every window hears every message
    const windowOf = (label: string) => ({
      ...platform, label,
      listen: async (event: string, handler: (payload: any) => void) => { listeners.push({ event, handler }); return () => undefined; },
      emit: async (_target: string | null, event: string, payload: unknown) => listeners.filter((item) => item.event === event).forEach((item) => item.handler(payload)),
    }) as unknown as Platform;
    await serveWindows(windowOf("main"), service);
    const items = ["una", "due", "tre"].map((notes) => service.store.create("**global", "global", { notes }));
    const windows = await Promise.all(items.map((_, i) => connectToEngine(windowOf(`note-${i}`), () => undefined)));
    const found = await Promise.all(windows.map((notes, i) => notes.getNote(items[i])));
    expect(found.map((data) => data?.note.notes)).toEqual(["una", "due", "tre"]);
  });
});

describe("texts of the interface", () => {
  it("tells apart synced, waiting to be sent and offline", async () => {
    const { service, server } = await start();
    expect(describeSync(service.state).action).toBe("sign-in");
    await signIn(service, server);
    await vi.waitFor(() => expect(service.state.sync.status).toBe("synced"));
    const state = (sync: Partial<SharedState["sync"]>): SharedState => ({ ...service.state, sync: { ...service.state.sync, ...sync } });
    expect(describeSync(state({ pending: 0 })).kind).toBe("success");
    expect(describeSync(state({ pending: 2 })).kind).toBe("info");
    expect(describeSync(state({ status: "offline", pending: 2 }), true).kind).toBe("warning");
    expect(describeSync(state({ status: "offline", pending: 2 }), false).kind).toBe("info");
  });

  it("compares two versions word by word and line by line", () => {
    const show = (parts: ReturnType<typeof diffTexts>) => parts.map(({ kind, text }) => (kind === "same" ? text : kind === "only-first" ? `[${text}]` : `{${text}}`)).join("");
    expect(show(diffTexts("pane e latte", "pane e burro"))).toBe("pane e [latte]{burro}");
    expect(show(diffTexts("a\nb\nc", "a\nx\nc", "lines"))).toBe("a\n[b\n]{x\n}c");
    expect(show(diffTexts("", "nuovo"))).toBe("{nuovo}");
    expect(diffTexts("uguale", "uguale")).toEqual([{ text: "uguale", kind: "same" }]);
  });
});
