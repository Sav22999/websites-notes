import { getNoteKind } from "@notefox/core";
import { isNative } from "../native/platform";
import { native } from "../native/plugin";
import { allNotes, store } from "./notefox";

let timer: ReturnType<typeof setTimeout> | undefined;
let last = "";

/** The panel of Share needs the names of the labels and how many notes each address has. Never their text */
export function shareLabelsWithSystem(): void {
  if (!isNative) return;
  clearTimeout(timer);
  timer = setTimeout(() => {
    const counts: Record<string, number> = {};
    for (const { url, archived } of allNotes.value) if (!archived && getNoteKind(url) !== "global") counts[url] = (counts[url] ?? 0) + 1;
    const context = JSON.stringify({
      folders: store.labels("folder").map(({ name }) => name),
      tags: store.labels("tag").map(({ name }) => name),
      counts,
    });
    if (context === last) return;
    last = context;
    void native.setShareContext({ context });
  }, 1000);
}
