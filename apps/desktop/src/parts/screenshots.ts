import { getNoteScreenshots, SCREENSHOTS_MAX_PER_NOTE, type Screenshot } from "@notefox/core";
import type { App } from "../app";
import { blobToDataUrl } from "../notes";
import { NoteSession } from "../note-session";
import { notify } from "../notify";
import { t, type AppText } from "../texts";
import type { MenuItem } from "@notefox/ui";

export type ShotSource = "area" | "file" | "paste";

export function shotSources({ platform }: App): MenuItem[] {
  return [
    ...(platform.capture ? [{ id: "area", label: t("shots.area"), icon: "camera" }] : []),
    { id: "file", label: t("shots.file"), icon: "folder" }, { id: "paste", label: t("shots.paste"), icon: "copy" },
  ];
}

/** Every way out says something: an image which was chosen never disappears in silence. True when it is in the note of the session */
export async function attachBlob(app: App, session: NoteSession, blob: Blob, kind = "image"): Promise<boolean> {
  try {
    const image = await blobToDataUrl(blob);
    const { result } = await app.notes.attachImage(await session.ensureNote(), image, kind);
    if (result === "note-missing") await attachToNewNote(app, session, image, kind);
    else if (result === "too-many") notify(t("shots.tooMany"), undefined, "warning");
    else if (result === "not-valid") notify(t("shots.notValid"), undefined, "warning");
    await session.reload();
    return result === "attached";
  } catch (error) {
    console.error("[screenshot]", error);
    notify(t("shots.notSaved"), t("shots.notSavedText"), "danger");
    return false;
  }
}

/** The note was deleted while its image was being chosen: the image goes in a new one, in the same place */
async function attachToNewNote(app: App, { place }: NoteSession, image: string, kind: string): Promise<void> {
  const ref = await NoteSession.draft(app.notes, { ...place }).ensureNote();
  const { result } = await app.notes.attachImage(ref, image, kind);
  if (result === "attached") return notify(t("shots.newNote"), t("shots.newNoteText"), "warning");
  await app.notes.removeEmptyNote(ref);
  notify(t("shots.notValid"), undefined, "warning");
}

/** "not-allowed" when the system does not let the app capture the screen: who calls explains what to do */
export async function addShot(app: App, session: NoteSession, source: ShotSource): Promise<"attached" | "not-allowed" | "nothing"> {
  const { platform } = app;
  // Said before the user draws the area, not after
  if (getNoteScreenshots(session.note.value).length >= SCREENSHOTS_MAX_PER_NOTE) {
    notify(t("shots.tooMany"), undefined, "warning");
    return "nothing";
  }
  let blob: Blob | null;
  try {
    if (source === "area") {
      if (!(await platform.capture!.isAllowed())) return "not-allowed";
      // The window must not cover what the user wants to capture
      await platform.window.hide();
      blob = await platform.capture!.area().finally(() => platform.window.focus());
    } else {
      blob = source === "file" ? await platform.pickImage() : await platform.readClipboardImage();
    }
  } catch (error) {
    console.error("[screenshot]", error);
    if (source === "area") notify(t("shots.failed"), t("shots.failedText"), "danger");
    else notify(t("shots.notValid"), undefined, "warning");
    return "nothing";
  }
  if (!blob) {
    if (source === "paste") notify(t("shots.empty"), undefined, "info");
    return "nothing";
  }
  return (await attachBlob(app, session, blob, source === "area" ? "area" : "image")) ? "attached" : "nothing";
}

export function shotName(shot: Screenshot): string {
  const names: Record<string, AppText> = { area: "shots.kind.area", visible: "shots.kind.visible", full: "shots.kind.full" };
  return t(names[shot.kind ?? ""] ?? "shots.kind.image");
}
