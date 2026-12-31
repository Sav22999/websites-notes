/**
 * The note open in a pane or in a window. A new note is only a draft until something is written, and what is typed
 * is saved a moment later, always under the note it belongs to.
 */
import { isEmptyNote, type Note, type NoteChanges, type NoteRef } from "@notefox/core";
import { computed, shallowReactive, shallowRef } from "vue";
import type { NotesService } from "./engine/bridge";
import { GLOBAL_KEY, type Place, type PlaceKind, toPlaceKind } from "./engine/place";

const SAVE_DELAY = 350;
let last = 0;

export type SessionNotes = Pick<NotesService, "getNote" | "createNote" | "updateNote" | "removeEmptyNote" | "changePlace">;

export class NoteSession {
  /** Stays the same when a draft becomes a note: the editor keeps the caret and the history */
  readonly id = `session-${++last}`;
  readonly ref = shallowRef<NoteRef | null>(null);
  readonly note = shallowRef<Note>({ title: "", notes: "", "tags-text": [], "tag-folder": "", "tag-colour": "none" });
  readonly place = shallowReactive<Place>({ url: GLOBAL_KEY, kind: "global" });
  readonly archived = shallowRef(false);
  /** The note has been deleted, here or on another device */
  readonly missing = shallowRef(false);
  readonly isDraft = computed(() => this.ref.value === null);
  private pending: NoteChanges = {};
  private timer: ReturnType<typeof setTimeout> | null = null;
  private queue: Promise<void> = Promise.resolve();

  private constructor(private readonly notes: SessionNotes) {}

  static draft(notes: SessionNotes, place: Place = { url: GLOBAL_KEY, kind: "global" }, fields: NoteChanges = {}): NoteSession {
    const session = new NoteSession(notes);
    Object.assign(session.place, place);
    session.note.value = { ...session.note.value, ...fields };
    return session;
  }

  static async open(notes: SessionNotes, ref: NoteRef): Promise<NoteSession | null> {
    const session = new NoteSession(notes);
    session.ref.value = ref;
    await session.reload();
    return session.missing.value ? null : session;
  }

  /** The notes have changed. What is being written here has the last word */
  async reload(): Promise<void> {
    const ref = this.ref.value;
    if (!ref) return;
    const data = await this.notes.getNote(ref);
    if (this.ref.value !== ref) return;
    this.missing.value = data === null;
    if (!data) return;
    this.note.value = { ...data.note, ...this.pending };
    this.archived.value = data.archived;
    Object.assign(this.place, { url: data.url, kind: toPlaceKind(data.kind) });
  }

  /** While typing: written after a short pause */
  type(changes: NoteChanges): void {
    this.pending = { ...this.pending, ...changes };
    this.note.value = { ...this.note.value, ...changes };
    if (this.timer !== null) clearTimeout(this.timer);
    this.timer = setTimeout(() => void this.save(), SAVE_DELAY);
  }

  /** A choice, like the colour: written at once */
  async change(changes: NoteChanges): Promise<void> {
    this.type(changes);
    await this.save();
  }

  save(): Promise<void> {
    if (this.timer !== null) clearTimeout(this.timer);
    this.timer = null;
    this.queue = this.queue.then(async () => {
      const changes = this.pending;
      if (Object.keys(changes).length === 0 || this.missing.value) return;
      if (this.ref.value) {
        await this.notes.updateNote(this.ref.value, changes);
      } else {
        // A draft with only a colour or a folder is not a note yet
        if (isEmptyNote(this.note.value)) return;
        const { title, notes, attachments } = this.note.value;
        const { url, id } = await this.notes.createNote(this.place.url, this.place.kind, {
          title, notes, "tags-text": this.note.value["tags-text"], "tag-folder": this.note.value["tag-folder"], "tag-colour": this.note.value["tag-colour"],
          ...(attachments ? { attachments } : {}),
        });
        this.ref.value = { url, id };
      }
      // Something more may have been typed in the meantime
      const left = Object.entries(this.pending).filter(([key, value]) => changes[key as keyof NoteChanges] !== value);
      this.pending = Object.fromEntries(left);
    }).catch((error) => console.error("[note]", error));
    return this.queue;
  }

  async move(url: string, kind: PlaceKind): Promise<void> {
    await this.save();
    if (this.ref.value) {
      const moved = await this.notes.changePlace(this.ref.value, url, kind);
      if (!moved) return;
      this.ref.value = moved;
    }
    Object.assign(this.place, { url, kind });
  }

  /** A draft needs a note before an image can be attached to it */
  async ensureNote(): Promise<NoteRef> {
    await this.save();
    if (!this.ref.value) {
      const { url, id } = await this.notes.createNote(this.place.url, this.place.kind, this.note.value as NoteChanges);
      this.ref.value = { url, id };
      this.pending = {};
    }
    return this.ref.value;
  }

  /** The pane shows something else: save, and leave no empty notes behind */
  async close(): Promise<void> {
    await this.save();
    if (this.ref.value && !this.missing.value && isEmptyNote(this.note.value)) await this.notes.removeEmptyNote(this.ref.value);
  }
}
