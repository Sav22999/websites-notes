import { onUnmounted, ref } from "vue";
import { API_MAX_DATA_SIZE } from "@notefox/core";
import type { ImageProblem, NoteEditor } from "@notefox/ui";
import { text } from "../texts";
import { showMessage } from "./messages";
import { session, store } from "./notefox";

/** A picture never takes the last place of the account: there must still be some for the words */
const ROOM_FOR_WORDS = 50 * 1024;

/** Pictures in the text of a note, where the caret is. The ones chosen with the camera button are attached instead, see images.ts */
export function useNotePictures(editor: () => NoteEditor | undefined) {
  const picker = ref<HTMLInputElement>();
  let isClosed = false;
  onUnmounted(() => { isClosed = true; });

  /** All the notes of an account travel together. Without an account there is no limit */
  function hasRoomFor(length: number): boolean {
    if (!session.value) return true;
    const used = new TextEncoder().encode(JSON.stringify(store.buildSnapshot())).length;
    return used + length <= API_MAX_DATA_SIZE - ROOM_FOR_WORDS;
  }
  function onProblem(problem: ImageProblem): void {
    const [title, about] = ({
      "too-large": ["picture.noRoom", "picture.noRoomText"], "not-valid": ["picture.notInserted", "picture.notValidText"], gone: ["picture.notInserted", "picture.goneText"],
    } as const)[problem];
    showMessage({ kind: "warning", title: text(title), text: text(about) });
  }
  async function insert(event: Event): Promise<void> {
    const field = event.target as HTMLInputElement;
    const files = Array.from(field.files ?? []);
    field.value = "";
    if (files.length === 0) return;
    const isInserted = await editor()?.insertImages(files);
    // The component of the text is not there anymore to say it
    if (!isInserted && isClosed) onProblem("gone");
  }
  return { picker, hasRoomFor, onProblem, insert, choosePicture: () => picker.value?.click() };
}
