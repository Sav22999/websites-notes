/** Backup in a file: same format of the add-on, so that a file of one client can be imported in the others. */
import { applyImport, detectImportConflicts, removeNotesFoundIn, type ImportChoice, type ImportConflict, type ImportStats } from "./import-notes";
import { normalizeLabelsRegistry, setLabel } from "./labels";
import type { ScreenshotStore } from "./screenshots";
import type { NoteStore } from "./store";
import type { Snapshot, Websites } from "./types";

export interface ImportPlan {
  conflicts: (ImportConflict & { archived: boolean })[];
  newCount: number;
  identicalCount: number;
  /** Used by applyBackup() */
  backup: Snapshot;
}

export async function createBackup(store: NoteStore, screenshots?: ScreenshotStore): Promise<Snapshot> {
  const snapshot = store.buildSnapshot();
  return {
    ...snapshot,
    settings: snapshot.settings ?? {},
    "websites-archive": snapshot["websites-archive"] ?? {},
    "labels-registry": normalizeLabelsRegistry(snapshot["labels-registry"]),
    "last-update": snapshot["last-update"] ?? store.date(),
    "deleted-notes": undefined,
    attachments: (await screenshots?.exportImages()) ?? {},
  };
}

/** "notefox-2026-12-31.json" */
export const getBackupName = (store: NoteStore) => `notefox-${store.date().slice(0, 10)}.json`;

/** null when the text is not a backup of Notefox */
export function readBackup(text: string): Snapshot | null {
  try {
    const backup = JSON.parse(text);
    if (!backup || typeof backup !== "object" || Array.isArray(backup)) return null;
    return backup.notefox && typeof backup.notefox === "object" && backup.websites && typeof backup.websites === "object" ? backup : null;
  } catch {
    return null;
  }
}

function getSides(store: NoteStore, backup: Snapshot): Record<"active" | "archive", { existing: Websites; imported: Websites; removedCount: number }> {
  const { websites = {}, "websites-archive": archive = {} } = store.buildSnapshot();
  // A note which is already here, only on the other side of the archive, is not a new note
  const active = removeNotesFoundIn(backup.websites, archive);
  const archived = removeNotesFoundIn(backup["websites-archive"], websites);
  return {
    active: { existing: websites, imported: active.websites, removedCount: active.removedCount },
    archive: { existing: archive, imported: archived.websites, removedCount: archived.removedCount },
  };
}

const ARCHIVE_PREFIX = "archive\u0000";

/** What the import would do, before doing it */
export function planImport(store: NoteStore, backup: Snapshot): ImportPlan {
  const sides = getSides(store, backup);
  const active = detectImportConflicts(sides.active.existing, sides.active.imported);
  const archive = detectImportConflicts(sides.archive.existing, sides.archive.imported);
  return {
    backup,
    conflicts: [
      ...active.conflicts.map((conflict) => ({ ...conflict, archived: false })),
      ...archive.conflicts.map((conflict) => ({ ...conflict, key: ARCHIVE_PREFIX + conflict.key, archived: true })),
    ],
    newCount: active.newCount + archive.newCount,
    identicalCount: active.identicalCount + archive.identicalCount + sides.active.removedCount + sides.archive.removedCount,
  };
}

export async function applyBackup(
  store: NoteStore, screenshots: ScreenshotStore | undefined, plan: ImportPlan, choices: Map<string, ImportChoice>, defaultChoice: ImportChoice,
): Promise<ImportStats> {
  const { backup } = plan;
  // The images first: a note must never refer to an image which is not there
  await screenshots?.importImages(backup.attachments);
  const sides = getSides(store, backup);
  const archiveChoices = new Map(Array.from(choices).filter(([key]) => key.startsWith(ARCHIVE_PREFIX)).map(([key, choice]) => [key.slice(ARCHIVE_PREFIX.length), choice]));
  const active = applyImport(sides.active.existing, sides.active.imported, choices, defaultChoice);
  const archive = applyImport(sides.archive.existing, sides.archive.imported, archiveChoices, defaultChoice);

  const imported = normalizeLabelsRegistry(backup["labels-registry"]);
  let labels = normalizeLabelsRegistry(store.buildSnapshot()["labels-registry"]);
  imported.tags.forEach((tag) => (labels = setLabel(labels, "tag", tag, true, store.date())));
  imported.folders.forEach((folder) => (labels = setLabel(labels, "folder", folder, true, store.date())));

  store.replaceAll({ websites: active.websites, archive: archive.websites, labels, settings: backup.settings });
  return {
    imported: active.stats.imported + archive.stats.imported,
    overwritten: active.stats.overwritten + archive.stats.overwritten,
    skipped: active.stats.skipped + archive.stats.skipped,
    merged: active.stats.merged + archive.stats.merged,
    unchanged: active.stats.unchanged + archive.stats.unchanged + sides.active.removedCount + sides.archive.removedCount,
  };
}
