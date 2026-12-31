import { onBeforeUnmount, onMounted, ref, type Ref } from "vue";
import { useApp } from "./app";
import { commandForKey, type CommandId } from "./commands";
import { MESSAGES } from "./windows";

export function useWindowWidth(): Ref<number> {
  const width = ref(innerWidth);
  const update = () => { width.value = innerWidth; };
  onMounted(() => addEventListener("resize", update));
  onBeforeUnmount(() => removeEventListener("resize", update));
  return width;
}

/** ⌘⌫ and Ctrl+⌫ delete the line or the word while writing: they must not take the whole note */
export function isWriting(element: Element | null = document.activeElement): boolean {
  return element !== null && element.closest('input, textarea, select, [contenteditable="true"]') !== null;
}

/**
 * The commands reach a window from three places: the menu bar of the Mac, through the main window, the keyboard
 * where there is no menu bar, and the buttons.
 */
export function useCommands(run: (id: CommandId) => void): void {
  const { platform } = useApp();
  const hasMenuBar = platform.isNative && platform.os === "mac";
  let stop: (() => void) | undefined;
  const onKey = (event: KeyboardEvent) => {
    if (event.defaultPrevented) return;
    const id = commandForKey(event, platform.os);
    // The menu bar has its own shortcuts, but for the one which depends on where the focus is
    if (!id || (hasMenuBar && id !== "delete") || (id === "delete" && isWriting())) return;
    // Undo and Redo of the text belong to the editor and to the fields
    if (id === "undo" || id === "redo") return;
    event.preventDefault();
    run(id);
  };
  onMounted(async () => {
    addEventListener("keydown", onKey);
    stop = await platform.listen<CommandId>(MESSAGES.command, run);
  });
  onBeforeUnmount(() => {
    removeEventListener("keydown", onKey);
    stop?.();
  });
}

/** Undo in a field is the one of the system, in a note it is the one of the editor */
export function undoOrRedo(id: "undo" | "redo", editor?: { undo(): void; redo(): void } | null): void {
  const focused = document.activeElement;
  if (focused instanceof HTMLInputElement || focused instanceof HTMLTextAreaElement || !editor) document.execCommand(id);
  else editor[id]();
}
