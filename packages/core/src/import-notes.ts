// Ported from the Notefox add-on (js/definitions.js): the notes of a backup are compared with the ones of this device
// in the same way, so that importing the same file gives the same result in every client.
import { formatSnapshotDate, parseSnapshotDate } from "./dates";
import { createId } from "./ids";
import { getNoteTags } from "./labels";
import { migrateEntryToAllNotes } from "./model";
import { cleanNoteHtml } from "./note-html";
import type { Note, WebsiteEntry, Websites } from "./types";

const SIMILARITY_THRESHOLD = 0.3;
const copy = <T>(value: T): T => (value === undefined || value === null ? ({} as T) : JSON.parse(JSON.stringify(value)));
const has = (object: object, key: string) => Object.prototype.hasOwnProperty.call(object, key);

export type ImportChoice = "skip" | "overwrite" | "merge";

export interface ImportConflict {
  key: string;
  url: string;
  existingIndex: number;
  importedIndex: number;
  existingNote: Note;
  importedNote: Note;
}

export interface ImportStats { imported: number; overwritten: number; skipped: number; merged: number; unchanged: number }

/** A file may contain anything: what is not a note is left out, and an unexpected value does not stop the import */
export function cleanWebsitesForImport(websites: any): Websites {
  const result: Websites = {};
  if (!websites || typeof websites !== "object" || Array.isArray(websites)) return result;
  for (const url of Object.keys(websites)) {
    if (url === "__proto__" || !websites[url] || typeof websites[url] !== "object" || Array.isArray(websites[url])) continue;
    const entry = migrateEntryToAllNotes(copy(websites[url]));
    entry["all-notes"] = entry["all-notes"].filter((note: any) => note && typeof note === "object" && !Array.isArray(note));
    for (const note of entry["all-notes"]) {
      for (const field of ["notes", "title", "content", "last-update", "tag-folder", "tag-colour"]) {
        if (note[field] === undefined || typeof note[field] === "string") continue;
        if (typeof note[field] === "number") note[field] = String(note[field]);
        else delete note[field];
      }
      note["tags-text"] = Array.isArray(note["tags-text"]) ? note["tags-text"].filter((tag: any) => typeof tag === "string") : [];
    }
    result[url] = entry;
  }
  return result;
}

const normalizeColour = (colour: unknown) => (typeof colour === "string" && colour.trim().toLowerCase()) || "none";

function getComparable(note: Note, entryColour: unknown): string {
  const text = (field: string) => (typeof note[field] === "string" ? note[field].replace(/\r\n/g, "\n").trim() : "");
  const colour = normalizeColour(note["tag-colour"]);
  const attachments = (Array.isArray(note.attachments) ? note.attachments : []).map((item: any) => item?.id).filter((id: any) => typeof id === "string");
  return JSON.stringify([
    typeof note.title === "string" ? note.title.trim() : "", text("notes"), colour !== "none" ? colour : normalizeColour(entryColour),
    typeof note["tag-folder"] === "string" ? note["tag-folder"].trim() : "", getNoteTags(note).sort(), text("content"), attachments.sort().join(","),
  ]);
}

/** Copy of the notes to import without the ones which are the same in the other store (notes and archive) */
export function removeNotesFoundIn(importedWebsites: any, otherWebsites: any): { websites: Websites; removedCount: number } {
  const websites = cleanWebsitesForImport(importedWebsites);
  const others = cleanWebsitesForImport(otherWebsites);
  let removedCount = 0;
  for (const url of Object.keys(websites)) {
    if (!has(others, url)) continue;
    const available = others[url]["all-notes"]!.map((note) => getComparable(note, others[url]["tag-colour"]));
    const notes = websites[url]["all-notes"]!.filter((note) => {
      const found = available.indexOf(getComparable(note, websites[url]["tag-colour"]));
      if (found === -1) return true;
      available.splice(found, 1);
      removedCount++;
      return false;
    });
    if (notes.length === 0) delete websites[url];
    else websites[url]["all-notes"] = notes;
  }
  return { websites, removedCount };
}

function decodeEntities(text: string): string {
  const fromCode = (code: number, original: string) => (code <= 0x10ffff ? String.fromCodePoint(code) : original);
  return text
    .replace(/&nbsp;/gi, " ").replace(/&quot;/gi, '"').replace(/&#39;|&#x27;|&apos;/gi, "'").replace(/&lt;/gi, "<").replace(/&gt;/gi, ">")
    .replace(/&#(\d+);/g, (match, code) => fromCode(parseInt(code, 10), match))
    .replace(/&#x([0-9a-f]+);/gi, (match, code) => fromCode(parseInt(code, 16), match))
    .replace(/&amp;/gi, "&");
}

export function htmlToLines(html: string | undefined): string[] {
  if (typeof html !== "string" || html.trim() === "") return [];
  let text = html.replace(/\r\n/g, "\n").replace(/\r/g, "\n")
    .replace(/<(div|p|li|h[1-6]|blockquote)[^>]*>\s*<br\s*\/?>\s*<\/\1>/gi, "\n")
    // A block starts on its own line, also after some text
    .replace(/<(ul|ol|div|p|h[1-6]|blockquote|pre)[^>]*>/gi, "\u0001")
    .replace(/<li[^>]*>/gi, "• ").replace(/<br\s*\/?>/gi, "\n").replace(/<hr\s*\/?>/gi, "\n---\n")
    .replace(/<\/(div|p|li|tr|h[1-6]|blockquote|pre)>/gi, "\n").replace(/<[^>]+>/g, "")
    .replace(/([^\n\u0001])\u0001+/g, "$1\n").replace(/\u0001/g, "");
  text = decodeEntities(text);
  if (text.endsWith("\n")) text = text.slice(0, -1);
  return text === "" ? [] : text.split("\n");
}

const getFirstLine = (html: string | undefined) => htmlToLines(html).map((line) => line.trim()).find((line) => line !== "")?.toLowerCase() ?? "";

/** Pairs of adjacent words: unlike single words, different notes hardly share them */
function getShingles(note: Note): Set<string> {
  const text = ((note.title || "") + " " + htmlToLines(note.notes).join(" ")).toLowerCase().replace(/[\u3040-\u30ff\u3400-\u9fff]/g, " $& ");
  const words = text.split(/[\s.,;:!?()"'\[\]{}]+/).filter((word) => word !== "");
  return new Set(words.length < 2 ? words : words.slice(1).map((word, index) => words[index] + " " + word));
}

function getSimilarity(a: Set<string>, b: Set<string>): number {
  if (a.size === 0 && b.size === 0) return 1;
  return (2 * Array.from(a).filter((item) => b.has(item)).length) / (a.size + b.size);
}

interface Match { existing: number; imported: number }

function matchNotes(existingEntry: WebsiteEntry, importedEntry: WebsiteEntry): { identical: Match[]; conflicts: Match[]; added: number[] } {
  const existing = existingEntry["all-notes"]!;
  const imported = importedEntry["all-notes"]!;
  const usedExisting = new Set<number>();
  const usedImported = new Set<number>();
  const pairBy = (getExisting: (note: Note) => string, getImported: (note: Note) => string): Match[] => {
    const pairs: Match[] = [];
    const values = existing.map(getExisting);
    imported.forEach((note, j) => {
      if (usedImported.has(j)) return;
      const value = getImported(note);
      const i = value === "" ? -1 : values.findIndex((other, index) => !usedExisting.has(index) && other === value);
      if (i === -1) return;
      usedExisting.add(i);
      usedImported.add(j);
      pairs.push({ existing: i, imported: j });
    });
    return pairs;
  };
  const getTitle = (note: Note) => (note.title || "").trim().toLowerCase();

  const identical = pairBy((note) => getComparable(note, existingEntry["tag-colour"]), (note) => getComparable(note, importedEntry["tag-colour"]));
  const conflicts = pairBy(getTitle, getTitle);
  conflicts.push(...pairBy((note) => getFirstLine(note.notes), (note) => getFirstLine(note.notes)));

  // The others are the same note only when their text is similar: two unrelated notes are not a conflict
  const left = (notes: Note[], used: Set<number>) => notes.map((note, index) => ({ index, note })).filter(({ index }) => !used.has(index))
    .map(({ index, note }) => ({ index, shingles: getShingles(note) }));
  const remaining = left(imported, usedImported);
  left(existing, usedExisting)
    .flatMap((a) => remaining.map((b) => ({ existing: a.index, imported: b.index, similarity: getSimilarity(a.shingles, b.shingles) })))
    .filter((pair) => pair.similarity >= SIMILARITY_THRESHOLD)
    .sort((a, b) => b.similarity - a.similarity)
    .forEach((pair) => {
      if (usedExisting.has(pair.existing) || usedImported.has(pair.imported)) return;
      usedExisting.add(pair.existing);
      usedImported.add(pair.imported);
      conflicts.push({ existing: pair.existing, imported: pair.imported });
    });
  conflicts.sort((a, b) => a.existing - b.existing || a.imported - b.imported);
  return { identical, conflicts, added: remaining.map(({ index }) => index).filter((index) => !usedImported.has(index)) };
}

export function detectImportConflicts(existingWebsites: any, importedWebsites: any) {
  const existing = cleanWebsitesForImport(existingWebsites);
  const imported = cleanWebsitesForImport(importedWebsites);
  const conflicts: ImportConflict[] = [];
  const newUrls: string[] = [];
  const newNotes: { url: string; importedIndex: number }[] = [];
  let identicalCount = 0;
  let newCount = 0;
  for (const url of Object.keys(imported)) {
    if (!has(existing, url)) {
      newUrls.push(url);
      newCount += Math.max(1, imported[url]["all-notes"]!.length);
      continue;
    }
    const matches = matchNotes(existing[url], imported[url]);
    identicalCount += matches.identical.length;
    matches.conflicts.forEach((pair) => conflicts.push({
      key: `${url}\u0000${pair.existing}\u0000${pair.imported}`, url, existingIndex: pair.existing, importedIndex: pair.imported,
      existingNote: existing[url]["all-notes"]![pair.existing], importedNote: imported[url]["all-notes"]![pair.imported],
    }));
    matches.added.forEach((importedIndex) => newNotes.push({ url, importedIndex }));
    newCount += matches.added.length;
  }
  return { existing, imported, conflicts, newUrls, newNotes, newCount, identicalCount };
}

/** An imported note is a new one, also when a note with the same id has been deleted */
function renewIdentity(note: Note): Note {
  note["note-id"] = createId();
  delete note["moved-at"];
  delete note["move-count"];
  return note;
}

function mergeTextParts(existingText: string | undefined, importedText: string | undefined, separator: string, ignoreCase = false): string {
  const split = (text: string | undefined) => (text || "").split(separator).map((part) => part.trim()).filter((part) => part !== "");
  const key = (part: string) => (ignoreCase ? part.toLowerCase() : part);
  const known = split(existingText);
  if (known.length === 0) return importedText || "";
  const keys = new Set(known.map(key));
  const added = split(importedText).filter((part) => !keys.has(key(part)));
  return added.length === 0 ? existingText! : [existingText, ...added].join(separator);
}

/** The two texts one after the other, the labels and the screenshots of both */
export function mergeTwoNotes(existingNote: Note, importedNote: Note): Note {
  const merged = copy(existingNote);
  const other = copy(importedNote);
  merged.notes = mergeTextParts(merged.notes, other.notes, "<br><br>---<br><br>");
  merged.title = mergeTextParts(merged.title, other.title, " / ", true);

  const tags = new Map<string, string>();
  for (const tag of [...(Array.isArray(merged["tags-text"]) ? merged["tags-text"] : []), ...(Array.isArray(other["tags-text"]) ? other["tags-text"] : [])]) {
    if (typeof tag === "string" && tag.trim() !== "" && !tags.has(tag.trim().toLowerCase())) tags.set(tag.trim().toLowerCase(), tag.trim());
  }
  merged["tags-text"] = Array.from(tags.values());

  const attachments = (Array.isArray(merged.attachments) ? merged.attachments : []).slice();
  for (const item of Array.isArray(other.attachments) ? other.attachments : []) {
    if (item?.id && !attachments.some((existing: any) => existing?.id === item.id)) attachments.push(item);
  }
  if (attachments.length > 0) merged.attachments = attachments;

  if (!merged["tag-folder"] && other["tag-folder"]) merged["tag-folder"] = other["tag-folder"];
  if (normalizeColour(merged["tag-colour"]) === "none" && normalizeColour(other["tag-colour"]) !== "none") merged["tag-colour"] = other["tag-colour"];
  const content = mergeTextParts(merged.content, other.content, "\n---\n");
  if (content !== "") merged.content = content;
  if (other["last-update"] && (!merged["last-update"] || parseSnapshotDate(other["last-update"]) > parseSnapshotDate(merged["last-update"]))) {
    merged["last-update"] = other["last-update"];
  }
  return merged;
}

/**
 * The synchronisation keeps the newest version of an address: what the user chooses to import must be newer
 * than what was there, otherwise the other devices would put the old one back.
 */
function withImportDate(note: Note, existing: Note[]): Note {
  const isNewer = existing.every((other) => parseSnapshotDate(note["last-update"]) > parseSnapshotDate(other["last-update"]));
  return isNewer ? note : { ...note, "last-update": formatSnapshotDate(new Date()) };
}

export function applyImport(
  existingWebsites: any, importedWebsites: any, choices: Map<string, ImportChoice>, defaultChoice: ImportChoice,
): { websites: Websites; stats: ImportStats } {
  const { existing, imported, conflicts, newUrls, newNotes, identicalCount } = detectImportConflicts(existingWebsites, importedWebsites);
  const websites = copy(existing);
  const stats: ImportStats = { imported: 0, overwritten: 0, skipped: 0, merged: 0, unchanged: identicalCount };
  const clean = (note: Note) => (note.notes === undefined ? note : { ...note, notes: cleanNoteHtml(note.notes) });
  // The colour may be on the whole address, in the old backups
  const withColour = (note: Note, url: string) => (
    normalizeColour(note["tag-colour"]) === "none" && normalizeColour(imported[url]["tag-colour"]) !== "none" ? { ...note, "tag-colour": imported[url]["tag-colour"] } : note
  );

  for (const url of newUrls) {
    websites[url] = copy(imported[url]);
    websites[url]["all-notes"] = websites[url]["all-notes"]!.map((note) => clean(renewIdentity(note)));
    stats.imported += Math.max(1, websites[url]["all-notes"]!.length);
  }
  for (const { url, importedIndex } of newNotes) {
    const added = clean(withColour(renewIdentity(copy(imported[url]["all-notes"]![importedIndex])), url));
    websites[url]["all-notes"]!.push(withImportDate(added, websites[url]["all-notes"]!));
    stats.imported++;
  }
  for (const { key, url, existingIndex, importedNote } of conflicts) {
    const choice = choices.get(key) ?? choices.get(url) ?? defaultChoice;
    const notes = websites[url]["all-notes"]!;
    if (choice === "overwrite") {
      // Still the note of this device, with another content
      const replacement: Note = clean(withColour(copy(importedNote), url));
      for (const field of ["note-id", "moved-at", "move-count"]) {
        if (notes[existingIndex][field] !== undefined) replacement[field] = notes[existingIndex][field];
        else delete replacement[field];
      }
      notes[existingIndex] = withImportDate(replacement, [notes[existingIndex]]);
      if (notes.length === 1 && imported[url]["tag-colour"] !== undefined) websites[url]["tag-colour"] = imported[url]["tag-colour"];
      stats.overwritten++;
    } else if (choice === "merge") {
      notes[existingIndex] = withImportDate(clean(mergeTwoNotes(notes[existingIndex], importedNote)), [notes[existingIndex]]);
      if (normalizeColour(websites[url]["tag-colour"]) === "none" && normalizeColour(imported[url]["tag-colour"]) !== "none") {
        websites[url]["tag-colour"] = imported[url]["tag-colour"];
      }
      stats.merged++;
    } else {
      stats.skipped++;
    }
  }
  return { websites, stats };
}

