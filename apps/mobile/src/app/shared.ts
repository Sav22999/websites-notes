import { isNative } from "../native/platform";
import { native, type SharedItem } from "../native/plugin";
import { text } from "../texts";
import { findAddress, readAddress, textToHtml } from "./address";
import { showMessage } from "./messages";
import { open } from "./navigation";
import { store } from "./notefox";
import { settings } from "./settings";

/** What arrives from Share. On iPhone the panel has already asked everything, on Android the new note is opened */
let isReceiving = false;
export async function readShared(): Promise<void> {
  // The start of the app and the event can arrive together
  if (isReceiving) return;
  isReceiving = true;
  await readItems().finally(() => { isReceiving = false; });
}

async function readItems(): Promise<void> {
  if (!isNative) return;
  // At the first start the notes wait for the end of the tutorial
  if (!settings.started) return;
  const { items } = await native.getShared();
  if (!items.length) return;
  let saved = 0;
  for (const item of items) {
    if (item.saved && save(item)) saved++;
    else open({ name: "new-note", from: describe(item) });
  }
  await store.flush();
  await native.removeShared({ ids: items.map(({ id }) => id) });
  if (saved) showMessage({ kind: "success", title: text("note.saved") });
}

function describe({ title, url, text: shared }: SharedItem) {
  const address = url || findAddress(shared);
  // Browsers send the address as the text
  return { address, title, text: shared.replace(address, "").trim() };
}

function save(item: SharedItem): boolean {
  const { kind, color, folder, tags } = item.saved!;
  const key = readAddress(kind, item.url);
  if (key === null) return false;
  store.create(key, kind, { title: item.title, notes: textToHtml(item.text), "tag-colour": color, "tag-folder": folder, "tags-text": tags });
  return true;
}

export async function listenForShared(): Promise<void> {
  if (!isNative) return;
  void native.addListener("shared", () => void readShared());
  await readShared();
}
