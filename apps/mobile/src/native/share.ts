import { Directory, Encoding, Filesystem } from "@capacitor/filesystem";
import { Share } from "@capacitor/share";
import { isNative } from "./platform";

const FOLDER = "shared";

/** The files to share are copies: they are removed the next time */
async function shareFile(name: string, data: string, isText: boolean): Promise<void> {
  await Filesystem.rmdir({ path: FOLDER, directory: Directory.Cache, recursive: true }).catch(() => undefined);
  const { uri } = await Filesystem.writeFile({
    path: `${FOLDER}/${name}`, data, directory: Directory.Cache, recursive: true, ...(isText ? { encoding: Encoding.UTF8 } : {}),
  });
  await run(() => Share.share({ title: name, files: [uri] }));
}

/** Closing the panel of the system is not an error */
async function run(share: () => Promise<unknown>): Promise<void> {
  try {
    await share();
  } catch (error) {
    if (!/cancel/i.test(error instanceof Error ? error.message : String(error))) throw error;
  }
}

export async function shareText(title: string, text: string): Promise<void> {
  await run(() => Share.share({ title, text }));
}

export async function shareImage(dataUrl: string): Promise<void> {
  const [, type = "png", data = ""] = /^data:image\/(\w+);base64,(.*)$/s.exec(dataUrl) ?? [];
  if (data) await shareFile(`notefox-screenshot.${type === "jpeg" ? "jpg" : type}`, data, false);
}

export async function saveTextFile(name: string, content: string): Promise<void> {
  if (isNative) return shareFile(name, content, true);
  const link = document.createElement("a");
  link.href = URL.createObjectURL(new Blob([content], { type: "application/json" }));
  link.download = name;
  link.click();
}
