import { nextTick, onBeforeUnmount, ref, watch, type Ref } from "vue";

const MARGIN = 8;

interface FloatingOptions {
  /** Distance from the button */
  gap?: number;
  /** The panel scrolls when it would be taller, even if there is more room */
  maxHeight?: number;
  /** At least as wide as the button */
  matchWidth?: boolean;
}

/** The button scrolled out of the window or out of the part of the page which contains it */
function isOutOfSight(element: HTMLElement): boolean {
  let { top, left, bottom, right } = element.getBoundingClientRect();
  const clip = (box: { top: number; left: number; bottom: number; right: number }) => {
    top = Math.max(top, box.top);
    left = Math.max(left, box.left);
    bottom = Math.min(bottom, box.bottom);
    right = Math.min(right, box.right);
  };
  clip({ top: 0, left: 0, bottom: window.innerHeight, right: window.innerWidth });
  for (let parent = element.parentElement; parent; parent = parent.parentElement) {
    if (getComputedStyle(parent).overflowY !== "visible") clip(parent.getBoundingClientRect());
  }
  return bottom <= top || right <= left;
}

/** Place something above or below its button, always inside the window, and close it with Esc, a click outside or when the button goes out of sight */
export function useFloating(
  open: Ref<boolean>, anchor: Ref<HTMLElement | undefined>, floating: Ref<HTMLElement | undefined>, close: () => void,
  { gap = MARGIN, maxHeight = Infinity, matchWidth = false }: FloatingOptions = {},
) {
  const position = ref({ left: "0px", top: "0px", maxHeight: "none" });
  let stop: AbortController | undefined;

  function place() {
    if (!anchor.value || !floating.value) return;
    if (isOutOfSight(anchor.value)) return close();
    const button = anchor.value.getBoundingClientRect();
    // Before measuring: a wider panel can be shorter
    if (matchWidth) floating.value.style.minWidth = `${Math.min(button.width, window.innerWidth - MARGIN * 2)}px`;
    const { offsetWidth: width, scrollHeight: height } = floating.value;
    const above = button.top - gap - MARGIN;
    const below = window.innerHeight - button.bottom - gap - MARGIN;
    const wanted = Math.min(height, maxHeight);
    const goesAbove = wanted > below && above > below;
    const room = Math.max(0, Math.min(maxHeight, goesAbove ? above : below));
    const left = getComputedStyle(anchor.value).direction === "rtl" ? button.right - width : button.left;
    position.value = {
      left: `${Math.max(MARGIN, Math.min(left, window.innerWidth - width - MARGIN))}px`,
      top: `${goesAbove ? button.top - gap - Math.min(wanted, room) : button.bottom + gap}px`,
      maxHeight: `${room}px`,
    };
  }

  const focusButton = () => anchor.value?.querySelector<HTMLElement>("button")?.focus({ preventScroll: true });

  watch(open, async (isOpen) => {
    stop?.abort();
    // The panel is still there: the focus goes back to the button instead of being lost with it
    if (!isOpen) return void (floating.value?.contains(document.activeElement) && focusButton());
    stop = new AbortController();
    const { signal } = stop;
    await nextTick();
    if (signal.aborted) return;
    place();
    // The content can grow or shrink while it is open
    const observer = new ResizeObserver(place);
    if (floating.value) observer.observe(floating.value);
    signal.addEventListener("abort", () => observer.disconnect());
    window.addEventListener("resize", place, { signal });
    window.addEventListener("scroll", (event) => {
      if (!floating.value?.contains(event.target as Node)) place();
    }, { signal, capture: true, passive: true });
    window.addEventListener("pointerdown", (event) => {
      const target = event.target as Node;
      if (!floating.value?.contains(target) && !anchor.value?.contains(target)) close();
    }, { signal, capture: true });
    window.addEventListener("keydown", (event) => {
      if (event.key !== "Escape") return;
      event.stopPropagation();
      event.preventDefault();
      // Who is writing keeps the caret in the text
      if (!document.activeElement || document.activeElement === document.body) focusButton();
      close();
    }, { signal, capture: true });
  }, { immediate: true });
  onBeforeUnmount(() => stop?.abort());
  return { position, place };
}
