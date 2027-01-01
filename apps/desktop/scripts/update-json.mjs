/**
 * The list of the versions which the app asks to https://www.notefox.eu/apps/update.json. It signs the packages with the key of the updates.
 *   node scripts/update-json.mjs <version> <address of the packages> <folder of the packages> > update.json, from apps/desktop
 * In the folder: Notefox-<version>-mac.app.tar.gz, -windows.exe, -linux.deb, -linux.AppImage. The key comes from TAURI_SIGNING_PRIVATE_KEY_PATH and
 * TAURI_SIGNING_PRIVATE_KEY_PASSWORD. To publish it: after the packages, or the app finds a version which it cannot download.
 */
import { execFileSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";

const [version, address, folder] = process.argv.slice(2);
if (!folder || !address.startsWith("https://")) throw new Error("usage: update-json.mjs <version> <https address> <folder>");
const FILES = {
  "darwin-aarch64": "mac.app.tar.gz", "darwin-x86_64": "mac.app.tar.gz", "windows-x86_64": "windows.exe", "linux-x86_64-deb": "linux.deb", "linux-x86_64-appimage": "linux.AppImage",
};
const signatures = new Map();
function sign(name) {
  if (!signatures.has(name)) {
    const file = join(folder, name);
    if (!existsSync(file)) throw new Error(`${file} is missing`);
    execFileSync("npx", ["tauri", "signer", "sign", "--app-version", version, file], { stdio: ["ignore", "ignore", "inherit"] });
    signatures.set(name, readFileSync(`${file}.sig`, "utf8").trim());
  }
  return signatures.get(name);
}
const platforms = Object.fromEntries(Object.entries(FILES).map(([target, end]) => {
  const name = `Notefox-${version}-${end}`;
  return [target, { url: `${address.replace(/\/$/, "")}/${name}`, signature: sign(name) }];
}));
console.log(JSON.stringify({ version, pub_date: new Date().toISOString().replace(/\.\d+Z$/, "Z"), platforms }, null, 2));
