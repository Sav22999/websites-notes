/**
 * The Android app on an emulator, as a person uses it the first time: opens it, starts the trial, writes a note, closes it, opens it
 * again and looks for the note. Then the same on a screen as large as the one of a tablet.
 *
 *   node tools/ci/android.mjs <app.apk> <folder of the pictures>
 *
 * The package must be a debug one, the only kind whose page can be driven, built with VITE_TEST_STORE=1: on an emulator there is no
 * Google Play to subscribe with. It must never be given to anyone: it opens without a subscription.
 */
import { spawnSync } from "node:child_process";
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { connectCdp, sleep, waitFor } from "./page.mjs";

const [apk, pictures] = process.argv.slice(2);
if (!apk || !pictures) throw new Error("usage: android.mjs <app.apk> <folder of the pictures>");
mkdirSync(pictures, { recursive: true });

const APP = "eu.notefox.app";
const TITLE = "Note of the test";
const TEXT = "Written on a phone which nobody uses";
const TEXT_FIELD = ".nf-note__text[contenteditable='true']";
const PORT = 9334;

function adb(...args) {
  const { status, stdout, stderr } = spawnSync("adb", args, { maxBuffer: 64 * 1024 * 1024 });
  if (status !== 0) throw new Error(`adb ${args.join(" ")}: ${stderr}${stdout.subarray(0, 500)}`);
  return stdout;
}
const shell = (...args) => adb("shell", ...args).toString().trim();
const findProcess = () => spawnSync("adb", ["shell", "pidof", APP], { encoding: "utf8" }).stdout.trim();

async function open() {
  shell("am", "start", "-W", "-n", `${APP}/.MainActivity`);
  const id = await waitFor("the process of the app", findProcess);
  await waitFor("the web view", () => shell("cat", "/proc/net/unix").includes(`webview_devtools_remote_${id}`), 90);
  adb("forward", `tcp:${PORT}`, `localabstract:webview_devtools_remote_${id}`);
  return connectCdp(PORT);
}
function take(name) {
  const path = join(pictures, `${name}.png`);
  const picture = adb("exec-out", "screencap", "-p");
  writeFileSync(path, picture);
  // adb gives no error when the emulator stops in the middle of a picture
  if (picture.subarray(-8, -4).toString() !== "IEND") throw new Error(`${path} is incomplete: the device stopped while it was taken`);
  console.log(`   screen: ${path}`);
}
async function writeAndFindAgain(device) {
  let step = 0;
  const picture = async (name) => {
    await sleep(1000);
    take(`${device} ${++step} ${name}`);
  };
  console.log(`${device}: first start`);
  let page = await open();
  // An emulator just started has a lot to do
  await page.shows("Skip", 180);
  await picture("first start");
  await page.press("button", "Skip");
  await page.shows("Start the free trial");
  await picture("subscription");
  await page.press("button", "Start the free trial");
  await page.press("button", "Later");
  console.log(`${device}: a note`);
  await page.press("button", "New note");
  await page.press("button", "Global");
  await page.write(".nf-note__title textarea", TITLE);
  await page.write(TEXT_FIELD, TEXT);
  await picture("new note");
  await page.press("button", "Save");
  await page.shows("Saved");
  await picture("saved note");
  page.close();

  // Closed by the system, without a warning: what was saved must be on the disk
  shell("am", "force-stop", APP);
  await waitFor("the end of the app", () => !findProcess(), 20);
  console.log(`${device}: second start`);
  page = await open();
  await page.shows(TITLE);
  await picture("opened again");
  await page.press(".nf-note-card");
  await waitFor("the text of the note", async () => (await page.read(TEXT_FIELD))?.includes(TEXT), 20);
  await picture("note opened again");
  page.close();
  shell("am", "force-stop", APP);
}

try {
  adb("install", "-r", "-t", apk);
  shell("pm", "clear", APP);
  await writeAndFindAgain("phone");
  shell("pm", "clear", APP);
  // 800 x 1280 dp, more than the 600 from which Android calls a device a tablet
  shell("wm", "size", "1600x2560");
  shell("wm", "density", "320");
  await writeAndFindAgain("tablet");
  console.log("The note is still there, on both");
} catch (error) {
  console.error(error);
  process.exitCode = 1;
  try {
    take("failed");
    writeFileSync(join(pictures, "log.txt"), adb("logcat", "-d", "-t", "3000"));
  } catch (reason) {
    console.error(`no picture: ${reason.message}`);
  }
} finally {
  for (const what of ["size", "density"]) spawnSync("adb", ["shell", "wm", what, "reset"]);
}
process.exit();
