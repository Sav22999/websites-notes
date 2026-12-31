/** Pictures in the text of a note: the same rules in every window */
import type { ImageProblem } from "@notefox/ui";
import type { App } from "../app";
import { notify } from "../notify";
import { t } from "../texts";

/** To give to NfNoteText with v-bind */
export function noteImages({ notes }: App) {
  return {
    hasRoomFor: async (length: number) => length <= ((await notes.getFreeSpace()) ?? Number.POSITIVE_INFINITY),
    onImageProblem(problem: ImageProblem) {
      if (problem === "too-large") notify(t("images.tooLarge"), t("images.tooLargeText"), "warning");
      else if (problem === "gone") notify(t("images.gone"), t("images.goneText"), "warning");
      else notify(t("images.notValid"), t("images.notValidText"), "warning");
    },
  };
}
