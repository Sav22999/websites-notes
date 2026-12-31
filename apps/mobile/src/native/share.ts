import { Directory, Encoding, Filesystem } from "@capacitor/filesystem";
import { Share } from "@capacitor/share";
import { isAndroid, isNative } from "./platform";
import { native } from "./plugin";

const FOLDER = "shared";

/** These files are copies: they are removed the next time */
async function createFile(name: string, data: string, isText: boolean): Promise<string> {
  await Filesystem.rmdir({ path: FOLDER, directory: Directory.Cache, recursive: true }).catch(() => undefined);
  const { uri } = await Filesystem.writeFile({
    path: `${FOLDER}/${name}`, data, directory: Directory.Cache, recursive: true, ...(isText ? { encoding: Encoding.UTF8 } : {}),
  });
  return uri;
}

async function shareFile(name: string, data: string, isText: boolean): Promise<void> {
  const uri = await createFile(name, data, isText);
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

/** true when it is sure that the file was saved. On iPhone "Save to Files" is in the panel of Share; on Android that panel may not have it */
export async function saveTextFile(name: string, content: string): Promise<boolean> {
  if (isNative && isAndroid) return (await native.saveFile({ name, uri: await createFile(name, content, true) })).saved;
  if (isNative) {
    await shareFile(name, content, true);
    return false;
  }
  const link = document.createElement("a");
  link.href = URL.createObjectURL(new Blob([content], { type: "application/json" }));
  link.download = name;
  link.click();
  return false;
}
