import { nextTick, onBeforeUnmount, ref, watch, type Ref } from "vue";

const MARGIN = 8;

/** Place something above or below its button, inside the window, and close it with Esc or a click outside */
export function useFloating(open: Ref<boolean>, anchor: Ref<HTMLElement | undefined>, floating: Ref<HTMLElement | undefined>, close: () => void) {
  const position = ref({ left: "0px", top: "0px", maxHeight: "none" });
  let stop: AbortController | undefined;

  function place() {
    if (!anchor.value || !floating.value) return;
    const button = anchor.value.getBoundingClientRect();
    const { offsetWidth: width, scrollHeight: height } = floating.value;
    const above = button.top - MARGIN * 2;
    const below = window.innerHeight - button.bottom - MARGIN * 2;
    const goesAbove = height > below && above > below;
    const space = Math.max(120, goesAbove ? above : below);
    const shown = Math.min(height, space);
    position.value = {
      left: `${Math.max(MARGIN, Math.min(button.left, window.innerWidth - width - MARGIN))}px`,
      top: `${goesAbove ? button.top - MARGIN - shown : button.bottom + MARGIN}px`,
      maxHeight: `${space}px`,
    };
  }

  watch(open, async (isOpen) => {
    stop?.abort();
    if (!isOpen) return;
    stop = new AbortController();
    const { signal } = stop;
    await nextTick();
    place();
    window.addEventListener("resize", place, { signal });
    window.addEventListener("pointerdown", (event) => {
      const target = event.target as Node;
      if (!floating.value?.contains(target) && !anchor.value?.contains(target)) close();
    }, { signal, capture: true });
    window.addEventListener("keydown", (event) => {
      if (event.key !== "Escape") return;
      event.stopPropagation();
      event.preventDefault();
      close();
      anchor.value?.querySelector<HTMLElement>("button")?.focus();
    }, { signal, capture: true });
  }, { immediate: true });
  onBeforeUnmount(() => stop?.abort());
  return { position, place };
}
