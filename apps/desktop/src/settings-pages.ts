export const SETTINGS_PAGES = ["general", "look", "stickies", "shortcuts", "data", "account", "about"] as const;
export type SettingsPage = (typeof SETTINGS_PAGES)[number];
export const PAGE_ICONS: Record<SettingsPage, string> = {
  general: "settings", look: "theme", stickies: "sticky-open", shortcuts: "keyboard", data: "sync", account: "login", about: "info",
};
