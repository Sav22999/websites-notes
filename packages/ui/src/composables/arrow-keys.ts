import { onBeforeUnmount, watch, type Ref } from "vue";

const PRESSABLE = "button:not(:disabled),a[href]";
/** Here the arrows already have a meaning */
const KEEPS_ARROWS = "input,textarea,select,[contenteditable='true'],[role='radio'],[role='slider']";

/**
 * With a panel open, the arrows go through what can be pressed in it, also when the focus is still elsewhere:
 * Safari does not give it to a button which is clicked, and the text of a note keeps it on purpose.
 */
export function useArrowKeys(open: Ref<boolean>, panel: Ref<HTMLElement | undefined>): void {
  let stop: AbortController | undefined;

  function onKeyDown(event: KeyboardEvent) {
    const { key } = event;
    const isVertical = key === "ArrowDown" || key === "ArrowUp";
    if ((!isVertical && !["ArrowLeft", "ArrowRight", "Home", "End"].includes(key)) || event.metaKey || event.ctrlKey || event.altKey || event.shiftKey || !panel.value) return;
    const items = Array.from(panel.value.querySelectorAll<HTMLElement>(PRESSABLE)).filter((item) => item.offsetParent !== null);
    const focused = panel.value.contains(document.activeElement) ? document.activeElement : null;
    if (!items.length || focused?.matches(KEEPS_ARROWS)) return;
    const current = items.find((item) => item === focused);
    let next: HTMLElement | undefined;
    if (key === "Home" || key === "End") next = current && items[key === "Home" ? 0 : items.length - 1];
    else if (!current) next = isVertical ? items[key === "ArrowDown" ? 0 : items.length - 1] : undefined;
    else next = findNext(items, current, key);
    // To the side of a list there is nothing: the arrow can be for who opened the panel, like the next menu of a bar
    if (!next && !isVertical) return;
    event.preventDefault();
    event.stopPropagation();
    next?.focus();
  }

  watch(open, (isOpen) => {
    stop?.abort();
    if (!isOpen) return;
    stop = new AbortController();
    window.addEventListener("keydown", onKeyDown, { signal: stop.signal, capture: true });
  }, { immediate: true });
  onBeforeUnmount(() => stop?.abort());
}

/** The nearest one in the direction of the arrow, as they are drawn: the same rule is good for a list and for the colours in rows */
function findNext(items: HTMLElement[], current: HTMLElement, key: string): HTMLElement | undefined {
  const from = current.getBoundingClientRect();
  const distances = items.flatMap((item) => {
    const to = item.getBoundingClientRect();
    const across = (to.left + to.right - from.left - from.right) / 2;
    const down = (to.top + to.bottom - from.top - from.bottom) / 2;
    const isSameRow = Math.abs(down) < Math.min(from.height, to.height) / 2;
    if (key === "ArrowDown" || key === "ArrowUp") return !isSameRow && down > 0 === (key === "ArrowDown") ? [{ item, far: Math.abs(down) * 1000 + Math.abs(across) }] : [];
    return isSameRow && across !== 0 && across > 0 === (key === "ArrowRight") ? [{ item, far: Math.abs(across) }] : [];
  });
  return distances.sort((a, b) => a.far - b.far)[0]?.item;
}
