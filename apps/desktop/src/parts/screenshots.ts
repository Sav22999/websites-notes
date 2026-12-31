import type { Screenshot } from "@notefox/core";
import type { App } from "../app";
import { blobToDataUrl } from "../notes";
import type { NoteSession } from "../note-session";
import { notify } from "../notify";
import { t, type AppText } from "../texts";
import type { MenuItem } from "@notefox/ui";

export type ShotSource = "area" | "file" | "paste";

export function shotSources({ platform }: App): MenuItem[] {
  return [
    ...(platform.captureArea ? [{ id: "area", label: t("shots.area"), icon: "camera" }] : []),
    { id: "file", label: t("shots.file"), icon: "folder" }, { id: "paste", label: t("shots.paste"), icon: "copy" },
  ];
}

export async function attachBlob(app: App, session: NoteSession, blob: Blob, kind = "image"): Promise<void> {
  const ref = await session.ensureNote();
  const { result } = await app.notes.attachImage(ref, await blobToDataUrl(blob), kind);
  if (result === "too-many") notify(t("shots.tooMany"), undefined, "warning");
  else if (result === "not-valid") notify(t("shots.notValid"), undefined, "warning");
  await session.reload();
}

export async function addShot(app: App, session: NoteSession, source: ShotSource): Promise<void> {
  const { platform } = app;
  try {
    if (source === "area") {
      // The window must not cover what the user wants to capture
      await platform.window.hide();
      const blob = await platform.captureArea!().finally(() => platform.window.focus());
      if (blob) await attachBlob(app, session, blob, "area");
      return;
    }
    const blob = source === "file" ? await platform.pickImage() : await platform.readClipboardImage();
    if (blob) await attachBlob(app, session, blob);
    else if (source === "paste") notify(t("shots.empty"), undefined, "info");
  } catch (error) {
    console.error("[screenshot]", error);
    notify(t("shots.notValid"), undefined, "warning");
  }
}

export function shotName(shot: Screenshot): string {
  const names: Record<string, AppText> = { area: "shots.kind.area", visible: "shots.kind.visible", full: "shots.kind.full" };
  return t(names[shot.kind ?? ""] ?? "shots.kind.image");
}
