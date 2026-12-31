/**
 * The Mac app as a person uses it the first time: opens it, writes a note, quits, opens it again and looks for the note on the screen.
 *
 *   node tools/ci/mac.mjs <Notefox.app> <folder of the pictures>
 *
 * It types on the keyboard and uses the data folder of the user, so it refuses to start outside a CI machine.
 */
import { execFileSync, spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { sleep, waitFor } from "./page.mjs";

const [app, pictures] = process.argv.slice(2);
if (!app || !pictures) throw new Error("usage: mac.mjs <Notefox.app> <folder of the pictures>");
if (!process.env.CI) throw new Error("only on a CI machine: it would write in the notes of this computer");
mkdirSync(pictures, { recursive: true });

const TITLE = "Note of the test";
const TEXT = "Written on a Mac which nobody uses";
const folder = mkdtempSync(join(tmpdir(), "notefox-"));
const tool = join(folder, "mac-screen");
execFileSync("swiftc", ["-o", tool, new URL("mac-screen.swift", import.meta.url).pathname], { stdio: "inherit" });

const isRunning = () => spawnSync("pgrep", ["-x", "notefox"]).status === 0;
const system = (what) => execFileSync("osascript", ["-e", `tell application "System Events" to ${what}`], { encoding: "utf8", timeout: 20_000 });
function readScreen(path = join(folder, "now.png")) {
  execFileSync("screencapture", ["-x", "-m", path]);
  return JSON.parse(execFileSync(tool, ["words", path], { encoding: "utf8" }));
}
/** The words on the screen which contain these */
const findOnScreen = (words, seconds) => waitFor(`"${words}" on the screen`, () => readScreen().find(({ text }) => text.includes(words)), seconds);
let step = 0;
async function take(name) {
  await sleep(1500);
  readScreen(join(pictures, `${++step} ${name}.png`));
  console.log(`   screen: ${name}`);
}
async function open() {
  execFileSync("open", ["-n", app, "--args", "-AppleLanguages", "(en)"]);
  await waitFor("the process of the app", isRunning);
  await sleep(2000);
  system('set frontmost of (first process whose bundle identifier is "eu.notefox.desktop") to true');
}
async function quit() {
  system('keystroke "q" using command down');
  await waitFor("the end of the app", () => !isRunning(), 20);
  await sleep(1000);
}

try {
  console.log("First start");
  await open();
  await findOnScreen("Later");
  await take("first start");
  // Again if the first click only gave the window the focus. macOS can refuse the pointer of a program and accept System Events
  for (let attempt = 0; attempt < 4; attempt++) {
    const later = readScreen().find(({ text }) => text.trim() === "Later");
    if (!later) break;
    const place = [later.x, later.y].map(Math.round);
    if (attempt < 2) execFileSync(tool, ["click", ...place.map(String)]);
    else system(`click at {${place}}`);
    await sleep(2000);
  }
  await findOnScreen("All notes");
  console.log("A note");
  system('keystroke "n" using command down');
  await sleep(1500);
  // The cursor starts in the title, Return moves it to the text
  system(`keystroke "${TITLE}"`);
  system("key code 36");
  system(`keystroke "${TEXT}"`);
  await findOnScreen(TEXT, 20);
  await take("note");
  await quit();

  console.log("Second start");
  await open();
  await findOnScreen(TEXT);
  await take("opened again");
  await quit();
  console.log("The note is still there");
} catch (error) {
  console.error(error);
  process.exitCode = 1;
  try {
    console.error("On the screen:", readScreen(join(pictures, "failed.png")).map(({ text }) => text).join(" | "));
  } catch (reason) {
    console.error(`no picture: ${reason.message}`);
  }
}
