/**
 * The engine of the app. It lives in the main window, which is hidden and never closed while Notefox runs:
 * the other windows ask it for the notes (see bridge.ts), so there is only one copy of them.
 */
import {
  API_MAX_DATA_SIZE, Account, NoteStore, ScreenshotStore, ServerMessages, SyncEngine, applyBackup, compareByDate, createApi, createBackup, formatSnapshotDate, getBackupName, getDisplayAddress, getNoteText,
  isEmptyNote, mergeTwoNotes, planImport, prepareImage, readBackup, type ApiResult, type ImportChoice, type ImportPlan, type ImportStats, type NoteChanges,
  type NoteItem, type NoteRef, type NoteVersion, type SavAccountFlow, type SignInResult, type Snapshot, type SyncStatus,
} from "@notefox/core";
import { formatNoteDate, locale } from "@notefox/ui";
import type { Platform, Rect } from "../platform";
import type { PlaceKind } from "./place";
import { SyncScheduler } from "./scheduler";
import { DEFAULT_SETTINGS, readSettings, type AppSettings } from "./settings";
import { STICKY_MIN, placeSticky, placeTab, keepOnScreen, readStickies, stickyKey, windowLabel, type Sticky } from "./stickies";

/** What every window knows. `revision` grows each time the notes change */
export interface SharedState {
  settings: AppSettings;
  account: { username: string; email: string } | null;
  sync: { status: SyncStatus; code: number | null; lastSync: string | null; pending: number };
  revision: number;
  /** Notes changed on two devices, still to be looked at */
  conflicts: number;
  /** The notes here come from another account: the user has to choose before they are synchronised */
  otherAccount: boolean;
  /** A write on the disk failed */
  saveError: boolean;
}

export interface ServiceOptions {
  onState: (state: Partial<SharedState>) => void;
  now?: () => Date;
  apiUrl?: string;
  /** Milliseconds the start waits for the keychain */
  keychainTime?: number;
  /** Milliseconds a sticky note has to close by itself when its note is deleted */
  closeTime?: number;
}

/** A note as the other windows receive it */
export type NoteData = Pick<NoteItem, "key" | "url" | "id" | "note" | "archived" | "kind" | "site">;
const toData = ({ key, url, id, note, archived, kind, site }: NoteItem): NoteData => ({ key, url, id, note, archived, kind, site });

export interface RecentNote extends NoteRef { title: string; color: string | null; date: string }
export interface AttachResult { result: "attached" | "too-many" | "note-missing" | "not-valid" }

/** Pictures never take the last part of the room of an account: words must always be synchronised */
const ROOM_FOR_WORDS = 50 * 1024;
const SETTINGS_KEY = "app:settings";
const STICKIES_KEY = "app:stickies";
const SEEN_VERSIONS_KEY = "app:seen-versions";
const versionKey = (version: NoteVersion) => `${stickyKey(version)}|${version.at}`;

export class Service {
  state!: SharedState;
  store!: NoteStore;
  screenshots!: ScreenshotStore;
  account!: Account;
  sync!: SyncEngine;
  messages!: ServerMessages;
  /** When it is known if there is an account: later than the notes if the keychain waits for an answer */
  accountLoaded!: Promise<void>;
  private scheduler!: SyncScheduler;
  private stickies: Sticky[] = [];
  private seenVersions = new Set<string>();
  /** The notes as the windows of this computer have written them */
  private readonly writtenHere = new WeakSet<object>();
  private flow: SavAccountFlow | null = null;
  private plan: ImportPlan | null = null;
  private stateTimer: ReturnType<typeof setTimeout> | null = null;

  private constructor(private readonly platform: Platform, private readonly options: ServiceOptions) {}

  static async start(platform: Platform, options: ServiceOptions): Promise<Service> {
    const service = new Service(platform, options);
    await service.open();
    return service;
  }

  private async open(): Promise<void> {
    const { platform } = this;
    const saved = await platform.kv.read([SETTINGS_KEY, STICKIES_KEY, SEEN_VERSIONS_KEY]);
    const settings = readSettings(saved[SETTINGS_KEY]);
    this.stickies = readStickies(saved[STICKIES_KEY]);
    this.seenVersions = new Set(saved[SEEN_VERSIONS_KEY] ? JSON.parse(saved[SEEN_VERSIONS_KEY]) : []);
    this.store = await NoteStore.open(platform.kv, {
      now: this.options.now, client: { client: "desktop", os: platform.os }, onSaveError: () => this.setState({ saveError: true }),
    });
    const api = createApi(platform.transport, this.options.apiUrl);
    this.account = new Account(api, platform.secrets, "desktop");
    this.messages = new ServerMessages(api, platform.kv);
    this.screenshots = new ScreenshotStore(platform.kv, this.store, api, this.account);
    this.sync = new SyncEngine(api, this.account, this.store, { afterNotes: () => this.screenshots.sync() });
    // The keychain may be locked, refused, or waiting for an answer of the user: the notes on the computer must open all the same
    const loaded = this.account.load().catch((error) => { console.error("[keychain]", error); return null; });
    this.accountLoaded = loaded.then(() => undefined);
    const isLate = await Promise.race([loaded.then(() => false), new Promise<boolean>((resolve) => { setTimeout(() => resolve(true), this.options.keychainTime ?? 1500); })]);

    this.state = {
      settings, account: null, sync: { status: "idle", code: null, lastSync: null, pending: 0 }, revision: 0, conflicts: 0, otherAccount: false, saveError: false,
    };
    this.updateAccount();
    this.updateNotes();
    this.scheduler = new SyncScheduler({ sync: () => this.sync.sync(), isSignedIn: () => this.account.session !== null && !this.state.otherAccount });
    this.store.subscribe(({ origin }) => {
      this.updateNotes();
      if (origin === "user") this.scheduler.changed();
      this.closeMissingNotes();
    });
    this.sync.subscribe(() => this.updateSync());
    this.account.subscribe(() => this.updateAccount());
    void this.scheduler.runNow();
    if (isLate) {
      void loaded.then(() => {
        this.updateAccount();
        return this.scheduler.runNow();
      });
    }
  }

  // State

  private setState(change: Partial<SharedState>): void {
    Object.assign(this.state, change);
    this.options.onState(change);
  }

  private updateAccount(): void {
    const { session } = this.account;
    this.setState({
      account: session && { username: session.username, email: session.email },
      otherAccount: session !== null && this.sync.hasNotesOfAnotherAccount(session),
    });
    this.updateSync();
  }

  private updateSync(): void {
    const { status, code, lastSync } = this.sync.state;
    this.setState({ sync: { status, code, lastSync: lastSync?.toISOString() ?? null, pending: this.account.session ? this.store.countPending() : 0 } });
  }

  private updateNotes(): void {
    this.setState({ revision: this.state.revision + 1, conflicts: this.unseenConflicts().length });
    // Counting what still has to be sent reads all the notes: not at every key
    this.stateTimer ??= setTimeout(() => {
      this.stateTimer = null;
      this.updateSync();
    }, 500);
  }

  async getState(): Promise<SharedState> {
    return this.state;
  }

  async changeSettings(change: Partial<AppSettings>): Promise<void> {
    const settings = { ...this.state.settings, ...change };
    this.setState({ settings });
    await this.platform.kv.write({ [SETTINGS_KEY]: JSON.stringify(settings) });
  }

  async resetSettings(): Promise<void> {
    await this.changeSettings({ ...DEFAULT_SETTINGS, welcomed: true });
  }

  // Notes

  async getNote(ref: NoteRef): Promise<NoteData | null> {
    const item = this.store.get(ref);
    return item ? toData(item) : null;
  }

  async createNote(url: string, kind: PlaceKind, changes: NoteChanges): Promise<NoteData> {
    return toData(this.store.create(url, kind, changes));
  }

  /**
   * @param basis the texts which the changes started from. If something else has taken their place in the meantime, written on
   * another device or in another window, it stays among the versions of the note
   * @returns null when the note is not there anymore
   */
  async updateNote(ref: NoteRef, changes: NoteChanges, basis: NoteChanges = {}): Promise<NoteData | null> {
    const item = this.store.get(ref);
    if (!item) return null;
    const isCovered = (["title", "notes"] as const).some((field) => {
      const text = item.note[field] ?? "";
      return field in changes && field in basis && text !== basis[field] && text !== changes[field];
    });
    if (isCovered && !isEmptyNote(item.note)) {
      const { url, id, note } = item;
      const at = formatSnapshotDate(new Date());
      this.store.applySync({ versions: [{ url, id, note, at, ...(this.writtenHere.has(note) ? { reason: "replaced" } : { reason: "conflict", origin: "other-device" }) }] });
    }
    const updated = this.store.update(ref, changes)!;
    this.writtenHere.add(updated.note);
    return toData(updated);
  }

  /** The notes of an address, for who does not want more than one */
  async findNotesAt(url: string): Promise<NoteRef[]> {
    return this.store.list().filter((item) => item.url === url && !item.archived).map(({ url: address, id }) => ({ url: address, id }));
  }

  async removeEmptyNote(ref: NoteRef): Promise<void> {
    const item = this.store.get(ref);
    if (item && isEmptyNote(item.note)) this.store.remove([ref]);
  }

  async removeNotes(refs: NoteRef[]): Promise<void> {
    this.store.remove(refs);
  }

  async setArchived(refs: NoteRef[], archived: boolean): Promise<void> {
    this.store.setArchived(refs, archived);
  }

  async changePlace(ref: NoteRef, url: string, kind: PlaceKind): Promise<NoteRef | null> {
    const sticky = this.findSticky(ref);
    // The window of the sticky note must not close: it follows the note to its new address
    if (sticky) this.stickies = this.stickies.filter((other) => other !== sticky);
    const moved = this.store.changeAddress(ref, url, kind);
    if (sticky) {
      await this.platform.closeWindow(windowLabel("sticky", ref));
      if (moved) await this.openSticky(moved, sticky);
    }
    return moved ? { url: moved.url, id: moved.id } : null;
  }

  async getLabels(): Promise<{ tags: string[]; folders: string[] }> {
    return { tags: this.store.labels("tag").map(({ name }) => name), folders: this.store.labels("folder").map(({ name }) => name) };
  }

  async getSharedSettings(): Promise<Record<string, unknown>> {
    return this.store.sharedSettings;
  }

  async getRecentNotes(count: number): Promise<RecentNote[]> {
    return this.store.list().filter((item) => !item.archived).sort(compareByDate).slice(0, count).map(({ url, id, note }) => ({
      url, id, title: getNoteTitle(note), color: note["tag-colour"] ?? null, date: note["last-update"] ?? "",
    }));
  }

  /** Characters which can still be added to the notes of the account. null: the notes are only here, there is no limit */
  async getFreeSpace(): Promise<number | null> {
    if (!this.account.session) return null;
    const used = new TextEncoder().encode(JSON.stringify(this.store.buildSnapshot())).length;
    return Math.max(0, API_MAX_DATA_SIZE - ROOM_FOR_WORDS - used);
  }

  // Two versions of a note

  private unseenConflicts(): NoteVersion[] {
    const seen = new Set<string>();
    return this.store.versions().filter((version) => {
      const key = stickyKey(version);
      if (version.reason !== "conflict" || this.seenVersions.has(versionKey(version)) || seen.has(key) || !this.store.get(version)) return false;
      seen.add(key);
      return true;
    });
  }

  listConflicts(): NoteVersion[] {
    return this.unseenConflicts();
  }

  /** The user has decided: the other version stays among the recent ones for its 30 days */
  async solveConflict(version: NoteVersion, choice: "current" | "other" | "merge"): Promise<void> {
    this.seenVersions.add(versionKey(version));
    if (choice === "other") this.store.restoreVersion(version);
    else if (choice === "merge") {
      const item = this.store.get(version);
      if (item) {
        const merged = mergeTwoNotes(item.note, version.note);
        this.store.update(version, {
          title: merged.title, notes: merged.notes, "tags-text": merged["tags-text"], "tag-folder": merged["tag-folder"], "tag-colour": merged["tag-colour"],
          ...(merged.attachments ? { attachments: merged.attachments } : {}),
        });
      }
    }
    const known = new Set(this.store.versions().map(versionKey));
    this.seenVersions = new Set(Array.from(this.seenVersions).filter((key) => known.has(key)));
    this.setState({ conflicts: this.unseenConflicts().length });
    await this.platform.kv.write({ [SEEN_VERSIONS_KEY]: JSON.stringify(Array.from(this.seenVersions)) });
  }

  // Screenshots

  async loadScreenshot(id: string): Promise<string | null> {
    return this.screenshots.load(id);
  }

  async attachImage(ref: NoteRef, dataUrl: string, kind: string): Promise<AttachResult> {
    const blob = await (await fetch(dataUrl)).blob();
    const image = await prepareImage(blob).catch(() => null);
    if (!image) return { result: "not-valid" };
    return { result: await this.screenshots.attach(ref, image, { kind }) };
  }

  async detachScreenshot(ref: NoteRef, id: string): Promise<void> {
    this.screenshots.detach(ref, id);
  }

  // Windows

  async openNoteWindow(ref: NoteRef): Promise<void> {
    const label = windowLabel("note", ref);
    if (await this.platform.focusWindow(label)) return;
    const item = this.store.get(ref);
    if (!item) return;
    await this.platform.openWindow({
      label, kind: "note", params: { url: ref.url, id: ref.id }, title: getNoteTitle(item.note), rect: { width: 860, height: 760 }, min: { width: 400, height: 420 },
    });
  }

  async showNote(ref: NoteRef): Promise<void> {
    await this.platform.window.focus();
    await this.platform.emit("main", "show-note", ref);
  }

  async showMain(action?: string): Promise<void> {
    await this.platform.window.focus();
    if (action) await this.platform.emit("main", "command", action);
  }

  private findSticky(ref: NoteRef): Sticky | undefined {
    return this.stickies.find((sticky) => stickyKey(sticky) === stickyKey(ref));
  }

  async getSticky(ref: NoteRef): Promise<Sticky | null> {
    return this.findSticky(ref) ?? null;
  }

  async openSticky(ref: NoteRef, previous?: Sticky): Promise<void> {
    if (!this.store.get(ref)) return;
    const area = await this.platform.window.getWorkArea();
    let sticky = this.findSticky(ref);
    if (!sticky) {
      const { stickyTheme, stickyOpacity, stickyOnTop } = this.state.settings;
      sticky = previous ? { ...previous, url: ref.url, id: ref.id } : {
        url: ref.url, id: ref.id, rect: placeSticky(this.stickies.map((other) => other.rect), area), theme: stickyTheme, opacity: stickyOpacity,
        onTop: stickyOnTop, minimized: false, tab: null,
      };
      this.stickies = [...this.stickies, sticky];
      await this.saveStickies();
    } else if (sticky.minimized) {
      await this.updateSticky(ref, { minimized: false });
      await this.platform.emit(windowLabel("sticky", ref), "sticky-restore");
    }
    await this.openStickyWindow(sticky);
  }

  private async openStickyWindow(sticky: Sticky): Promise<void> {
    const label = windowLabel("sticky", sticky);
    if (await this.platform.focusWindow(label)) return;
    await this.platform.openWindow({
      label, kind: "sticky", params: { url: sticky.url, id: sticky.id }, title: "Notefox", rect: sticky.rect, min: STICKY_MIN, bare: true, onTop: sticky.onTop,
    });
  }

  async updateSticky(ref: NoteRef, change: Partial<Omit<Sticky, "url" | "id">>): Promise<void> {
    if (!this.findSticky(ref)) return;
    this.stickies = this.stickies.map((sticky) => (stickyKey(sticky) === stickyKey(ref) ? { ...sticky, ...change } : sticky));
    await this.saveStickies();
  }

  /** Leaves only the tab, and answers with its place. Decided here because no window knows where the tabs of the others are */
  async reduceSticky(ref: NoteRef, area: Rect, wanted?: Sticky["tab"]): Promise<Rect | null> {
    const sticky = this.findSticky(ref);
    if (!sticky) return null;
    const others = this.stickies.flatMap((other) => (other !== sticky && other.minimized && other.tab ? [other.tab] : []));
    const { side, ...rect } = placeTab(sticky.rect, area, wanted ?? sticky.tab, others);
    await this.updateSticky(ref, { minimized: true, tab: { y: rect.y, side } });
    return rect;
  }

  async closeSticky(ref: NoteRef): Promise<void> {
    this.stickies = this.stickies.filter((sticky) => stickyKey(sticky) !== stickyKey(ref));
    await this.saveStickies();
    await this.platform.closeWindow(windowLabel("sticky", ref));
  }

  /** At the start of the app */
  async reopenStickies(area: Rect): Promise<void> {
    this.stickies = this.stickies.filter((sticky) => this.store.get(sticky));
    if (!this.state.settings.reopenStickies) this.stickies = [];
    for (const sticky of this.stickies) {
      sticky.rect = keepOnScreen(sticky.rect, area);
      await this.openStickyWindow(sticky).catch((error) => console.error("[sticky]", error));
    }
  }

  private async saveStickies(): Promise<void> {
    await this.platform.kv.write({ [STICKIES_KEY]: JSON.stringify(this.stickies) });
  }

  /** A note deleted here or on another device takes its windows away */
  private closeMissingNotes(): void {
    const missing = this.stickies.filter((sticky) => !this.store.get(sticky));
    if (missing.length === 0) return;
    this.stickies = this.stickies.filter((sticky) => !missing.includes(sticky));
    void this.saveStickies();
    // The window closes by itself, after it has put in a new note what was still being written
    setTimeout(() => missing.forEach((sticky) => {
      if (!this.findSticky(sticky)) void this.platform.closeWindow(windowLabel("sticky", sticky));
    }), this.options.closeTime ?? 1500);
  }

  // Export and import

  async exportNotes(keys: string[] | null): Promise<string | null> {
    return this.platform.saveFile(getBackupName(this.store), await this.buildBackup(keys));
  }

  /** The backup as text. With `keys` only those notes, with their labels and screenshots */
  async buildBackup(keys: string[] | null): Promise<string> {
    const backup = await createBackup(this.store, this.screenshots);
    return JSON.stringify(keys ? selectNotes(backup, new Set(keys), this.store) : backup);
  }

  async chooseImport(): Promise<{ name: string; plan: ImportPlan | null; count: number } | null> {
    const file = await this.platform.openFile();
    return file && this.readImport(file.name, file.text);
  }

  readImport(name: string, text: string): { name: string; plan: ImportPlan | null; count: number } {
    const backup = readBackup(text);
    this.plan = backup && planImport(this.store, backup);
    const count = this.plan ? this.plan.newCount + this.plan.identicalCount + this.plan.conflicts.length : 0;
    return { name, plan: this.plan, count };
  }

  async applyImport(choices: Map<string, ImportChoice>, defaultChoice: ImportChoice): Promise<ImportStats | null> {
    if (!this.plan) return null;
    // The notes may have changed while the window was open
    const plan = planImport(this.store, this.plan.backup);
    this.plan = null;
    const stats = await applyBackup(this.store, this.screenshots, plan, choices, defaultChoice);
    await this.store.flush();
    return stats;
  }

  // Account

  async signIn(email: string, password: string): Promise<SignInResult> {
    return this.afterSignIn(await this.account.signIn(email, password));
  }

  async confirmSignIn(loginId: string, email: string, password: string, code: string): Promise<SignInResult> {
    return this.afterSignIn(await this.account.confirmSignIn(loginId, email, password, code));
  }

  async startSavAccount(): Promise<{ code: number }> {
    const flow = await this.account.startSavAccount(locale.value);
    if ("code" in flow) return flow;
    this.flow = flow;
    await this.platform.openUrl(flow.url);
    return { code: 200 };
  }

  cancelSavAccount(): void {
    this.flow = null;
  }

  /** The browser came back to the app. null: nobody was waiting for it. Any page can open such an address: another state does not stop the sign-in */
  async finishSavAccount(address: string): Promise<SignInResult | null> {
    const { flow } = this;
    if (!flow || new URLSearchParams(address.split("?")[1]).get("state") !== flow.state) return null;
    this.flow = null;
    return this.afterSignIn(await this.account.finishSavAccount(flow, address));
  }

  async linkSavAccount(ticket: string, password: string): Promise<SignInResult> {
    return this.afterSignIn(await this.account.linkSavAccount(ticket, password));
  }

  async signUpWithSavAccount(ticket: string, username: string, password: string): Promise<SignInResult> {
    return this.afterSignIn(await this.account.signUpWithSavAccount(ticket, username, password));
  }

  private afterSignIn(result: SignInResult): SignInResult {
    if (result.step === "signed-in") void this.scheduler.runNow();
    return result;
  }

  /** The notes here belong to another account: join them to this one, or keep only those of this one */
  async solveOtherAccount(choice: "merge" | "replace"): Promise<void> {
    if (choice === "replace") {
      await this.screenshots.clear();
      await this.store.clear();
    }
    this.setState({ otherAccount: false });
    await this.scheduler.runNow();
  }

  /** The notes stay in the account and leave this computer, as in the extension */
  async signOut(): Promise<void> {
    await this.account.signOut();
    await this.clearNotes();
  }

  async signOutEverywhere(): Promise<ApiResult> {
    const answer = await this.account.signOut(true);
    if (answer.ok) await this.clearNotes();
    return answer;
  }

  async confirmDeletion(password: string, code: string): Promise<ApiResult> {
    const answer = await this.account.confirmDeletion(password, code);
    if (answer.ok) this.store.applySync({ owner: null, revision: null, base: {} });
    return answer;
  }

  /** The notes and their screenshots leave this computer. Those of the account are not touched */
  async clearNotes(): Promise<void> {
    await Promise.all(this.stickies.map((sticky) => this.platform.closeWindow(windowLabel("sticky", sticky))));
    this.stickies = [];
    await this.saveStickies();
    await this.screenshots.clear();
    await this.store.clear();
  }

  async syncNow(): Promise<void> {
    if (!this.state.otherAccount) await this.scheduler.runNow();
  }

  async flush(): Promise<void> {
    await this.store.flush();
    this.setState({ saveError: false });
  }

  async stop(): Promise<void> {
    this.scheduler.stop();
    await this.flush();
  }
}

export function getNoteTitle(note: NoteItem["note"]): string {
  return note.title?.trim() || getNoteText(note).split("\n", 1)[0].slice(0, 80);
}

function selectNotes(backup: Snapshot, keys: Set<string>, store: NoteStore): Snapshot {
  const items = store.list().filter((item) => keys.has(item.key));
  const chosen = new Set(items.map((item) => item.note));
  const selected: Snapshot = { ...backup, websites: {}, "websites-archive": {} };
  const used = { tags: new Set<string>(), folders: new Set<string>(), images: new Set<string>() };
  const all = store.buildSnapshot();
  for (const section of ["websites", "websites-archive"] as const) {
    for (const [url, entry] of Object.entries(all[section] ?? {})) {
      const notes = (entry["all-notes"] ?? []).filter((note) => chosen.has(note));
      if (notes.length > 0) selected[section]![url] = { ...entry, "all-notes": notes };
      for (const note of notes) {
        note["tags-text"]?.forEach((tag) => used.tags.add(tag));
        if (note["tag-folder"]) used.folders.add(note["tag-folder"]);
        note.attachments?.forEach((item: { id: string }) => used.images.add(item.id));
      }
    }
  }
  selected["labels-registry"] = { tags: Array.from(used.tags).sort(), folders: Array.from(used.folders).sort(), changes: { tags: {}, folders: {} } };
  selected.attachments = Object.fromEntries(Object.entries(backup.attachments ?? {}).filter(([id]) => used.images.has(id)));
  return selected;
}

export { formatNoteDate, getDisplayAddress };
