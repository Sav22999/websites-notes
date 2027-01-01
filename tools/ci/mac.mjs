/**
 * The Mac app as a person uses it the first time: opens it, writes a note, quits, opens it again and looks for the note on the screen.
 *
 *   node tools/ci/mac.mjs <Notefox.app> <folder of the pictures> [before | after | update]
 *
 * To try an update: "before" with the old version only writes the note, "after" with the new one looks for it.
 * "update" lets the app find a newer version on the server of update-server.sh, take it and start again by itself. Its folder is in UPDATE_FOLDER.
 *
 * It types on the keyboard and uses the data folder of the user, so it refuses to start outside a CI machine.
 */
import { execFileSync, spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { homedir, tmpdir } from "node:os";
import { join } from "node:path";
import { sleep, waitFor } from "./page.mjs";

const [app, pictures, part] = process.argv.slice(2);
if (!app || !pictures || ![undefined, "before", "after", "update"].includes(part)) throw new Error("usage: mac.mjs <Notefox.app> <folder of the pictures> [before | after | update]");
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
async function pressAt(x, y) {
  execFileSync(tool, ["click", String(Math.round(x)), String(Math.round(y))]);
  await sleep(800);
}
async function quit() {
  system('keystroke "q" using command down');
  await waitFor("the end of the app", () => !isRunning(), 20);
  await sleep(1000);
}

async function writeNote() {
  // Only the notes of a trial can be here: see the check of CI above
  rmSync(join(homedir(), "Library/Application Support/eu.notefox.desktop"), { recursive: true, force: true });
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
}
async function findNote() {
  console.log(part ? "The new version" : "Second start");
  await open();
  const { x, y } = await findOnScreen(TEXT);
  await take("opened again");
  await pressAt(x, y);
  await take("note opened again");
  system('keystroke "," using command down');
  const place = await findOnScreen("Reopen the sticky notes");
  await take("settings");
  // The buttons of the formatting bar are at the end of the page
  await waitFor("the button of the highlighter", () => {
    execFileSync(tool, ["scroll", String(Math.round(place.x)), String(Math.round(place.y)), "-20"]);
    return readScreen().some(({ text }) => text.trim() === "Highlight");
  }, 20);
  await sleep(1000);
  const choice = readScreen().find(({ text }) => text.trim() === "Highlight");
  await pressAt(choice.x, choice.y);
  await take("settings, without the highlighter");
  await quit();

  console.log("Third start");
  await open();
  const card = await findOnScreen(TEXT);
  await pressAt(card.x, card.y);
  await take("formatting bar without the highlighter");
  system('keystroke "f" using command down');
  await sleep(500);
  system('keystroke "Mac"');
  await take("search");
  await quit();
  console.log("The note is still there");
}
async function updateItself() {
  const next = JSON.parse(readFileSync(join(process.env.UPDATE_FOLDER, "update.json"), "utf8")).version;
  const getVersion = () => execFileSync("plutil", ["-extract", "CFBundleShortVersionString", "raw", join(app, "Contents/Info.plist")], { encoding: "utf8" }).trim();
  const old = getVersion();
  console.log("The app finds a new version by itself");
  await open();
  const { x, y } = await findOnScreen("Restart and update", 120);
  await take("ready");
  const first = execFileSync("pgrep", ["-x", "notefox"], { encoding: "utf8" }).trim();
  await pressAt(x, y);
  await waitFor("the new version on the disk", () => getVersion() === next, 120);
  await waitFor("the app which starts again by itself", () => {
    const { stdout } = spawnSync("pgrep", ["-x", "notefox"], { encoding: "utf8" });
    return stdout.trim() && stdout.trim() !== first;
  }, 60);
  console.log(`   ${old} is now ${next}`);
  execFileSync("codesign", ["--verify", "--deep", "--strict", app], { stdio: "inherit" });
  await findOnScreen(TEXT, 60);
  // Not behind the other windows: what is typed has to go to it
  await waitFor("Notefox in front of the other apps", () => /notefox/i.test(system("name of first process whose frontmost is true")), 20);
  await take("started again");
  system('keystroke "," using command down');
  const about = await waitFor("About", () => readScreen().find(({ text }) => text.trim() === "About"), 30);
  await pressAt(about.x, about.y);
  await findOnScreen(next);
  await findOnScreen("latest version", 60);
  await take("the latest");
  await quit();
  console.log("The app updated itself and the note is still there");
}
try {
  if (part !== "after") await writeNote();
  if (part === undefined || part === "after") await findNote();
  if (part === "update") await updateItself();
} catch (error) {
  console.error(error);
  process.exitCode = 1;
  try {
    console.error("On the screen:", readScreen(join(pictures, "failed.png")).map(({ text }) => text).join(" | "));
  } catch (reason) {
    console.error(`no picture: ${reason.message}`);
  }
}
