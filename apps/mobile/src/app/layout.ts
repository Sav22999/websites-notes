import { computed, ref } from "vue";
import { isAndroid } from "../native/platform";

const width = ref(innerWidth);
const height = ref(innerHeight);
addEventListener("resize", () => {
  // The keyboard makes the window shorter: that is not another device
  if (innerWidth !== width.value || innerHeight > height.value) height.value = innerHeight;
  width.value = innerWidth;
});

/** One column, two (navigation and list, or navigation and note), three (also the open note next to the list) */
export const columns = computed<1 | 2 | 3>(() => (width.value < 700 || Math.min(width.value, height.value) < 500 ? 1 : width.value < 1000 ? 2 : 3));
export const navigationShape = computed(() => (columns.value === 1 ? "tabs" : isAndroid ? "rail" : "sidebar"));
