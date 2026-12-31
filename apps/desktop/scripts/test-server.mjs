/**
 * A false Notefox API with one account in memory, to try sign-in, synchronisation and conflicts without the real server.
 *
 *   node scripts/test-server.mjs
 *   NOTEFOX_API_URL=http://localhost:5192/api/v2 NOTEFOX_DATA_DIR=/tmp/notefox npm run tauri dev
 *
 * The state is changed from outside with /control: ?offline=1|0, ?otp=1|0, ?expire (closes every session), ?reset, GET data, POST data (another device).
 */
import { createHash, randomBytes } from "node:crypto";
import { createServer } from "node:http";
import { fileURLToPath } from "node:url";

const PORT = Number(process.env.PORT ?? 5192);
export const CODE = "ABC123";
const hex = () => createHash("sha256").update(randomBytes(32)).digest("hex");
const expiry = "2030-01-01 00:00:00";

/** The same answers, without the network, for the unit tests */
export function createTestServer() {
  const USER = { username: "Volpe di prova", email: "prova@example.com", password: "Prova-1234" };
  const state = { offline: false, otp: true, revision: 0, data: null, images: new Map(), sessions: new Map(), pending: null, flow: null };

  const session = (extra = {}) => {
    const id = hex();
    const token = hex();
    state.sessions.set(id, { token, verified: new Date().toISOString().slice(0, 19).replace("T", " ") });
    return [200, { "login-id": id, token, username: USER.username, email: USER.email, expiry, ...extra }];
  };
  const isUser = (body) => body.email === USER.email && body.password === USER.password;

  function answer(path, body) {
    if (path === "login") {
      if (!isUser(body)) return [403];
      if (!state.otp) return session();
      state.pending = hex();
      return [200, { "otp-required": true, "login-id": state.pending, "verification-expiry": expiry }];
    }
    if (path === "login/verify") return !isUser(body) || body["login-id"] !== state.pending ? [403] : body["verification-code"] === CODE ? session() : [412];
    if (path === "login/verify/get-new-code") return [200];
    if (path === "signup" || path === "signup/verify" || path === "signup/verify/get-new-code") return body.email === USER.email ? [414] : [200];
    if (path === "savaccount/start") {
      state.flow = { flow: hex(), state: hex() };
      return [200, { url: "https://savaccount.invalid/authorize", ...state.flow, "redirect-uri": "notefox://savaccount" }];
    }
    if (path === "savaccount/finish") return state.flow && body.flow === state.flow.flow && body.state === state.flow.state && body.code === CODE ? session() : [441];

    const current = state.sessions.get(body["login-id"]);
    if (path === "delete") return isUser(body) ? [200] : [403];
    if (!current || current.token !== body.token) return [404];
    switch (path) {
      case "logout":
        if (body["all-devices"]) state.sessions.clear();
        else state.sessions.delete(body["login-id"]);
        return [200];
      case "sessions": return [200, { sessions: [...state.sessions].map(([id, item]) => ({ "login-id": id, "ip-address": "127.0.0.1", verified: item.verified, expiry, current: id === body["login-id"] })) }];
      case "sessions/revoke": return state.sessions.delete(body.target) ? [200] : [404];
      case "data/services": return [200, { "history-enabled": false }];
      case "data/get/last-update": return state.data === null ? [201] : [200, { revision: state.revision }];
      case "data/get": return state.data === null ? [201] : [200, { revision: state.revision, data: state.data }];
      case "data/insert":
        if (body["base-revision"] !== undefined && body["base-revision"] !== state.revision) return [409, { revision: state.revision, data: state.data }];
        state.data = body.data;
        return [200, { revision: ++state.revision }];
      case "attachments/upload": state.images.set(body.id, body.data); return [200, {}];
      case "attachments/get": return state.images.has(body.id) ? [200, { data: state.images.get(body.id) }] : [201];
      case "attachments/delete": body.ids.forEach((id) => state.images.delete(id)); return [200, {}];
      case "password/edit": return body.password === USER.password ? [200] : [403];
      case "password/edit/verify":
        if (body["verification-code"] !== CODE) return [412];
        USER.password = body["new-password"];
        state.sessions.clear();
        return session();
      default: return [400];
    }
  }

  function control(query, body) {
    if (query.has("offline")) state.offline = query.get("offline") === "1";
    if (query.has("otp")) state.otp = query.get("otp") === "1";
    if (query.has("expire")) state.sessions.clear();
    if (query.has("reset")) Object.assign(state, { revision: 0, data: null, images: new Map(), sessions: new Map() });
    if (body) {
      state.data = body;
      state.revision++;
    }
    return { state: state.flow?.state, offline: state.offline, otp: state.otp, revision: state.revision, sessions: state.sessions.size, images: state.images.size, data: state.data };
  }

  return { user: USER, state, answer, control };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const { user, state, answer, control } = createTestServer();
  createServer(async (request, response) => {
    let body = "";
    for await (const chunk of request) body += chunk;
    const url = new URL(request.url, "http://localhost");
    if (url.pathname === "/control") return response.end(JSON.stringify(control(url.searchParams, body)));
    if (state.offline) return request.socket.destroy();
    const path = url.pathname.replace(/^\/api\/v2\/|\/$/g, "");
    const [code, data = null] = answer(path, JSON.parse(body || "{}"));
    console.log(new Date().toTimeString().slice(0, 8), path, code);
    response.writeHead(code < 300 ? 200 : code, { "Content-Type": "application/json" });
    response.end(JSON.stringify({ status: code < 300 ? "Successful" : "Error", code, data }));
  }).listen(PORT, "127.0.0.1", () => console.log(`http://localhost:${PORT}/api/v2 - ${user.email}`));
}
