/**
 * The merge is automatic and the newest version of a note wins. The other one stays on this device for 30 days
 * (never in the snapshot), so that the user can restore it or join it to the note.
 */
import { parseSnapshotDate } from "./dates";
import type { Note } from "./types";

export const VERSIONS_MAX_AGE = 30 * 24 * 60 * 60 * 1000;
export const VERSIONS_MAX = 200;

export interface NoteVersion {
  url: string;
  id: string;
  note: Note;
  /** When it was put aside, as a date of the snapshot */
  at: string;
  /** conflict: changed on two devices. removed: it disappeared from the server without being deleted. replaced: by the user */
  reason: "conflict" | "removed" | "replaced";
  /** Where the version was written, for the conflicts */
  origin?: "this-device" | "other-device";
}

export function pruneVersions(versions: NoteVersion[], now: number): NoteVersion[] {
  return versions
    .filter((version) => now - parseSnapshotDate(version.at) <= VERSIONS_MAX_AGE)
    .sort((a, b) => parseSnapshotDate(b.at) - parseSnapshotDate(a.at))
    .slice(0, VERSIONS_MAX);
}
