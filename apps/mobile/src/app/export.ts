import { ref } from "vue";
import { createBackup, getBackupName } from "@notefox/core";
import { saveTextFile } from "../native/share";
import { text } from "../texts";
import { showMessage } from "./messages";
import { screenshots, store } from "./notefox";

/** File with everything which is on this device */
export function useExport() {
  const isBusy = ref(false);
  async function run() {
    isBusy.value = true;
    try {
      const isSaved = await saveTextFile(getBackupName(store), JSON.stringify(await createBackup(store, screenshots)));
      if (isSaved) showMessage({ kind: "success", title: text("export.saved") });
    } catch {
      showMessage({ kind: "danger", title: text("export.failed") });
    } finally {
      isBusy.value = false;
    }
  }
  return { isBusy, run };
}
