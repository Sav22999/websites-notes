import { onBeforeUnmount, onMounted, type Ref } from "vue";

const FOCUSABLE = "a[href],button:not(:disabled),input:not(:disabled),select:not(:disabled),textarea:not(:disabled),[contenteditable='true'],[tabindex='0']";

/** Keep the focus inside a window while it is open, then give it back to the button which opened it */
export function useFocusTrap(root: Ref<HTMLElement | undefined>): void {
  const previous = document.activeElement as HTMLElement | null;
  const items = () => Array.from(root.value?.querySelectorAll<HTMLElement>(FOCUSABLE) ?? []).filter((item) => item.offsetParent !== null || item === document.activeElement);

  function onKeyDown(event: KeyboardEvent) {
    if (event.key !== "Tab" || !root.value) return;
    const list = items();
    const first = list[0];
    const last = list[list.length - 1];
    if (!first) return;
    const active = document.activeElement;
    if (!root.value.contains(active) || (event.shiftKey && active === first)) {
      event.preventDefault();
      (event.shiftKey ? last : first).focus();
    } else if (!event.shiftKey && active === last) {
      event.preventDefault();
      first.focus();
    }
  }

  onMounted(() => {
    window.addEventListener("keydown", onKeyDown);
    const wanted = root.value?.querySelector<HTMLElement>("[autofocus]") ?? root.value;
    wanted?.focus({ preventScroll: true });
  });
  onBeforeUnmount(() => {
    window.removeEventListener("keydown", onKeyDown);
    if (previous?.isConnected) previous.focus({ preventScroll: true });
  });
}
