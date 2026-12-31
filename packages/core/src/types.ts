/** Shape of the data every Notefox client synchronises. See docs/DATA-FORMAT.md. */
export interface Note {
  title?: string;
  /** HTML, already cleaned with cleanNoteHtml() */
  notes?: string;
  content?: string;
  "note-id"?: string;
  "last-update"?: string;
  "move-count"?: number;
  "moved-at"?: string;
  "tag-colour"?: string;
  "tags-text"?: string[];
  "tag-folder"?: string;
  sticky?: boolean;
  minimized?: boolean;
  pinned?: boolean;
  /** Fields this version does not know: never drop them */
  [field: string]: any;
}

export interface WebsiteEntry {
  type?: number | string;
  domain?: string;
  "all-notes"?: Note[];
  [field: string]: any;
}

export type Websites = Record<string, WebsiteEntry>;

export type DeletedNotes = Record<string, { version: string; moves: number; at: string }>;

export interface LabelsRegistry {
  tags: string[];
  folders: string[];
  changes: {
    tags: Record<string, { at: string; deleted: boolean }>;
    folders: Record<string, { at: string; deleted: boolean }>;
  };
}

export interface Snapshot {
  notefox?: any;
  settings?: any;
  websites?: Websites;
  "websites-archive"?: Websites;
  "sticky-notes"?: any;
  storage?: any;
  "labels-registry"?: any;
  "deleted-notes"?: DeletedNotes;
  "last-update"?: string;
  [section: string]: any;
}
