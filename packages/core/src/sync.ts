/**
 * Synchronisation with the account, with the rules of the add-on (js/sync-service.js): the server keeps one snapshot
 * with a revision, a write with an old revision is refused with the current data, and then the two are merged.
 */
import { credentialsOf, type Account, type Session } from "./account";
import { API_CODE, isAuthError, type ApiResult, type NotefoxApi } from "./api";
import { formatSnapshotDate, parseSnapshotDate } from "./dates";
import { hashNoteText } from "./identity";
import { mergeWithBase } from "./merge-with-base";
import { buildSyncBase, type NoteStore } from "./store";
import type { Snapshot } from "./types";
import type { NoteVersion } from "./versions";

export type SyncStatus =
  | "idle" | "syncing" | "synced"
  /** Nothing to worry about: it starts again by itself */
  | "offline" | "waiting"
  | "too-large" | "failed"
  /** The session is over: the notes stay on the device and the user signs in again */
  | "needs-login";

export interface SyncState { status: SyncStatus; code: number | null; lastSync: Date | null }

/** What a synchronisation changed, for the messages of the interface */
export interface SyncReport { received: boolean; conflicts: NoteVersion[]; recovered: number }

export interface SyncOptions {
  now?: () => Date;
  onReport?: (report: SyncReport) => void;
  /** Put in the store what the user is still writing: otherwise a change of another device would take its place */
  beforeMerge?: () => void;
  /** Images of the notes, after the notes themselves */
  afterNotes?: () => Promise<unknown>;
}

const MAX_CONFLICTS = 3;

/** Same content, whatever the order of the fields: the "notefox" section describes the client, not the notes */
export function isSameSnapshot(a: Snapshot, b: Snapshot): boolean {
  const normalize = (value: any): any => {
    if (Array.isArray(value)) return value.map(normalize);
    if (value === null || typeof value !== "object") return value;
    return Object.fromEntries(Object.keys(value).filter((key) => value[key] !== undefined).sort().map((key) => [key, normalize(value[key])]));
  };
  const text = (snapshot: Snapshot) => JSON.stringify(normalize({ ...snapshot, notefox: undefined }));
  return text(a) === text(b);
}

/**
 * null when it can't be read, for example because the server could not decrypt it. It must never be taken for an account
 * without notes: the ones of this device would be written over the ones of the other devices.
 */
export function parseServerSnapshot(value: unknown): { snapshot: Snapshot } | null {
  try {
    const snapshot = typeof value === "string" ? JSON.parse(value) : value;
    const isObject = (item: unknown) => typeof item === "object" && item !== null && !Array.isArray(item);
    if (!isObject(snapshot) || Object.keys(snapshot).length === 0) return null;
    // Without notes PHP may write {} as []
    const { websites } = snapshot;
    return websites === undefined || websites === null || isObject(websites) || (Array.isArray(websites) && websites.length === 0) ? { snapshot } : null;
  } catch {
    return null;
  }
}

export const getOwner = (session: Session) => hashNoteText(session.email.trim().toLowerCase());

export class SyncEngine {
  state: SyncState = { status: "idle", code: null, lastSync: null };
  private listeners = new Set<(state: SyncState) => void>();
  private running: Promise<SyncState> | null = null;
  private again = false;

  constructor(
    private readonly api: NotefoxApi,
    private readonly account: Pick<Account, "session">,
    private readonly store: NoteStore,
    private readonly options: SyncOptions = {},
  ) {}

  subscribe(listener: (state: SyncState) => void): () => void {
    this.listeners.add(listener);
    return () => void this.listeners.delete(listener);
  }

  /** The notes here come from another account: the user has to choose before they are joined to this one */
  hasNotesOfAnotherAccount(session: Session): boolean {
    const { owner } = this.store.syncState;
    return owner !== null && owner !== getOwner(session) && this.store.list().length > 0;
  }

  /** One at a time: a call during a synchronisation starts another one after it */
  sync(): Promise<SyncState> {
    if (this.running) {
      this.again = true;
      return this.running;
    }
    this.running = (async () => {
      do {
        this.again = false;
        await this.run();
      } while (this.again && this.state.status === "synced");
      return this.state;
    })().finally(() => { this.running = null; });
    return this.running;
  }

  private now(): Date {
    return (this.options.now ?? (() => new Date()))();
  }

  private setState(status: SyncStatus, code: number | null = null): void {
    this.state = { status, code, lastSync: status === "synced" ? this.now() : this.state.lastSync };
    this.listeners.forEach((listener) => listener(this.state));
  }

  private fail(answer: ApiResult): void {
    const { code } = answer;
    if (code === API_CODE.networkError || code === API_CODE.databaseUnreachable || code === API_CODE.unavailable) this.setState("offline", code);
    else if (isAuthError(code) || code === API_CODE.keyUnavailable) this.setState("needs-login", code);
    else if (code === API_CODE.rateLimited) this.setState("waiting", code);
    else if (code === API_CODE.payloadTooLarge) this.setState("too-large", code);
    else this.setState("failed", code);
  }

  private async run(): Promise<void> {
    const { session } = this.account;
    if (!session) return this.setState("idle");
    this.setState("syncing");
    try {
      const owner = getOwner(session);
      // Another account: what this device knows about the server is not true anymore
      if (this.store.syncState.owner !== owner) this.store.applySync({ owner, revision: null, base: {} });
      if (await this.exchange(session)) {
        await this.options.afterNotes?.();
        this.setState("synced");
      }
    } catch (error) {
      console.error("[sync]", error);
      this.setState("failed");
    }
  }

  /** True when this device and the server have the same notes */
  private async exchange(session: Session): Promise<boolean> {
    const credentials = { ...credentialsOf(session), service: "notefox" };
    const { revision, pending } = this.store.syncState;
    let current: ApiResult | null = null;

    if (revision) {
      // Cheap question first: usually nothing has changed
      const last = await this.api.call("data/get/last-update", credentials);
      if (!last.ok) return this.fail(last), false;
      if (last.code === API_CODE.ok && Number(last.data?.revision) === revision) {
        return pending ? this.push(session, 0) : true;
      }
    }
    current = await this.api.call("data/get", credentials);
    if (!this.isStillSignedIn(session)) return false;
    if (current.code === API_CODE.noData) {
      // The server starts again from nothing (the account was deleted and created again): the revision known here would be
      // refused forever. It is forgotten only when the server accepts the notes
      return this.push(session, 0, 0);
    }
    if (!current.ok || !current.data) return this.fail(current), false;
    return this.receive(session, current.data, 0);
  }

  private isStillSignedIn(session: Session): boolean {
    return this.account.session?.token === session.token;
  }

  /** Merge what the server has with what is here, then send it back when the merge added something */
  private async receive(session: Session, data: any, attempt: number): Promise<boolean> {
    const server = parseServerSnapshot(data?.data)?.snapshot;
    const revision = Number.parseInt(data?.revision, 10);
    // Never merge or write over something which cannot be read: nothing changes here, and it is asked again later
    if (!server || Number.isNaN(revision)) return this.setState("failed", API_CODE.internalError), false;

    // From here to applySync() nothing waits: no change of the user can happen in the middle
    this.options.beforeMerge?.();
    const known = this.store.syncState;
    const { snapshot, versions, unknownDeletions, recovered } = mergeWithBase(this.store.buildSnapshot(), server, known.revision === null ? null : known.base, this.now());
    const isSame = isSameSnapshot(snapshot, server);
    this.store.applySync({ snapshot, versions, revision, base: buildSyncBase(server), pending: !isSame });
    for (const version of unknownDeletions) if (!this.store.get(version)) this.store.restoreVersion(version);
    this.options.onReport?.({ received: true, conflicts: versions.filter((version) => version.reason === "conflict"), recovered });
    return isSame && unknownDeletions.length === 0 ? true : this.push(session, attempt);
  }

  /** @param revision what this device knows of the server. 0: nothing, and the server refuses the write if it has some data */
  private async push(session: Session, attempt: number, revision = this.store.syncState.revision ?? 0): Promise<boolean> {
    const { lastUpdate } = this.store.syncState;
    const { changes } = this.store;
    const snapshot = this.store.buildSnapshot();
    const body = {
      ...credentialsOf(session), service: "notefox", data: JSON.stringify(snapshot),
      // Only informative, and the server refuses it when it is too far in the future
      "updated-locally": formatSnapshotDate(new Date(Math.min(parseSnapshotDate(lastUpdate) || this.now().getTime(), this.now().getTime()))),
      // Without it the server would accept the write over any data
      "base-revision": revision,
    };
    const answer = await this.api.call("data/insert", body);
    if (!this.isStillSignedIn(session)) return false;

    if (answer.code === API_CODE.conflict && answer.data) {
      if (attempt + 1 >= MAX_CONFLICTS) return this.setState("waiting", answer.code), false;
      return this.receive(session, answer.data, attempt + 1);
    }
    if (answer.code !== API_CODE.ok) return this.fail(answer), false;

    const isUnchanged = changes === this.store.changes;
    this.store.applySync({ revision: Number.parseInt(answer.data?.revision, 10) || revision || null, base: buildSyncBase(snapshot), pending: !isUnchanged });
    if (!isUnchanged) this.again = true;
    return true;
  }
}
