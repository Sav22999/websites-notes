/** Notefox account: API v2, sections 7.2 to 7.6 of notefox-eu/api/v2/API.md. */
import { API_CODE, type ApiResult, type NotefoxApi } from "./api";
import { serverDateToLocal } from "./dates";
import type { SecretStore } from "./storage";

export interface Session { loginId: string; token: string; username: string; email: string; expiry: string | null }

export interface AccountSession { id: string; ip: string | null; since: string | null; expiry: string | null; current: boolean }

/** What a step of the sign-in can answer. The password is never kept: the next step asks the interface for it */
export type SignInResult =
  | { step: "signed-in"; session: Session }
  | { step: "code"; loginId: string; expiry: string | null }
  | { step: "link" | "password" | "signup"; ticket: string; email: string; name: string }
  | { step: "error"; code: number };

export interface SavAccountFlow { url: string; flow: string; state: string; redirectUri: string }

const SESSION_KEY = "notefox-session";
const LOGIN_ID = /^[0-9a-f]{64}$/i;

function readSession(data: any, email: string): Session | null {
  if (!data || !LOGIN_ID.test(data["login-id"]) || !LOGIN_ID.test(data.token)) return null;
  return { loginId: data["login-id"], token: data.token, username: data.username ?? "", email: data.email ?? email, expiry: data.expiry ?? null };
}

export const credentialsOf = (session: Session) => ({ "login-id": session.loginId, token: session.token });

export class Account {
  private current: Session | null = null;
  private listeners = new Set<(session: Session | null) => void>();

  constructor(private readonly api: NotefoxApi, private readonly secrets: SecretStore, private readonly source: string) {}

  get session(): Session | null {
    return this.current;
  }

  subscribe(listener: (session: Session | null) => void): () => void {
    this.listeners.add(listener);
    return () => void this.listeners.delete(listener);
  }

  /** The session of the last time, if there is one */
  async load(): Promise<Session | null> {
    const saved = await this.secrets.get(SESSION_KEY);
    try {
      const session = saved ? JSON.parse(saved) : null;
      this.current = session && LOGIN_ID.test(session.loginId) && LOGIN_ID.test(session.token) ? session : null;
    } catch {
      this.current = null;
    }
    return this.current;
  }

  private async setSession(session: Session | null): Promise<void> {
    if (session) await this.secrets.set(SESSION_KEY, JSON.stringify(session));
    else await this.secrets.remove(SESSION_KEY);
    this.current = session;
    this.listeners.forEach((listener) => listener(session));
  }

  private async open(answer: ApiResult, email: string): Promise<SignInResult> {
    const session = answer.code === API_CODE.ok ? readSession(answer.data, email) : null;
    if (!session) return { step: "error", code: answer.code === API_CODE.ok ? 500 : answer.code };
    await this.setSession(session);
    return { step: "signed-in", session };
  }

  // Email and password

  async signIn(email: string, password: string): Promise<SignInResult> {
    const answer = await this.api.call("login", { email, password });
    if (answer.code === API_CODE.ok && answer.data?.["otp-required"]) {
      return { step: "code", loginId: answer.data["login-id"], expiry: answer.data["verification-expiry"] ?? null };
    }
    return this.open(answer, email);
  }

  async confirmSignIn(loginId: string, email: string, password: string, code: string): Promise<SignInResult> {
    return this.open(await this.api.call("login/verify", { "login-id": loginId, email, password, "verification-code": code.trim().toUpperCase() }), email);
  }

  resendSignInCode(loginId: string, email: string, password: string): Promise<ApiResult> {
    return this.api.call("login/verify/get-new-code", { "login-id": loginId, email, password });
  }

  /** The code sent by email is always required: then the user signs in */
  signUp(username: string, email: string, password: string): Promise<ApiResult> {
    return this.api.call("signup", { username, email, password });
  }

  confirmSignUp(email: string, password: string, code: string): Promise<ApiResult> {
    return this.api.call("signup/verify", { email, password, "verification-code": code.trim().toUpperCase() });
  }

  resendSignUpCode(email: string, password: string): Promise<ApiResult> {
    return this.api.call("signup/verify/get-new-code", { email, password });
  }

  // SavAccount: the browser comes back with notefox://savaccount?code=...&state=...&iss=...

  async startSavAccount(lang: string): Promise<SavAccountFlow | { code: number }> {
    const { code, data } = await this.api.call("savaccount/start", { mode: "login", lang });
    if (code !== API_CODE.ok || !/^https:\/\//.test(data?.url) || !data.flow || !data.state) return { code: code === API_CODE.ok ? 441 : code };
    return { url: data.url, flow: data.flow, state: data.state, redirectUri: data["redirect-uri"] ?? "" };
  }

  /** `flow` never leaves this device: without it the code of the address is useless */
  async finishSavAccount(flow: SavAccountFlow, returned: string): Promise<SignInResult> {
    const answer = readSavAccountReturn(returned);
    if (!answer || answer.state !== flow.state) return { step: "error", code: 441 };
    return this.readSavAccount(await this.api.call("savaccount/finish", { flow: flow.flow, ...answer, source: this.source }));
  }

  async linkSavAccount(ticket: string, password: string): Promise<SignInResult> {
    return this.readSavAccount(await this.api.call("savaccount/link", { ticket, password, source: this.source }));
  }

  async signUpWithSavAccount(ticket: string, username: string, password: string): Promise<SignInResult> {
    return this.readSavAccount(await this.api.call("savaccount/signup", { ticket, username, password, source: this.source }));
  }

  private readSavAccount(answer: ApiResult): Promise<SignInResult> | SignInResult {
    const steps = { "link-required": "link", "password-required": "password", "signup-required": "signup" } as const;
    const step = steps[answer.data?.result as keyof typeof steps];
    if (answer.code === API_CODE.ok && step) {
      return { step, ticket: answer.data.ticket ?? "", email: answer.data.email ?? "", name: answer.data.name ?? "" };
    }
    return this.open(answer, answer.data?.email ?? "");
  }

  // Signed in

  private call(path: string, body: Record<string, unknown> = {}): Promise<ApiResult> {
    if (!this.current) return Promise.resolve({ ok: false, code: 404, httpStatus: 0, data: null });
    return this.api.call(path, { ...credentialsOf(this.current), ...body });
  }

  /** The device forgets the session also when the server cannot be reached */
  async signOut(allDevices = false): Promise<ApiResult> {
    const answer = await this.call("logout", { "all-devices": allDevices });
    if (!allDevices || answer.ok) await this.setSession(null);
    return answer;
  }

  /** The session is not valid anymore: the notes stay on the device */
  async forget(): Promise<void> {
    await this.setSession(null);
  }

  private timeZone = "";
  private async readServerDate(): Promise<(value: string) => string> {
    if (!this.timeZone) this.timeZone = (await this.api.call("status")).data?.["server-timezone"] ?? "";
    return (value) => (this.timeZone ? serverDateToLocal(value, this.timeZone) : value);
  }

  /** The dates are in the time of this device */
  async listSessions(): Promise<AccountSession[] | null> {
    const [{ ok, data }, toLocal] = await Promise.all([this.call("sessions"), this.readServerDate()]);
    if (!ok || !Array.isArray(data?.sessions)) return null;
    return data.sessions.map((item: any) => ({
      id: String(item["login-id"]), ip: item["ip-address"] ?? null, since: item.verified ? toLocal(item.verified) : null, expiry: item.expiry ? toLocal(item.expiry) : null, current: item.current === true,
    }));
  }

  revokeSession(id: string): Promise<ApiResult> {
    return this.call("sessions/revoke", { target: id });
  }

  /** Permissions of the account: the history is off unless Notefox has granted it */
  async getServices(): Promise<{ history: boolean } | null> {
    const { ok, data } = await this.call("data/services");
    return ok ? { history: data?.["history-enabled"] === true } : null;
  }

  async listHistory(): Promise<{ id: number; date: string }[] | null> {
    const [{ ok, data }, toLocal] = await Promise.all([this.call("data/get/history", { service: "notefox" }), this.readServerDate()]);
    return ok && Array.isArray(data?.entries) ? data.entries.map((entry: any) => ({ id: entry.id, date: toLocal(String(entry["inserted-date"] ?? "")) })) : null;
  }

  readHistory(id: number): Promise<ApiResult> {
    return this.call("data/get/history/download", { service: "notefox", id });
  }

  requestPasswordChange(password: string, newPassword: string): Promise<ApiResult> {
    return this.call("password/edit", { password, "new-password": newPassword, email: this.current?.email });
  }

  /** Every other session is closed, this one gets new credentials */
  async confirmPasswordChange(password: string, newPassword: string, code: string): Promise<ApiResult> {
    const before = this.current;
    const answer = await this.call("password/edit/verify", {
      password, "new-password": newPassword, email: before?.email, "verification-code": code.trim().toUpperCase(),
    });
    const session = answer.ok && before ? readSession({ ...answer.data, username: before.username }, before.email) : null;
    if (session) await this.setSession(session);
    return answer;
  }

  /** Code by email at every sign-in. null: the server did not answer */
  async getTwoFactor(): Promise<boolean | null> {
    const { ok, data } = await this.call("otp/status");
    return ok ? data?.["otp-enabled"] === true : null;
  }

  enableTwoFactor(password: string): Promise<ApiResult> {
    return this.call("otp/enable", { password, email: this.current?.email });
  }

  /** Turning it off needs the password and a code sent by email */
  requestTwoFactorOff(password: string): Promise<ApiResult> {
    return this.call("otp/disable", { password, email: this.current?.email });
  }

  confirmTwoFactorOff(password: string, code: string): Promise<ApiResult> {
    return this.call("otp/disable/verify", { password, email: this.current?.email, "verification-code": code.trim().toUpperCase() });
  }

  async isSavAccountLinked(): Promise<boolean | null> {
    const { ok, data } = await this.call("savaccount/status");
    return ok && data?.enabled === true ? data.linked === true : null;
  }

  /** Space of the screenshots in the account, in bytes */
  async getScreenshotSpace(): Promise<{ used: number; quota: number } | null> {
    const { ok, data } = await this.call("attachments/usage", { service: "notefox" });
    return ok && typeof data?.used === "number" && data.quota > 0 ? { used: data.used, quota: data.quota } : null;
  }

  requestDeletion(password: string): Promise<ApiResult> {
    return this.api.call("delete", { email: this.current?.email, password });
  }

  async confirmDeletion(password: string, code: string): Promise<ApiResult> {
    const answer = await this.api.call("delete/verify", { email: this.current?.email, password, "deleting-code": code.trim().toUpperCase() });
    if (answer.ok) await this.setSession(null);
    return answer;
  }
}

/** Parameters of notefox://savaccount?... or of the page of notefox.eu it comes from */
export function readSavAccountReturn(address: string): { code: string; state: string; iss: string } | null {
  const query = /^(?:notefox:\/\/savaccount\/?|https:\/\/www\.notefox\.eu\/my\/savaccount\/?)\?([^#]*)/.exec(address)?.[1];
  if (query === undefined) return null;
  const params = new URLSearchParams(query);
  const code = params.get("code");
  const state = params.get("state");
  return code && state ? { code, state, iss: params.get("iss") ?? "" } : null;
}
