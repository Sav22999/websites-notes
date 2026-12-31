// Ported from the Notefox add-on (js/definitions.js): tags and folders, with the date of each change.
// Without it the synchronisation could not tell a label deleted here from one created on another device.
import type { LabelsRegistry, Note, Websites } from "./types";

export type LabelKind = "tag" | "folder";

const sectionOf = (kind: LabelKind) => (kind === "tag" ? "tags" : "folders") as "tags" | "folders";
/** Tags are always lower case, folders keep the case */
export const cleanLabel = (kind: LabelKind, name: string | null | undefined): string => {
  const label = (name ?? "").trim();
  return kind === "tag" ? label.toLowerCase() : label;
};

export function normalizeLabelsRegistry(registry: any): LabelsRegistry {
  const result: LabelsRegistry = { tags: [], folders: [], changes: { tags: {}, folders: {} } };
  if (!registry || typeof registry !== "object") return result;
  (["tag", "folder"] as const).forEach((kind) => {
    const section = sectionOf(kind);
    if (Array.isArray(registry[section])) {
      const names = registry[section].filter((name: unknown) => typeof name === "string").map((name: string) => cleanLabel(kind, name));
      result[section] = Array.from(new Set<string>(names)).filter((name) => name !== "").sort();
    }
    const changes = registry.changes?.[section];
    if (!changes || typeof changes !== "object") return;
    for (const name of Object.keys(changes)) {
      const change = changes[name];
      if (change && typeof change.at === "string") result.changes[section][name] = { at: change.at, deleted: change.deleted === true };
    }
  });
  return result;
}

/** Copy of the registry with the label added or removed at the given date */
export function setLabel(registry: LabelsRegistry, kind: LabelKind, name: string, exists: boolean, date: string): LabelsRegistry {
  const section = sectionOf(kind);
  const label = cleanLabel(kind, name);
  if (label === "" || (exists && registry[section].includes(label))) return registry;
  const names = registry[section].filter((item) => item !== label);
  if (exists) names.push(label);
  return {
    ...registry,
    [section]: names.sort(),
    changes: { ...registry.changes, [section]: { ...registry.changes[section], [label]: { at: date, deleted: !exists } } },
  };
}

export function getNoteTags(note: Note): string[] {
  if (!Array.isArray(note["tags-text"])) return [];
  return Array.from(new Set(note["tags-text"].filter((tag) => typeof tag === "string").map((tag) => cleanLabel("tag", tag)))).filter((tag) => tag !== "");
}

export function getNoteFolder(note: Note): string {
  return typeof note["tag-folder"] === "string" ? note["tag-folder"].trim() : "";
}

/** Labels of the registry and of the notes, with the number of notes that have them */
export function countLabels(kind: LabelKind, registry: LabelsRegistry, ...stores: (Websites | null | undefined)[]): { name: string; count: number }[] {
  const counts = new Map(registry[sectionOf(kind)].map((name) => [name, 0]));
  for (const store of stores) {
    for (const entry of Object.values(store ?? {})) {
      for (const note of entry?.["all-notes"] ?? []) {
        const names = kind === "tag" ? getNoteTags(note) : [getNoteFolder(note)].filter((name) => name !== "");
        names.forEach((name) => counts.set(name, (counts.get(name) ?? 0) + 1));
      }
    }
  }
  return Array.from(counts, ([name, count]) => ({ name, count })).sort((a, b) => a.name.localeCompare(b.name));
}
