/**
 * The desktop app on Windows and Linux, as a person uses it the first time: opens it, writes a note, quits, opens it again
 * and looks for the note. It drives the package which is given to people, not a special one.
 *
 *   node tools/ci/desktop.mjs <program> <folder of the pictures> [before | after | update]
 *
 * To try an update: "before" with the old version only writes the note, "after" with the new one looks for it.
 *
 * "update" lets the app find a newer version on the server of update-server.sh, take it and start again by itself. Its folder is in UPDATE_FOLDER.
 *
 * It uses the data folder of the user, so it refuses to start outside a CI machine: the notes there could be real ones.
 */
import { execFileSync, spawn, spawnSync } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { connectCdp, openWithWebDriver, sleep, waitFor } from "./page.mjs";
import { takeScreen } from "./screen.mjs";

const [program, pictures, part] = process.argv.slice(2);
if (!program || !pictures || ![undefined, "before", "after", "update"].includes(part)) throw new Error("usage: desktop.mjs <program> <folder of the pictures> [before | after | update]");
if (!process.env.CI) throw new Error("only on a CI machine: it would write in the notes of this computer");

const TITLE = "Note of the test";
const TEXT = "Written on a computer which nobody uses";
const TEXT_FIELD = ".nf-note__text[contenteditable='true']";
const isWindows = process.platform === "win32";
const PORT = 9333;

const isRunning = () => (isWindows
  ? spawnSync("tasklist", ["/FI", "IMAGENAME eq notefox.exe", "/NH"], { encoding: "utf8" }).stdout.includes("notefox.exe")
  : spawnSync("pgrep", ["-x", "notefox"]).status === 0);

async function open() {
  if (!isWindows) return openWithWebDriver(program);
  // The port is in the registry, written by the job: with the variable of the environment the web view didn't open it
  const app = spawn(program, [], { stdio: "inherit" });
  app.on("error", (error) => console.error(`${program}: ${error.message}`));
  app.on("exit", (code) => console.log(`   the app ended with ${code}`));
  return connectCdp(PORT);
}
let step = 0;
async function take(page, name) {
  await sleep(700);
  const file = join(pictures, `${++step} ${name}`);
  await page.picture(`${file}.png`);
  takeScreen(`${file} (screen).png`);
}
/** Where the session of the account goes: Credential Manager on Windows, Secret Service on Linux. Without an account nothing else tries it */
async function checkKeychain(page) {
  const [key, value] = ["ci-test", "perché 🦊"];
  await page.invoke("secret_set", { key, value });
  const read = await page.invoke("secret_get", { key });
  await page.invoke("secret_remove", { key });
  const after = await page.invoke("secret_get", { key });
  if (read !== value || after !== null) throw new Error(`the keychain gave ${JSON.stringify(read)}, then ${JSON.stringify(after)}`);
  console.log("   the keychain keeps and forgets a secret");
}
/** What is in the formatting bar, and in its menu when the window is too narrow for all of it */
async function readFormatBar(page) {
  await waitFor("the formatting bar", () => page.evaluate("document.querySelector('.nf-format button') !== null"), 20);
  const read = (selector, value) => page.evaluate(`JSON.stringify([...document.querySelectorAll(${JSON.stringify(selector)})].map((element) => ${value}))`).then(JSON.parse);
  const names = await read(".nf-format button", "element.getAttribute('aria-label')");
  if (!names.includes("More formats")) return names;
  await page.press(".nf-format button[aria-label='More formats']");
  // The menu is drawn outside the bar
  const ITEMS = ".nf-menu[aria-label='More formats'] [role^='menuitem']";
  await waitFor("the menu of the formatting bar", async () => (await read(ITEMS, "1")).length > 0, 10);
  const more = await read(ITEMS, "element.textContent.trim()");
  await page.press(".nf-format button[aria-label='More formats']");
  await waitFor("the end of the menu", async () => (await read(ITEMS, "1")).length === 0, 10);
  return [...names, ...more];
}
/** A button which is taken out in the settings goes away, the others stay */
async function checkFormatBar(page, hasHighlighter) {
  const names = await readFormatBar(page);
  if (!names.includes("Link") || names.includes("Highlight") !== hasHighlighter) throw new Error(`the formatting bar has ${names}`);
  console.log(`   the formatting bar is ${hasHighlighter ? "with" : "without"} the highlighter`);
}
/** The words which are searched are coloured in the note: the layer over the text has their shape */
async function checkSearch(page) {
  await page.write(".nf-search input", "computer");
  const shape = await waitFor("the colour on the searched word", () => page.evaluate("document.querySelector('.app-marks')?.style.clipPath"), 20);
  if (shape.split("M").length !== 2) throw new Error(`one word was searched, the colour is on ${shape}`);
  console.log("   the searched word is coloured");
}
/** From the menu, as a person does: the app has to write everything before it ends */
async function quit(page) {
  await page.press(".app-titlebar__menus button[aria-expanded]", isWindows ? "File" : "Menu");
  await page.press("[role='menuitem']", "Quit Notefox");
  await waitFor("the end of the app", () => !isRunning(), 20);
  page.close();
  await sleep(1000);
}

let page;
async function writeNote() {
  console.log("First start");
  page = await open();
  await page.shows("Later");
  await take(page, "first start");
  await page.press("button", "Later");
  console.log("A note");
  await page.press("nav button", "New note");
  await page.write(".nf-note__title textarea", TITLE);
  await page.write(TEXT_FIELD, TEXT);
  await take(page, "note");
  await quit(page);
}
async function findNote() {
  console.log(part ? "The new version" : "Second start");
  page = await open();
  await page.shows(TITLE);
  await page.press(".nf-note-card");
  await waitFor("the text of the note", async () => (await page.read(TEXT_FIELD))?.includes(TEXT), 20);
  await take(page, "opened again");
  await checkFormatBar(page, true);
  await page.press("a", "Settings");
  await take(page, "settings");
  await checkKeychain(page);
  await page.press(".nf-check input[value='highlight']");
  await take(page, "settings, without the highlighter");
  await quit(page);

  console.log("Third start");
  page = await open();
  await page.press(".nf-note-card");
  await checkFormatBar(page, false);
  await checkSearch(page);
  await take(page, "search");
  await quit(page);
  console.log("The note is still there");
}
const getVersion = () => page.invoke("plugin:app|version", {});
async function openAbout() {
  await page.press("a", "Settings");
  await page.press(".app-setting", "About");
}
async function updateItself() {
  const folder = process.env.UPDATE_FOLDER;
  const next = JSON.parse(readFileSync(join(folder, "update.json"), "utf8")).version;
  const setMode = (mode) => writeFileSync(join(folder, "mode"), mode);
  const countDownloads = () => readFileSync(join(folder, "requests.txt"), "utf8").split("\n").filter((line) => line.startsWith("good /packages/")).length;

  console.log("A package which was changed after the signature");
  page = await open();
  const old = await getVersion();
  await openAbout();
  await page.shows("The check did not work", 60);
  if (await page.evaluate("document.querySelector('.app-update') !== null")) throw new Error("a package which is not ours was accepted");
  await take(page, "refused");

  console.log("The right package, asked by hand, then put off");
  setMode("good");
  await page.press("button", "Check now");
  await page.shows("Restart and update", 120);
  await page.shows(`Notefox ${next} is ready`);
  await take(page, "ready");
  await page.press(".app-update button", "Later");
  await quit(page);

  console.log("The next day: found by itself, without another download");
  page = await open();
  await page.shows("Restart and update", 60);
  if (countDownloads() !== 1) throw new Error(`the package was downloaded ${countDownloads()} times`);
  if ((await getVersion()) !== old) throw new Error("the version changed by itself");
  await page.press(".nf-note-card");
  if (process.env.NEEDS_PASSWORD) {
    // Nobody can give the password here: the app has to go on with this version
    await page.press(".app-update button", "Restart and update");
    await page.shows("The update did not work", 60);
    await take(page, "without the password");
    allowPkexec();
    await openAbout();
    await page.press(".app-settings-page button", "Restart and update");
  } else {
    // What is written just before must not be lost
    await page.write(".nf-note__title textarea", "Last words");
    await page.press(".app-update button", "Restart and update");
  }
  page.close();

  console.log("The app starts again by itself");
  const before = Date.now();
  if (isWindows) {
    await waitFor("the new version", async () => {
      page = await connectCdp(PORT, 5);
      return (await getVersion()) === next;
    }, 180);
  } else {
    // Its driver went away with the old version: this one is only seen running, then it is opened again with a driver
    await waitFor("the end of the old version", () => !isRunning() || Date.now() - before > 20_000, 30);
    await waitFor("the new version", isRunning, 60);
    await sleep(6000);
    takeScreen(join(pictures, `${++step} started again (screen).png`));
    execFileSync("pkill", ["-x", "notefox"]);
    await waitFor("the end of the app", () => !isRunning(), 20);
    page = await open();
  }
  const version = await getVersion();
  if (version !== next) throw new Error(`the version is ${version}, not ${next}`);
  console.log(`   ${old} is now ${version}`);
  await page.shows(TEXT);
  // In the middle of the title, where the click was
  if (!process.env.NEEDS_PASSWORD) await page.shows("Last words");
  await take(page, "the new version");
  await openAbout();
  await page.shows("You already have the latest version", 60);
  await take(page, "the latest");
  await quit(page);
  console.log("The app updated itself and the note is still there");
}
/** A rule only for this machine, in the two forms of polkit */
function allowPkexec() {
  const write = (path, text) => execFileSync("sudo", ["tee", path], { input: text, stdio: ["pipe", "ignore", "inherit"] });
  execFileSync("sudo", ["mkdir", "-p", "/etc/polkit-1/localauthority/50-local.d", "/etc/polkit-1/rules.d"]);
  write("/etc/polkit-1/localauthority/50-local.d/notefox.pkla", "[Notefox]\nIdentity=unix-user:*\nAction=org.freedesktop.policykit.exec\nResultAny=yes\nResultInactive=yes\nResultActive=yes\n");
  write("/etc/polkit-1/rules.d/00-notefox.rules", 'polkit.addRule((action) => action.id === "org.freedesktop.policykit.exec" ? polkit.Result.YES : undefined);\n');
  execFileSync("sudo", ["systemctl", "restart", "polkit"]);
}
try {
  // From the first start: a good package found while the note is written would be kept
  if (part === "update") writeFileSync(join(process.env.UPDATE_FOLDER, "mode"), "tampered");
  if (part !== "after") await writeNote();
  if (part === undefined || part === "after") await findNote();
  if (part === "update") await updateItself();
} catch (error) {
  console.error(error);
  takeScreen(join(pictures, "failed (screen).png"));
  if (isWindows) {
    const command = "Get-CimInstance Win32_Process -Filter \"Name='msedgewebview2.exe'\" | ForEach-Object { $_.CommandLine } | Select-Object -First 2; "
      + `Get-NetTCPConnection -State Listen -LocalPort ${PORT} -ErrorAction SilentlyContinue | Format-Table -AutoSize`;
    console.error(spawnSync("powershell", ["-NoProfile", "-Command", command], { encoding: "utf8" }).stdout);
  }
  await page?.picture(join(pictures, "failed.png")).catch(() => {});
  process.exitCode = 1;
}
// What is still running must not keep the job open
page?.close();
process.exit();
