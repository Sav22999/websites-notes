/**
 * Makes the icons of the menu bar and of the area next to the clock from src/tray, in src-tauri/icons/tray.
 *
 *   node scripts/tray-icons.mjs
 */
import { execFileSync } from "node:child_process";
import { copyFileSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const SOURCE = join(import.meta.dirname, "../src/tray"), OUTPUT = join(import.meta.dirname, "../src-tauri/icons/tray");
const work = mkdtempSync(join(tmpdir(), "tray-icons-"));

function draw(name, svg, sizes, room = 0) {
  const file = join(work, `${name}.svg`);
  // The drawing stays as it is, with some room around
  writeFileSync(file, svg.replace('viewBox="0 0 36 36"', `viewBox="${-room} ${-room} ${36 + 2 * room} ${36 + 2 * room}"`));
  execFileSync("npx", ["tauri", "icon", file, "-o", join(work, name), ...sizes.flatMap((size) => ["-p", String(size)])], { stdio: "ignore" });
  for (const size of sizes) copyFileSync(join(work, name, `${size}x${size}.png`), join(OUTPUT, `${name}-${size}.png`));
}

const read = (name) => readFileSync(join(SOURCE, `${name}.svg`), "utf8");
// In the drawing with one colour only the visible parts are "#000": the words "black" and "white" are of its mask
const drawings = { black: read("mono"), white: read("mono").replaceAll('"#000"', '"#fff"'), orange: read("orange"), green: read("green") };
for (const [name, svg] of Object.entries(drawings)) {
  // Windows takes 16 px and its multiples for the scale of the screen; the panels of Linux make 48 px smaller
  draw(name, svg, [16, 20, 24, 32, 48]);
  // The menu bar of the Mac: 22 points for a drawing of 16, like the other icons, with two pixels for each point
  draw(name, svg, [44], 4);
}
