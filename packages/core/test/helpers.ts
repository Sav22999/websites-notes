import { NoteStore, createApi, createMemoryStore, type NotefoxApi, type Session } from "../src";

/** A clock the tests move by hand. The deletions older than one year are dropped, so it starts from today */
export function createClock(start = new Date()) {
  let time = Math.floor(start.getTime() / 1000) * 1000;
  return { now: () => new Date(time), advance: (seconds: number) => void (time += seconds * 1000) };
}

export const SESSION: Session = { loginId: "a".repeat(64), token: "b".repeat(64), username: "Sara", email: "sara@example.com", expiry: null };

/** Same behaviour of API v2 for one account: one snapshot with a revision, 409 with the current data */
export function createFakeServer() {
  const server = {
    revision: 0, data: null as string | null, images: new Map<string, string>(), calls: [] as string[], isOffline: false,
    failWith: null as null | { status: number; text: string },
    /** Runs just before a write is received, to simulate another device */
    beforeInsert: null as null | (() => void),
  };
  const answer = (code: number, data: unknown = null, status = code === 200 || code === 201 ? 200 : code) => (
    { status, text: JSON.stringify({ status: code < 300 ? "Successful" : "Error", code, data }) }
  );
  const api: NotefoxApi = createApi(async (request) => {
    const path = request.url.replace(/^.*\/api\/v2\//, "").replace(/\/$/, "");
    server.calls.push(path);
    await Promise.resolve();
    if (server.isOffline) throw new Error("offline");
    if (server.failWith) return server.failWith;
    const body = JSON.parse(request.body ?? "{}");
    if (path === "data/get/last-update") return server.data === null ? answer(201) : answer(200, { revision: server.revision });
    if (path === "data/get") return server.data === null ? answer(201) : answer(200, { revision: server.revision, data: server.data });
    if (path === "data/insert") {
      const hook = server.beforeInsert;
      server.beforeInsert = null;
      hook?.();
      if (body["base-revision"] !== undefined && body["base-revision"] !== server.revision) return answer(409, { revision: server.revision, data: server.data });
      server.data = body.data;
      return answer(200, { revision: ++server.revision });
    }
    if (path === "attachments/upload") {
      server.images.set(body.id, body.data);
      return answer(200, {});
    }
    if (path === "attachments/get") return server.images.has(body.id) ? answer(200, { data: server.images.get(body.id) }) : answer(201);
    if (path === "attachments/delete") {
      body.ids.forEach((id: string) => server.images.delete(id));
      return answer(200, {});
    }
    return answer(400);
  });
  return Object.assign(server, { api });
}

export async function createStore(clock = createClock(), kv = createMemoryStore()) {
  const store = await NoteStore.open(kv, { now: clock.now });
  return { store, kv, clock };
}

export const textsOf = (store: NoteStore, archived = false) => store.list().filter((item) => item.archived === archived).map((item) => item.note.notes).sort();
