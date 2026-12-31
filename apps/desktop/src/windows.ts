/** Names of the messages between the windows of the app */
export const MESSAGES = {
  /** A command of the menu for the window in use */
  command: "command",
  /** A window came to the front: the menu bar works on it */
  focus: "window-focus",
  showNote: "show-note",
  /** Open the quick note, from wherever it was asked */
  openQuick: "open-quick",
  /** The quick note is about to be shown again */
  quickShown: "quick-shown",
  /** The program is about to end: what is being written has to be saved */
  beforeQuit: "before-quit",
} as const;

/** Commands on the window in use. All the others belong to the main window, which comes to the front */
export const WINDOW_COMMANDS = ["close", "undo", "redo", "minimize", "maximize", "details", "sticky", "open-page", "copy-link", "archive", "delete"] as const;
