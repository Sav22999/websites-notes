import { ref } from "vue";
import { prepareImage, type NoteRef } from "@notefox/core";
import { text } from "../texts";
import { showMessage } from "./messages";
import { screenshots } from "./notefox";

/** Attach pictures chosen by the user or taken with the camera */
export function useAttachments(note: () => NoteRef | undefined) {
  const input = ref<HTMLInputElement>();
  const isBusy = ref(false);

  async function attach(event: Event) {
    const field = event.target as HTMLInputElement;
    const files = Array.from(field.files ?? []);
    field.value = "";
    isBusy.value = true;
    try {
      for (const file of files) {
        const image = await prepareImage(file).catch(() => null);
        const target = note();
        if (!target) return;
        const result = image ? await screenshots.attach(target, image) : "not-valid";
        if (result === "too-many") showMessage({ kind: "warning", title: text("image.tooMany") });
        if (result === "not-valid") showMessage({ kind: "warning", title: text("image.notValid") });
        if (result !== "attached") return;
      }
    } finally {
      isBusy.value = false;
    }
  }
  return { input, isBusy, attach, choose: () => input.value?.click() };
}
