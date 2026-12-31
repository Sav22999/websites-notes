// Ported from the Notefox add-on (js/attachments.js, js/attachments-background.js): the images are stored one by one,
// apart from the notes, and travel one by one after the synchronisation of the notes.
import { credentialsOf, type Account } from "./account";
import { API_CODE, type NotefoxApi } from "./api";
import { createId } from "./ids";
import {
  SCREENSHOTS_MAX_PER_NOTE, SCREENSHOT_MAX_SIDE, collectScreenshotIds, getNoteScreenshots, isScreenshotDataUrl, isScreenshotId, type Screenshot,
} from "./screenshot-model";
import type { KeyValueStore } from "./storage";
import type { NoteRef, NoteStore } from "./store";

const INDEX_KEY = "screenshots";
const imageKey = (id: string) => "screenshot:" + id;
/** An image is stored a moment before its note, and a deletion can be undone */
const ORPHAN_GRACE = 24 * 60 * 60 * 1000;
const UPLOADS_PER_SYNC = 20;
const QUOTA_FULL = 444;

interface Index {
  images: Record<string, { uploaded: boolean | "refused"; orphanSince?: number }>;
  toDelete: string[];
  isQuotaFull: boolean;
}

export interface PreparedImage { data: string; mime: string; w: number; h: number }

export class ScreenshotStore {
  private queue: Promise<unknown> = Promise.resolve();
  private index: Index | null = null;

  constructor(
    private readonly kv: KeyValueStore,
    private readonly notes: NoteStore,
    private readonly api: NotefoxApi,
    private readonly account: Pick<Account, "session">,
    private readonly now: () => number = Date.now,
  ) {}

  private async read(): Promise<Index> {
    if (this.index === null) {
      const saved = (await this.kv.read([INDEX_KEY]))[INDEX_KEY];
      this.index ??= saved ? JSON.parse(saved) : { images: {}, toDelete: [], isQuotaFull: false };
    }
    return this.index!;
  }

  /** One change of the index at a time, written together with the images it is about */
  private change(update: (index: Index) => Record<string, string | null> | void): Promise<void> {
    const task = this.queue.then(async () => {
      const index: Index = JSON.parse(JSON.stringify(await this.read()));
      const images = update(index) ?? {};
      index.toDelete = Array.from(new Set(index.toDelete));
      await this.kv.write({ ...images, [INDEX_KEY]: JSON.stringify(index) });
      this.index = index;
    });
    this.queue = task.catch(() => undefined);
    return task;
  }

  /** The space of the account is full: the images stay on this device */
  async isQuotaFull(): Promise<boolean> {
    return (await this.read()).isQuotaFull;
  }

  /** The image from this device, or from the account the first time */
  async load(id: string): Promise<string | null> {
    if (!isScreenshotId(id)) return null;
    const local = (await this.kv.read([imageKey(id)]))[imageKey(id)];
    if (local !== undefined) return local;
    const { session } = this.account;
    if (!session) return null;
    const { code, data } = await this.api.call("attachments/get", { ...credentialsOf(session), service: "notefox", id });
    if (code !== API_CODE.ok || !isScreenshotDataUrl(data?.data)) return null;
    await this.change((index) => {
      index.images[id] = { uploaded: true };
      return { [imageKey(id)]: data.data };
    });
    return data.data;
  }

  /** The image is stored before the note refers to it */
  async attach(ref: NoteRef, image: PreparedImage, details: Partial<Screenshot> = {}): Promise<"attached" | "too-many" | "note-missing" | "not-valid"> {
    if (!isScreenshotDataUrl(image.data)) return "not-valid";
    const id = createId();
    if (getNoteScreenshots(this.notes.get(ref)?.note).length >= SCREENSHOTS_MAX_PER_NOTE) return "too-many";
    await this.change((index) => {
      index.images[id] = { uploaded: false };
      return { [imageKey(id)]: image.data };
    });
    const item = this.notes.get(ref);
    if (!item) return "note-missing";
    const screenshot: Screenshot = { id, created: this.notes.date(), mime: image.mime, w: image.w, h: image.h, ...details };
    this.notes.update(ref, { attachments: [...getNoteScreenshots(item.note), screenshot] });
    return "attached";
  }

  /** The image itself goes away later, when no note refers to it anymore */
  detach(ref: NoteRef, id: string): void {
    const item = this.notes.get(ref);
    if (item) this.notes.update(ref, { attachments: getNoteScreenshots(item.note).filter((screenshot) => screenshot.id !== id) });
  }

  /** The images of all the notes which are on this device, for a backup */
  async exportImages(): Promise<Record<string, string>> {
    const images: Record<string, string> = {};
    for (const id of this.collectIds()) {
      const image = (await this.kv.read([imageKey(id)]))[imageKey(id)];
      if (image !== undefined) images[id] = image;
    }
    return images;
  }

  async importImages(images: unknown): Promise<number> {
    if (!images || typeof images !== "object") return 0;
    let added = 0;
    for (const [id, data] of Object.entries(images)) {
      if (!isScreenshotId(id) || !isScreenshotDataUrl(data)) continue;
      if ((await this.kv.read([imageKey(id)]))[imageKey(id)] !== undefined) continue;
      await this.change((index) => {
        index.images[id] = { uploaded: false };
        return { [imageKey(id)]: data };
      });
      added++;
    }
    return added;
  }

  /** The images leave this device, not the account (sign-out) */
  async clear(): Promise<void> {
    await this.change((index) => {
      const removed = Object.fromEntries(Object.keys(index.images).map((id) => [imageKey(id), null]));
      Object.assign(index, { images: {}, toDelete: [], isQuotaFull: false });
      return removed;
    });
  }

  /** Called after the notes have been synchronised */
  async sync(): Promise<void> {
    await this.removeOrphans();
    const { session } = this.account;
    if (!session) return;
    const credentials = { ...credentialsOf(session), service: "notefox" };

    const { toDelete } = await this.read();
    for (let i = 0; i < toDelete.length; i += 200) {
      const ids = toDelete.slice(i, i + 200);
      const { code } = await this.api.call("attachments/delete", { ...credentials, ids });
      if (code !== API_CODE.ok) return;
      await this.change((index) => { index.toDelete = index.toDelete.filter((id) => !ids.includes(id)); });
    }

    const { images } = await this.read();
    const toUpload = Object.keys(images).filter((id) => images[id].uploaded === false && images[id].orphanSince === undefined);
    for (const id of toUpload.slice(0, UPLOADS_PER_SYNC)) {
      const data = (await this.kv.read([imageKey(id)]))[imageKey(id)];
      if (data === undefined) continue;
      const { code } = await this.api.call("attachments/upload", { ...credentials, id, data });
      // 400: refused, not a valid image. It stays on this device and it is not sent again
      if (code !== API_CODE.ok && code !== 400 && code !== QUOTA_FULL) return;
      await this.change((index) => {
        index.isQuotaFull = code === QUOTA_FULL;
        if (index.images[id] && code !== QUOTA_FULL) index.images[id].uploaded = code === API_CODE.ok ? true : "refused";
      });
      if (code === QUOTA_FULL) return;
    }
  }

  private collectIds(): Set<string> {
    const snapshot = this.notes.buildSnapshot();
    const ids = collectScreenshotIds(snapshot.websites, snapshot["websites-archive"]);
    this.notes.versions().forEach((version) => getNoteScreenshots(version.note).forEach((item) => ids.add(item.id)));
    return ids;
  }

  private async removeOrphans(): Promise<void> {
    const { images } = await this.read();
    const used = this.collectIds();
    const now = this.now();
    const isStale = (id: string) => used.has(id) === (images[id].orphanSince !== undefined) || now - (images[id].orphanSince ?? now) > ORPHAN_GRACE;
    if (!Object.keys(images).some(isStale)) return;
    await this.change((index) => {
      const removed: Record<string, null> = {};
      for (const [id, image] of Object.entries(index.images)) {
        if (used.has(id)) delete image.orphanSince;
        else if (image.orphanSince === undefined) image.orphanSince = now;
        else if (now - image.orphanSince > ORPHAN_GRACE) {
          delete index.images[id];
          index.toDelete.push(id);
          removed[imageKey(id)] = null;
        }
      }
      return removed;
    });
  }
}

/** Scale (longest side at most 2000 px) and compress an image until the server accepts it. Only where there is a canvas */
export async function prepareImage(source: Blob): Promise<PreparedImage | null> {
  const bitmap = await createImageBitmap(source);
  let scale = Math.min(1, SCREENSHOT_MAX_SIDE / Math.max(bitmap.width, bitmap.height));
  let quality = 0.85;
  const canvas = document.createElement("canvas");
  for (let attempt = 0; attempt < 12; attempt++) {
    canvas.width = Math.max(1, Math.round(bitmap.width * scale));
    canvas.height = Math.max(1, Math.round(bitmap.height * scale));
    canvas.getContext("2d")!.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    // WebKit cannot write WebP and answers with a PNG
    let data = canvas.toDataURL("image/webp", quality);
    if (!data.startsWith("data:image/webp")) data = canvas.toDataURL("image/jpeg", quality);
    if (isScreenshotDataUrl(data)) return { data, mime: data.slice(5, data.indexOf(";")), w: canvas.width, h: canvas.height };
    quality -= 0.15;
    if (quality < 0.5) {
      quality = 0.85;
      scale *= 0.75;
    }
  }
  return null;
}

