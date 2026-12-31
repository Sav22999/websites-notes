/**
 * The desktop app on Windows and Linux, as a person uses it the first time: opens it, writes a note, quits, opens it again
 * and looks for the note. It drives the package which is given to people, not a special one.
 *
 *   node tools/ci/desktop.mjs <program> <folder of the pictures>
 *
 * It uses the data folder of the user, so it refuses to start outside a CI machine: the notes there could be real ones.
 */
import { spawn, spawnSync } from "node:child_process";
import { join } from "node:path";
import { connectCdp, openWithWebDriver, sleep, waitFor } from "./page.mjs";
import { takeScreen } from "./screen.mjs";

const [program, pictures] = process.argv.slice(2);
if (!program || !pictures) throw new Error("usage: desktop.mjs <program> <folder of the pictures>");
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
/** From the menu, as a person does: the app has to write everything before it ends */
async function quit(page) {
  await page.press(".app-titlebar__menus button[aria-expanded]", isWindows ? "File" : "Menu");
  await page.press("[role='menuitem']", "Quit Notefox");
  await waitFor("the end of the app", () => !isRunning(), 20);
  page.close();
  await sleep(1000);
}

let page;
try {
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

  console.log("Second start");
  page = await open();
  await page.shows(TITLE);
  await page.press(".nf-note-card");
  await waitFor("the text of the note", async () => (await page.read(TEXT_FIELD))?.includes(TEXT), 20);
  await take(page, "opened again");
  await page.press("a", "Settings");
  await take(page, "settings");
  await checkKeychain(page);
  await quit(page);
  console.log("The note is still there");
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
