/**
 * Messages of Notefox to who uses it. The server gives the same list to everybody: which ones are for this person is decided
 * here, so language, system, version and account are never sent. What was closed stays on this device, out of the
 * synchronisation and of the exports.
 */
import { API_CODE, type NotefoxApi } from "./api";
import type { KeyValueStore } from "./storage";

export type MessageKind = "news" | "warning" | "important";
export type MessageProduct = "firefox" | "chrome" | "edge" | "safari" | "web" | "mobile" | "desktop";
export type MessageSystem = "windows" | "macos" | "linux" | "android" | "ios";

export interface ServerMessage {
  id: number;
  kind: MessageKind;
  /** Empty lists are for everybody */
  products: string[];
  systems: string[];
  languages: string[];
  account: "all" | "with" | "without";
  /** From one to the other, both included. null: no limit */
  "version-min": string | null;
  "version-max": string | null;
  start: string | null;
  end: string | null;
  url: string | null;
  /** Always plain text */
  texts: Record<string, { title: string; text: string; button: string }>;
}

/** Who is reading, known only here */
export interface MessageReader { product: MessageProduct; system: MessageSystem | null; version: string; language: string; hasAccount: boolean }

/** A message in the language of the person. Without an address there is nothing to open */
export interface ReadableMessage { id: number; kind: MessageKind; title: string; text: string; link: { url: string; label: string } | null }

const FIELDS = ["id", "kind", "products", "systems", "languages", "account", "version-min", "version-max", "start", "end", "url", "texts"];
const VERSION = /^\d+(\.\d+)*$/;
const isObject = (value: unknown): value is Record<string, unknown> => typeof value === "object" && value !== null && !Array.isArray(value);
const isList = (value: unknown): value is string[] => Array.isArray(value) && value.every((item) => typeof item === "string");
const isText = (value: unknown): value is string => typeof value === "string";

/** A message with something this version does not know can have a condition which nobody would respect: it is not shown */
function isMessage(value: unknown): value is ServerMessage {
  if (!isObject(value) || Object.keys(value).some((field) => !FIELDS.includes(field))) return false;
  const isOptional = (field: string, isGood: (text: string) => boolean) => value[field] === null || value[field] === undefined || (isText(value[field]) && isGood(value[field]));
  const isDate = (text: string) => !Number.isNaN(Date.parse(text));
  return Number.isSafeInteger(value.id) && ["news", "warning", "important"].includes(value.kind as string) && ["all", "with", "without"].includes(value.account as string)
    && isList(value.products) && isList(value.systems) && isList(value.languages)
    && isOptional("version-min", (text) => VERSION.test(text)) && isOptional("version-max", (text) => VERSION.test(text))
    && isOptional("start", isDate) && isOptional("end", isDate) && isOptional("url", () => true)
    && isObject(value.texts) && Object.values(value.texts).every((text) => isObject(text) && isText(text.title) && isText(text.text)
      && Object.keys(text).every((field) => ["title", "text", "button"].includes(field)) && (text.button === undefined || text.button === null || isText(text.button)));
}

/** 6.10 comes after 6.9, and 6.0 is the same as 6.0.0 */
export function compareVersions(a: string, b: string): number {
  const [first, second] = [a, b].map((version) => version.split(".").map((part) => Number.parseInt(part, 10) || 0));
  for (let i = 0; i < Math.max(first.length, second.length); i++) {
    const difference = (first[i] ?? 0) - (second[i] ?? 0);
    if (difference !== 0) return difference;
  }
  return 0;
}

/** "pt-BR", then "pt" */
const getLanguages = (language: string): string[] => {
  const full = language.toLowerCase().replace(/_/g, "-");
  return [...new Set([full, full.split("-", 1)[0]])];
};

function isFor(message: ServerMessage, reader: MessageReader, now: number): boolean {
  const { products, systems, languages, account, "version-min": min, "version-max": max, start, end } = message;
  return (products.length === 0 || products.includes(reader.product))
    && (systems.length === 0 || (reader.system !== null && systems.includes(reader.system)))
    && (languages.length === 0 || languages.some((language) => getLanguages(reader.language).includes(language.toLowerCase())))
    && (account === "all" || (account === "with") === reader.hasAccount)
    && (!min || compareVersions(reader.version, min) >= 0) && (!max || compareVersions(reader.version, max) <= 0)
    && (!start || Date.parse(start) <= now) && (!end || now <= Date.parse(end));
}

function translate({ id, kind, url, texts }: ServerMessage, language: string): ReadableMessage | null {
  const byLanguage = new Map(Object.entries(texts).map(([name, text]) => [name.toLowerCase(), text]));
  const text = [...getLanguages(language), "en"].map((name) => byLanguage.get(name)).find((text) => text?.title.trim());
  if (!text) return null;
  let link: ReadableMessage["link"] = null;
  try {
    if (url && new URL(url).protocol === "https:") link = { url, label: (text.button ?? "").trim() };
  } catch {
    // Not an address: there is nothing to open
  }
  return { id, kind, title: text.title.trim(), text: text.text.trim(), link };
}

/** The messages for this person, the first one to show first: the warnings, then the newest */
export function chooseMessages(messages: readonly unknown[], reader: MessageReader, closed: ReadonlySet<number> = new Set(), now = Date.now()): ReadableMessage[] {
  const time = ({ start }: ServerMessage) => (start ? Date.parse(start) : 0);
  return messages.filter(isMessage).filter((message) => !closed.has(message.id) && isFor(message, reader, now))
    .sort((a, b) => Number(b.kind === "warning") - Number(a.kind === "warning") || time(b) - time(a) || b.id - a.id)
    .flatMap((message) => translate(message, reader.language) ?? []);
}

const LIST_KEY = "server-messages";
const CLOSED_KEY = "server-messages-closed";
export const MESSAGES_INTERVAL = 6 * 60 * 60 * 1000;
/** The request did not leave this device: it can be tried again before */
const OFFLINE_INTERVAL = 10 * 60 * 1000;
const MAX_MESSAGES = 20;

export class ServerMessages {
  private messages: unknown[] = [];
  private closed = new Set<number>();
  private next = 0;
  private isLoaded = false;
  private request: Promise<void> | null = null;

  constructor(private api: NotefoxApi, private kv: KeyValueStore, private now: () => number = Date.now) {}

  /**
   * To call when a person opens Notefox, never from the background: it asks for the list at most every six hours.
   * It never fails: without an answer the last list is still good.
   */
  refresh(): Promise<void> {
    this.request ??= this.update().catch(() => undefined).finally(() => { this.request = null; });
    return this.request;
  }

  /** What is in the last list for this person: one at the top of the notes, and one for the window, which is shown only once */
  choose(reader: MessageReader): { notice: ReadableMessage | null; important: ReadableMessage | null } {
    const all = chooseMessages(this.messages, reader, this.closed, this.now());
    return { notice: all.find(({ kind }) => kind !== "important") ?? null, important: all.find(({ kind }) => kind === "important") ?? null };
  }

  /** Never again on this device */
  async close(id: number): Promise<void> {
    this.closed.add(id);
    await this.kv.write({ [CLOSED_KEY]: JSON.stringify([...this.closed]) });
  }

  private async load(): Promise<void> {
    const saved = await this.kv.read([LIST_KEY, CLOSED_KEY]);
    const parse = (text: string | undefined): any => {
      try {
        return JSON.parse(text ?? "null");
      } catch {
        return null;
      }
    };
    const list = parse(saved[LIST_KEY]);
    if (Array.isArray(list?.messages)) this.messages = list.messages;
    if (typeof list?.next === "number") this.next = list.next;
    const closed = parse(saved[CLOSED_KEY]);
    if (Array.isArray(closed)) this.closed = new Set([...closed, ...this.closed]);
    this.isLoaded = true;
  }

  private async update(): Promise<void> {
    if (!this.isLoaded) await this.load();
    const now = this.now();
    // With the clock moved back the next time could be years away
    if (now < this.next && this.next - now <= MESSAGES_INTERVAL) return;
    // The names which a system adds by itself would tell the device, its version and its language
    const answer = await this.api.call("messages", {}, { "User-Agent": "Notefox", "Accept-Language": "*" });
    if (answer.ok) this.messages = Array.isArray(answer.data?.messages) ? answer.data.messages.slice(0, MAX_MESSAGES) : [];
    this.next = now + (answer.code === API_CODE.networkError ? OFFLINE_INTERVAL : MESSAGES_INTERVAL);
    await this.kv.write({ [LIST_KEY]: JSON.stringify({ next: this.next, messages: this.messages }) });
  }
}
