/** Every command of the app, once: the menus, the keyboard and the list of the shortcuts come from here. */
import type { MenuEntry, Os } from "./platform";
import { t, type AppText } from "./texts";

export type CommandId =
  | "new-note" | "new-sticky" | "quick-note" | "open-window" | "import" | "export" | "close" | "undo" | "redo" | "find" | "notes" | "sites" | "folders" | "settings"
  | "details" | "larger" | "smaller" | "actual-size" | "sticky" | "open-page" | "copy-link" | "archive" | "delete" | "sync" | "shortcuts" | "website" | "about"
  | "quit" | "open-app" | "minimize" | "maximize";

/** "Mod" is ⌘ on the Mac and Ctrl elsewhere */
export const SHORTCUTS: Partial<Record<CommandId, string>> = {
  "new-note": "Mod+N", "new-sticky": "Mod+Shift+N", "open-window": "Mod+Shift+O", import: "Mod+Shift+I", export: "Mod+Shift+E", close: "Mod+W", undo: "Mod+Z", redo: "Mod+Shift+Z",
  find: "Mod+F", notes: "Mod+1", sites: "Mod+2", folders: "Mod+3", settings: "Mod+,", details: "Mod+Shift+D", larger: "Mod+Plus", smaller: "Mod+-", "actual-size": "Mod+0",
  sticky: "Mod+Shift+S", "copy-link": "Mod+Shift+C", archive: "Mod+Shift+A", delete: "Mod+Backspace", sync: "Mod+R", shortcuts: "Mod+/", quit: "Mod+Q", minimize: "Mod+M",
};

/** Shortcuts of the text of a note: they belong to the editor, here only to be listed */
export const EDITOR_SHORTCUTS: [name: string, keys: string][] = [
  ["format.bold", "Mod+B"], ["format.italic", "Mod+I"], ["format.underline", "Mod+U"], ["format.link", "Mod+K"], ["format.undo", "Mod+Z"], ["format.redo", "Mod+Shift+Z"],
];

type Group = { label: AppText; items: (CommandId | "-")[] };
export const GROUPS: Group[] = [
  { label: "menu.file", items: ["new-note", "new-sticky", "quick-note", "open-window", "-", "import", "export", "-", "sync", "-", "close"] },
  { label: "menu.edit", items: ["undo", "redo", "-", "find"] },
  { label: "menu.view", items: ["notes", "sites", "folders", "-", "details", "-", "larger", "smaller", "actual-size"] },
  { label: "menu.note", items: ["sticky", "open-page", "copy-link", "-", "archive", "delete"] },
  { label: "menu.window", items: ["minimize", "maximize"] },
  { label: "menu.help", items: ["website", "shortcuts", "about"] },
];

export function commandLabel(id: CommandId): string {
  return t(`command.${id}` as AppText);
}

const MAC_KEYS: Record<string, string> = { Mod: "⌘", CommandOrControl: "⌘", Command: "⌘", Control: "⌃", Shift: "⇧", Alt: "⌥", Backspace: "⌫", Plus: "+", Enter: "↩", Space: "Space" };
const PC_KEYS: Record<string, string> = { Mod: "Ctrl", CommandOrControl: "Ctrl", Command: "Super", Control: "Ctrl", Plus: "+", Enter: "↵", Backspace: "Canc" };
const MAC_ORDER = ["Control", "Alt", "Shift", "Mod", "CommandOrControl", "Command"];

/** "⌥⌘N" on the Mac, "Ctrl+Alt+N" elsewhere */
export function showShortcut(shortcut: string | undefined, os: Os): string {
  if (!shortcut) return "";
  const parts = shortcut.split("+");
  if (os !== "mac") {
    const order = ["Mod", "CommandOrControl", "Control", "Alt", "Shift"];
    const sorted = [...parts.slice(0, -1)].sort((a, b) => order.indexOf(a) - order.indexOf(b));
    return [...sorted, parts.at(-1)!].map((key) => PC_KEYS[key] ?? key).join("+");
  }
  const key = parts.pop()!;
  return [...parts.sort((a, b) => MAC_ORDER.indexOf(a) - MAC_ORDER.indexOf(b)), key].map((part) => MAC_KEYS[part] ?? part).join("");
}

/** The command of a key, for the systems where the menus do not listen to the keyboard */
export function commandForKey(event: KeyboardEvent, os: Os): CommandId | null {
  const mod = os === "mac" ? event.metaKey && !event.ctrlKey : event.ctrlKey && !event.metaKey;
  if (!mod || event.altKey) return null;
  let key = event.key.length === 1 ? event.key.toUpperCase() : event.key;
  // On some keyboards "+" and "/" need Shift, on others they do not
  if (key === "+" || key === "=") key = "Plus";
  if (os !== "mac" && key === "Y") return "redo";
  if (os !== "mac" && key === "Delete") key = "Backspace";
  const symbol = !/^[A-Z0-9]$/.test(key);
  for (const [id, shortcut] of Object.entries(SHORTCUTS) as [CommandId, string][]) {
    const parts = shortcut.split("+");
    if (parts.at(-1) !== key) continue;
    if (parts.includes("Shift") === event.shiftKey || (symbol && key !== "Backspace")) return id;
  }
  return null;
}

/** Without the one of "delete": a menu takes the key also while writing, where ⌘⌫ deletes the line */
const accelerator = (id: CommandId) => (id === "delete" ? undefined : SHORTCUTS[id])?.replace("Mod", "CmdOrCtrl").replace("Plus", "=");
const entry = (id: CommandId | "-"): MenuEntry => (id === "-" ? { separator: true } : { id, label: commandLabel(id), accelerator: accelerator(id) });

/** The menu bar of the Mac. Its shortcuts work in every window of the app */
export function buildMacMenu(): MenuEntry[] {
  const groups = GROUPS.map(({ label, items }) => ({ label: t(label), items: items.map(entry) }));
  const [, edit] = groups;
  edit.items.splice(2, 0, { separator: true }, ...(["Cut", "Copy", "Paste", "SelectAll"] as const).map((native) => ({
    native, label: t(({ Cut: "native.cut", Copy: "native.copy", Paste: "native.paste", SelectAll: "native.selectAll" } as const)[native]),
  })));
  return [
    {
      label: "Notefox", items: [
        { id: "about", label: commandLabel("about") }, { separator: true }, entry("settings"), { separator: true }, { native: "Services", label: t("native.services") }, { separator: true },
        { native: "Hide", label: t("native.hide") }, { native: "HideOthers", label: t("native.hideOthers") }, { native: "ShowAll", label: t("native.showAll") }, { separator: true }, entry("quit"),
      ],
    },
    ...groups.map((group) => (group.label === t("menu.help") ? { ...group, items: [entry("website"), entry("shortcuts")] } : group)),
  ];
}

export function buildTrayMenu(): MenuEntry[] {
  return [entry("open-app"), entry("quick-note"), { id: "new-note", label: commandLabel("new-note") }, { separator: true }, { id: "settings", label: commandLabel("settings") }, { id: "quit", label: commandLabel("quit") }]
    .map((item) => ({ ...item, accelerator: undefined }));
}
