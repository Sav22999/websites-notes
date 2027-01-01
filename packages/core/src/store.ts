/**
 * The notes of this device. They are kept in memory and written through a KeyValueStore: every change is
 * immediate for the interface, then it is saved in the background, one write at a time.
 *
 * Every change makes new objects and never modifies the old ones, so a snapshot which is being sent
 * cannot change halfway.
 */
import { formatSnapshotDate, parseSnapshotDate } from "./dates";
import { DELETED_NOTES_KEY, ensureNoteIds, getDeletedNoteKey, getNoteIds, hashNoteText, getNoteFingerprint, pruneDeletedNotes } from "./identity";
import { createId } from "./ids";
import { cleanLabel, countLabels, getNoteFolder, getNoteTags, normalizeLabelsRegistry, setLabel, type LabelKind } from "./labels";
import { migrateWebsites } from "./model";
import { cleanNoteHtml, noteHtmlToText } from "./note-html";
import { createEntry, getNoteKind, getSiteName, type NoteKind } from "./page-address";
import { getNoteScreenshots } from "./screenshot-model";
import type { KeyValueStore } from "./storage";
import type { DeletedNotes, LabelsRegistry, Note, Snapshot, WebsiteEntry, Websites } from "./types";
import { NOTEFOX_VERSION } from "./version";
import { pruneVersions, type NoteVersion } from "./versions";

/** Where a note is. The id is unique inside its address */
export interface NoteRef { url: string; id: string }

export interface NoteItem extends NoteRef {
  key: string;
  note: Note;
  entry: WebsiteEntry;
  archived: boolean;
  kind: NoteKind;
  /** Empty for the global notes */
  site: string;
}

/** Fields the user can change. The others are written by the store */
export type NoteChanges = Partial<Pick<Note, "title" | "notes" | "tag-colour" | "tags-text" | "tag-folder" | "attachments">>;

/** The state of a note on the server at the last synchronisation: { note key: hash } */
export type SyncBase = Record<string, string>;

interface State {
  websites: Websites;
  "websites-archive": Websites;
  "labels-registry": LabelsRegistry;
  "deleted-notes": DeletedNotes;
  "last-update": string | null;
  /** Sections of the add-on: this client carries them without changing them */
  settings: any;
  "sticky-notes": any;
  storage: any;
  versions: NoteVersion[];
  "sync-revision": number | null;
  "sync-base": SyncBase;
  "sync-pending": boolean;
  "sync-owner": string | null;
}

const EMPTY: State = {
  websites: {}, "websites-archive": {}, "labels-registry": normalizeLabelsRegistry(null), "deleted-notes": {}, "last-update": null,
  settings: null, "sticky-notes": null, storage: null, versions: [], "sync-revision": null, "sync-base": {}, "sync-pending": false, "sync-owner": null,
};
const SECTIONS = Object.keys(EMPTY) as (keyof State)[];
const PREFIX = "notes:";

export interface StoreChange { origin: "user" | "sync" }

export interface StoreOptions {
  now?: () => Date;
  newId?: () => string;
  /** Written in the "notefox" section, as every client does */
  client?: Record<string, unknown>;
  /** A write failed. The changes stay in memory and are written again with the next ones */
  onSaveError?: (error: unknown) => void;
}

const noteKey = (ref: NoteRef) => getDeletedNoteKey(ref.url, ref.id);

/** What changes when a note is edited, moved or archived */
export function getNoteState(note: Note, archived: boolean): string {
  // What somebody has written apart from the rest: the merge can date again a note which nobody has changed
  const text = hashNoteText(JSON.stringify([note.title || "", note.notes || ""]));
  return `${text}@${hashNoteText(getNoteFingerprint(note))}:${Number(note["move-count"]) || 0}${archived ? ":a" : ""}`;
}

/** Text and date, without the moves */
export const getContent = (state: string) => state.split(":")[0];
/** Without the date, which changes also with the colour, the folder or the labels */
export const getText = (state: string) => state.split("@")[0];

export function buildSyncBase(snapshot: Snapshot | null | undefined): SyncBase {
  const base: SyncBase = {};
  ([["websites", false], ["websites-archive", true]] as const).forEach(([section, archived]) => {
    const websites: Websites = snapshot?.[section] ?? {};
    for (const url of Object.keys(websites)) {
      const notes = websites[url]?.["all-notes"];
      if (!Array.isArray(notes)) continue;
      getNoteIds(url, notes).forEach((id, index) => {
        if (id !== null) base[noteKey({ url, id })] = getNoteState(notes[index], archived);
      });
    }
  });
  return base;
}

const texts = new WeakMap<Note, string>();

/** Plain text of a note, computed once for each version of it */
export function getNoteText(note: Note): string {
  let text = texts.get(note);
  if (text === undefined) texts.set(note, (text = noteHtmlToText(note.notes)));
  return text;
}

/** A note without title, text and screenshots does not exist */
export function isEmptyNote(note: Note): boolean {
  return (note.title ?? "").trim() === "" && getNoteScreenshots(note).length === 0 && getNoteText(note) === "" && !/<img\b/i.test(note.notes ?? "");
}

function clean(websites: any): Websites {
  const result: Websites = {};
  if (!websites || typeof websites !== "object") return result;
  const copy = migrateWebsites(JSON.parse(JSON.stringify(websites)));
  for (const url of Object.keys(copy)) {
    const entry = copy[url];
    if (!entry || typeof entry !== "object" || !Array.isArray(entry["all-notes"])) continue;
    entry["all-notes"] = entry["all-notes"].filter((note: unknown) => note && typeof note === "object");
    if (entry["all-notes"].length > 0) result[url] = entry;
  }
  ensureNoteIds(result);
  return result;
}

export class NoteStore {
  private state: State;
  private items: NoteItem[] | null = null;
  private byKey = new Map<string, NoteItem>();
  private listeners = new Set<(change: StoreChange) => void>();
  private unsaved = new Set<keyof State>();
  private saving: Promise<void> | null = null;
  /** Grows at every change made here: the synchronisation uses it to know if something changed while it was sending */
  changes = 0;

  private constructor(private readonly kv: KeyValueStore, private readonly options: StoreOptions, state: State) {
    this.state = state;
  }

  static async open(kv: KeyValueStore, options: StoreOptions = {}): Promise<NoteStore> {
    const saved = await kv.read(SECTIONS.map((section) => PREFIX + section));
    const state: any = { ...EMPTY };
    for (const section of SECTIONS) {
      const value = saved[PREFIX + section];
      if (value !== undefined) state[section] = JSON.parse(value);
    }
    return new NoteStore(kv, options, state);
  }

  // Reading

  /** The notes of the archive too. The same array is returned until something changes */
  list(): NoteItem[] {
    if (this.items === null) {
      this.items = [];
      this.byKey.clear();
      for (const archived of [false, true]) {
        const websites = this.state[archived ? "websites-archive" : "websites"];
        for (const url of Object.keys(websites)) {
          const entry = websites[url];
          const kind = getNoteKind(url, entry);
          const site = getSiteName(url);
          for (const note of entry["all-notes"] ?? []) {
            const id = note["note-id"]!;
            const item = { key: noteKey({ url, id }), url, id, note, entry, archived, kind, site };
            this.items.push(item);
            if (!this.byKey.has(item.key)) this.byKey.set(item.key, item);
          }
        }
      }
    }
    return this.items;
  }

  get(ref: NoteRef): NoteItem | undefined {
    this.list();
    return this.byKey.get(noteKey(ref));
  }

  /** Settings of the add-on, as they came from the account. Read only: the settings of an app stay on its device */
  get sharedSettings(): Record<string, any> {
    return this.state.settings ?? {};
  }

  labels(kind: LabelKind): { name: string; count: number }[] {
    return countLabels(kind, this.state["labels-registry"], this.state.websites, this.state["websites-archive"]);
  }

  versions(ref?: NoteRef): NoteVersion[] {
    const versions = pruneVersions(this.state.versions, this.now().getTime());
    return ref ? versions.filter((version) => version.url === ref.url && version.id === ref.id) : versions;
  }

  /** Notes, deletions included, the server has not received yet */
  countPending(): number {
    const base = this.state["sync-base"];
    const here = buildSyncBase(this.state as any);
    const changed = Object.keys(here).filter((key) => base[key] !== here[key]).length;
    return changed + Object.keys(base).filter((key) => here[key] === undefined).length;
  }

  subscribe(listener: (change: StoreChange) => void): () => void {
    this.listeners.add(listener);
    return () => void this.listeners.delete(listener);
  }

  // Changes of the user

  create(url: string, kind: NoteKind, changes: NoteChanges = {}): NoteItem {
    const id = (this.options.newId ?? createId)();
    const entry = this.state.websites[url] ?? createEntry(url, kind);
    const note: Note = {
      "tags-text": [], "tag-folder": "", "tag-colour": "none", sticky: false, minimized: false, notes: "",
      ...this.cleanChanges(changes), "note-id": id, "last-update": this.dateOnPage(url),
    };
    this.commit({
      websites: { ...this.state.websites, [url]: { ...entry, "all-notes": [...(entry["all-notes"] ?? []), note] } },
      "labels-registry": this.registerLabels(note),
    });
    return this.get({ url, id })!;
  }

  update(ref: NoteRef, changes: NoteChanges): NoteItem | undefined {
    const item = this.get(ref);
    if (!item) return undefined;
    const cleaned = this.cleanChanges(changes);
    if (Object.entries(cleaned).every(([field, value]) => JSON.stringify(item.note[field] ?? "") === JSON.stringify(value ?? ""))) return item;
    const note = { ...item.note, ...cleaned, "last-update": this.dateAfter(newestDate(item.entry), this.isShared(item)) };
    this.commit({ ...this.replace(item, note), "labels-registry": this.registerLabels(note) });
    return this.get(ref);
  }

  /** Deleted on every device. The answer can be given to undoRemove() */
  remove(refs: NoteRef[]): NoteItem[] {
    const items = this.resolve(refs);
    if (items.length === 0) return items;
    this.commit({ ...this.without(items), "deleted-notes": this.recordDeletions(items) });
    return items;
  }

  /** The note comes back also when its deletion has already reached the other devices */
  undoRemove(items: NoteItem[]): void {
    const deleted = { ...this.state["deleted-notes"] };
    const restored = items.filter((item) => !this.get(item)).map((item) => {
      delete deleted[item.key];
      return { ...item, note: this.moved(item.note) };
    });
    this.commit({ ...this.with(restored), "deleted-notes": deleted });
  }

  setArchived(refs: NoteRef[], archived: boolean): void {
    const items = this.resolve(refs).filter((item) => item.archived !== archived);
    if (items.length === 0) return;
    const state = this.without(items);
    this.commit(this.with(items.map((item) => ({ ...item, archived, note: this.moved(item.note) })), state));
  }

  /** Move a note to another page, site or among the global ones */
  changeAddress(ref: NoteRef, url: string, kind: NoteKind): NoteItem | undefined {
    const item = this.get(ref);
    if (!item || url === ref.url) return item;
    const moved = { ...item, url, note: { ...this.moved(item.note), "last-update": this.dateOnPage(url) } };
    this.commit({ ...this.with([moved], this.without([item]), kind), "deleted-notes": this.recordDeletions([item]) });
    return this.get({ url, id: ref.id });
  }

  addLabel(kind: LabelKind, name: string): void {
    this.commit({ "labels-registry": setLabel(this.state["labels-registry"], kind, name, true, this.date()) });
  }

  /** Without a new name the label is removed from the notes, which are never deleted */
  changeLabel(kind: LabelKind, name: string, newName: string | null): void {
    const from = cleanLabel(kind, name);
    const to = cleanLabel(kind, newName);
    if (from === "" || from === to) return;
    const date = this.date();
    const change = (websites: Websites) => mapNotes(websites, (note, entry) => {
      if (kind === "folder") return getNoteFolder(note) === from ? { ...note, "tag-folder": to, "last-update": this.dateAfter(newestDate(entry)) } : note;
      const tags = getNoteTags(note);
      if (!tags.includes(from)) return note;
      const renamed = tags.map((tag) => (tag === from ? to : tag)).filter((tag) => tag !== "");
      return { ...note, "tags-text": Array.from(new Set(renamed)), "last-update": this.dateAfter(newestDate(entry)) };
    });
    let registry = setLabel(this.state["labels-registry"], kind, from, false, date);
    if (to !== "") registry = setLabel(registry, kind, to, true, date);
    this.commit({ websites: change(this.state.websites), "websites-archive": change(this.state["websites-archive"]), "labels-registry": registry });
  }

  /** Put back a version which had been put aside: the current one takes its place among the versions */
  restoreVersion(version: NoteVersion): NoteItem | undefined {
    const item = this.get(version);
    const versions = this.state.versions.filter((other) => other !== version);
    if (item) {
      versions.unshift({ url: item.url, id: item.id, note: item.note, at: this.date(), reason: "replaced" });
      const kept = { "note-id": item.id, "moved-at": item.note["moved-at"], "move-count": item.note["move-count"] };
      this.commit({ ...this.replace(item, { ...version.note, ...kept, "last-update": this.dateAfter(newestDate(item.entry)) }), versions });
    } else {
      const { url, id } = version;
      const deleted = { ...this.state["deleted-notes"] };
      // The version can be older than the last moves of the note, and the server still knows the deletion
      const moves = Math.max(Number(version.note["move-count"]) || 0, deleted[noteKey(version)]?.moves ?? 0);
      const kind = getNoteKind(url);
      const note = { ...this.moved({ ...version.note, "move-count": moves }), "note-id": id, "last-update": this.dateOnPage(url) };
      delete deleted[noteKey(version)];
      this.commit({ ...this.with([{ url, id, key: noteKey(version), note, entry: createEntry(url, kind), archived: false, kind, site: "" }]), "deleted-notes": deleted, versions });
    }
    return this.get(version);
  }

  dropVersion(version: NoteVersion): void {
    this.commit({ versions: this.state.versions.filter((other) => other !== version) }, false);
  }

  /** Replace all the notes (import): the caller has already merged them. The texts which change stay among the versions */
  replaceAll(changes: { websites: Websites; archive: Websites; labels: any; settings?: any }): void {
    const before = this.list();
    this.commit({
      websites: reuseNotes(clean(changes.websites), this.state.websites),
      "websites-archive": reuseNotes(clean(changes.archive), this.state["websites-archive"]),
      "labels-registry": normalizeLabelsRegistry(changes.labels),
      settings: this.state.settings ?? changes.settings ?? null,
    });
    const replaced = before.filter((item) => {
      const now = this.get(item);
      return now && now.note !== item.note && getNoteFingerprint(now.note) !== getNoteFingerprint(item.note);
    });
    if (replaced.length === 0) return;
    const versions = replaced.map(({ url, id, note }): NoteVersion => ({ url, id, note, at: this.date(), reason: "replaced" }));
    this.commit({ versions: [...versions, ...this.state.versions] }, false);
  }

  // Synchronisation

  /** Same sections and same order as the add-on. The sections this device has never received are missing */
  buildSnapshot(): Snapshot {
    const { state } = this;
    const snapshot: Snapshot = { notefox: { version: NOTEFOX_VERSION, ...this.options.client } };
    if (state.settings !== null) snapshot.settings = state.settings;
    snapshot.websites = state.websites;
    if (state["sticky-notes"] !== null) snapshot["sticky-notes"] = state["sticky-notes"];
    if (state.storage !== null) snapshot.storage = state.storage;
    snapshot["last-update"] = state["last-update"] ?? undefined;
    if (Object.keys(state["websites-archive"]).length > 0) snapshot["websites-archive"] = state["websites-archive"];
    const registry = state["labels-registry"];
    if (registry.tags.length + registry.folders.length + Object.keys(registry.changes.tags).length + Object.keys(registry.changes.folders).length > 0) {
      snapshot["labels-registry"] = registry;
    }
    if (Object.keys(state["deleted-notes"]).length > 0) snapshot[DELETED_NOTES_KEY] = state["deleted-notes"];
    return snapshot;
  }

  get syncState() {
    const { state } = this;
    return { revision: state["sync-revision"], base: state["sync-base"], pending: state["sync-pending"], owner: state["sync-owner"], lastUpdate: state["last-update"] };
  }

  /** Write the result of a merge together with the revision it comes from */
  applySync(change: { snapshot?: Snapshot; versions?: NoteVersion[]; revision?: number | null; base?: SyncBase; pending?: boolean; owner?: string | null }): void {
    const next: Partial<State> = {};
    if (change.snapshot) {
      const { snapshot } = change;
      next.websites = reuseNotes(clean(snapshot.websites), this.state.websites);
      next["websites-archive"] = reuseNotes(clean(snapshot["websites-archive"]), this.state["websites-archive"]);
      next["labels-registry"] = normalizeLabelsRegistry(snapshot["labels-registry"]);
      next["deleted-notes"] = snapshot[DELETED_NOTES_KEY] ?? {};
      next["last-update"] = snapshot["last-update"] ?? null;
      for (const section of ["settings", "sticky-notes", "storage"] as const) next[section] = snapshot[section] ?? null;
    }
    if (change.versions?.length) next.versions = pruneVersions([...change.versions, ...this.state.versions], this.now().getTime());
    if (change.revision !== undefined) next["sync-revision"] = change.revision;
    if (change.base !== undefined) next["sync-base"] = change.base;
    if (change.pending !== undefined) next["sync-pending"] = change.pending;
    if (change.owner !== undefined) next["sync-owner"] = change.owner;
    this.write(next);
    if (change.snapshot) this.notify("sync");
  }

  /** After the sign-out the notes of the account leave the device, as in the add-on */
  async clear(): Promise<void> {
    this.write({ ...EMPTY });
    this.changes++;
    this.notify("sync");
    await this.flush();
  }

  /** Resolved when everything is written */
  async flush(): Promise<void> {
    while (this.unsaved.size > 0 || this.saving) {
      const failed = await this.save();
      if (failed) throw failed.error;
    }
  }

  // Internal

  private now(): Date {
    return (this.options.now ?? (() => new Date()))();
  }

  date(): string {
    return formatSnapshotDate(this.now());
  }

  /**
   * Date of a change, newer than what is already there: for a note, all the ones of its address, which the add-on 5.1 takes as a
   * whole from the newest side. With the clock behind the one of the other devices (the dates are local: another time zone is
   * enough) the change would look like something old, and it would be dropped or not seen
   * @param isNewer the same second is not enough: with two equal dates 5.1 keeps its own copy
   */
  private dateAfter(previous: number | null, isNewer = true): string {
    return formatSnapshotDate(new Date(Math.max(this.now().getTime(), (previous ?? 0) + (isNewer ? 1000 : 0))));
  }

  /** Date of a note which enters an address: new, restored or moved there */
  private dateOnPage(url: string): string {
    return this.dateAfter(newestDate(this.state.websites[url]));
  }

  /** The other devices know the note with this date. While somebody is writing only the first change needs a newer one */
  private isShared(item: NoteItem): boolean {
    const known = this.state["sync-base"][item.key];
    return known !== undefined && getContent(known) === getContent(getNoteState(item.note, item.archived));
  }

  private cleanChanges(changes: NoteChanges): NoteChanges {
    const cleaned = { ...changes };
    if (cleaned.notes !== undefined) cleaned.notes = cleanNoteHtml(cleaned.notes);
    if (cleaned["tags-text"] !== undefined) cleaned["tags-text"] = getNoteTags(cleaned as Note);
    if (cleaned["tag-folder"] !== undefined) cleaned["tag-folder"] = getNoteFolder(cleaned as Note);
    return cleaned;
  }

  private registerLabels(note: Note): LabelsRegistry {
    let registry = this.state["labels-registry"];
    getNoteTags(note).forEach((tag) => (registry = setLabel(registry, "tag", tag, true, this.date())));
    if (getNoteFolder(note) !== "") registry = setLabel(registry, "folder", getNoteFolder(note), true, this.date());
    return registry;
  }

  private resolve(refs: NoteRef[]): NoteItem[] {
    return refs.map((ref) => this.get(ref)).filter((item) => item !== undefined);
  }

  private moved(note: Note): Note {
    return { ...note, "moved-at": this.date(), "move-count": (Number(note["move-count"]) || 0) + 1 };
  }

  private recordDeletions(items: NoteItem[]): DeletedNotes {
    const deleted = { ...this.state["deleted-notes"] };
    for (const { key, note } of items) {
      deleted[key] = { version: note["last-update"] ?? "", moves: Number(note["move-count"]) || 0, at: this.dateAfter(parseSnapshotDate(deleted[key]?.at) || null) };
    }
    return pruneDeletedNotes(deleted);
  }

  private replace(item: NoteItem, note: Note): Partial<State> {
    const section = item.archived ? "websites-archive" : "websites";
    const websites = this.state[section];
    const notes = websites[item.url]["all-notes"]!.map((other) => (other === item.note ? note : other));
    return { [section]: { ...websites, [item.url]: { ...websites[item.url], "all-notes": notes } } };
  }

  private without(items: NoteItem[]): Pick<State, "websites" | "websites-archive"> {
    const removed = new Set(items.map((item) => item.note));
    const filter = (websites: Websites) => {
      const result: Websites = {};
      for (const url of Object.keys(websites)) {
        const notes = websites[url]["all-notes"]!;
        const kept = notes.filter((note) => !removed.has(note));
        if (kept.length === notes.length) result[url] = websites[url];
        else if (kept.length > 0) result[url] = { ...websites[url], "all-notes": kept };
      }
      return result;
    };
    return { websites: filter(this.state.websites), "websites-archive": filter(this.state["websites-archive"]) };
  }

  private with(items: NoteItem[], state: Pick<State, "websites" | "websites-archive"> = this.state, kind?: NoteKind): Pick<State, "websites" | "websites-archive"> {
    const result = { websites: { ...state.websites }, "websites-archive": { ...state["websites-archive"] } };
    for (const item of items) {
      const websites = result[item.archived ? "websites-archive" : "websites"];
      const entry = websites[item.url] ?? (kind ? createEntry(item.url, kind) : { ...item.entry, "all-notes": [] });
      websites[item.url] = { ...entry, "all-notes": [...(entry["all-notes"] ?? []), item.note] };
    }
    return result;
  }

  private commit(changes: Partial<State>, shared = true): void {
    if (shared) {
      this.changes++;
      changes = { ...changes, "last-update": this.date(), "sync-pending": true };
    }
    this.write(changes);
    this.notify("user");
  }

  private notify(origin: StoreChange["origin"]): void {
    this.listeners.forEach((listener) => listener({ origin }));
  }

  private write(changes: Partial<State>): void {
    this.state = { ...this.state, ...changes };
    this.items = null;
    (Object.keys(changes) as (keyof State)[]).forEach((section) => this.unsaved.add(section));
    if (this.unsaved.size > 0) void this.save();
  }

  /** The error, when the write failed */
  private async save(): Promise<{ error: unknown } | null> {
    if (this.saving) {
      await this.saving;
      return null;
    }
    if (this.unsaved.size === 0) return null;
    let failed: { error: unknown } | null = null;
    let sections: (keyof State)[] = [];
    // After the current code, so that the changes made together are written together
    this.saving = Promise.resolve()
      .then(() => {
        sections = Array.from(this.unsaved);
        this.unsaved.clear();
        return this.kv.write(Object.fromEntries(sections.map((section) => [PREFIX + section, JSON.stringify(this.state[section])])));
      })
      .catch((error) => {
        failed = { error };
        sections.forEach((section) => this.unsaved.add(section));
        this.options.onSaveError?.(error);
      })
      .then(() => { this.saving = null; });
    await this.saving;
    if (!failed && this.unsaved.size > 0) return this.save();
    return failed;
  }
}

/** The notes which have not changed stay the same objects: what was computed from them is still good */
function reuseNotes(websites: Websites, previous: Websites): Websites {
  for (const url of Object.keys(websites)) {
    const known = new Map((previous[url]?.["all-notes"] ?? []).map((note) => [note["note-id"], note]));
    websites[url]["all-notes"] = websites[url]["all-notes"]!.map((note) => {
      const other = known.get(note["note-id"]);
      return other && JSON.stringify(other) === JSON.stringify(note) ? other : note;
    });
  }
  return websites;
}

/** Newest date of the notes of an address, also the one of their last move: the merge compares the newest of the two */
function newestDate(entry: WebsiteEntry | undefined): number {
  return Math.max(0, ...(entry?.["all-notes"] ?? []).flatMap((note) => [parseSnapshotDate(note["last-update"]), parseSnapshotDate(note["moved-at"])]));
}

function mapNotes(websites: Websites, change: (note: Note, entry: WebsiteEntry) => Note): Websites {
  const result: Websites = {};
  for (const url of Object.keys(websites)) {
    const notes = websites[url]["all-notes"]!;
    const changed = notes.map((note) => change(note, websites[url]));
    result[url] = changed.some((note, index) => note !== notes[index]) ? { ...websites[url], "all-notes": changed } : websites[url];
  }
  return result;
}

/** Newest first, by last change */
export function compareByDate(a: NoteItem, b: NoteItem): number {
  return parseSnapshotDate(b.note["last-update"]) - parseSnapshotDate(a.note["last-update"]);
}
