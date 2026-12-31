/** Messages of Notefox. The list is asked when a person comes to the main window, never from the background; who they are for is decided here. */
import type { ReadableMessage } from "@notefox/core";
import { locale } from "@notefox/ui";
import { onBeforeUnmount, onMounted, shallowRef, watch } from "vue";
import type { App } from "./app";
import type { Service } from "./engine/service";

const SYSTEMS = { mac: "macos", windows: "windows", linux: "linux" } as const;

/** An important message never covers another window or a menu, and never takes the keyboard from who is writing */
function canInterrupt(): boolean {
  return document.hasFocus() && !document.activeElement?.matches("input, textarea, select, [contenteditable='true']")
    && !document.querySelector("[role='dialog'], [role='menu'], .nf-popover");
}

export function useServerMessages({ platform, state, engine }: App & { engine: Service }) {
  const { messages } = engine;
  /** At the top of all the notes */
  const notice = shallowRef<ReadableMessage | null>(null);
  /** In a window, only once */
  const important = shallowRef<ReadableMessage | null>(null);
  let isReady = false;

  function choose(): void {
    if (!isReady) return;
    const next = messages.choose({
      product: "desktop", system: SYSTEMS[platform.os], version: platform.version, language: locale.value, hasAccount: state.account !== null,
    });
    notice.value = next.notice;
    if (important.value || !next.important || !canInterrupt()) return;
    important.value = next.important;
    void messages.close(next.important.id);
  }

  async function visit(): Promise<void> {
    if (!state.settings.welcomed) return;
    // Some messages are only for who has an account, or only for who has not
    await engine.accountLoaded;
    await messages.refresh();
    isReady = true;
    choose();
  }

  async function close(message: ReadableMessage): Promise<void> {
    await messages.close(message.id);
    choose();
  }

  platform.window.onFocus((focused) => { if (focused) void visit(); });
  onMounted(() => { if (document.hasFocus()) void visit(); });
  watch(() => state.settings.welcomed, () => void visit());
  watch([locale, () => state.account !== null], choose);
  // What was waiting for the end of a text or for another window to close
  const leave = () => setTimeout(choose, 300);
  document.addEventListener("focusout", leave);
  onBeforeUnmount(() => document.removeEventListener("focusout", leave));

  return { notice, important, close };
}
