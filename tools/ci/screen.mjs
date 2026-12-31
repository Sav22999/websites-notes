/** A picture of the whole screen, so that the window is seen as a person sees it: frame, corners, icon next to the clock */
import { spawnSync } from "node:child_process";
import { mkdirSync } from "node:fs";
import { dirname, resolve } from "node:path";

const WINDOWS = (path) => `
Add-Type -AssemblyName System.Windows.Forms, System.Drawing
$area = [System.Windows.Forms.SystemInformation]::VirtualScreen
$picture = New-Object System.Drawing.Bitmap $area.Width, $area.Height
[System.Drawing.Graphics]::FromImage($picture).CopyFromScreen($area.Location, [System.Drawing.Point]::Empty, $area.Size)
$picture.Save('${path}')`;

export function takeScreen(file) {
  const path = resolve(file);
  mkdirSync(dirname(path), { recursive: true });
  const [program, ...args] = {
    win32: ["powershell", "-NoProfile", "-Command", WINDOWS(path)],
    darwin: ["screencapture", "-x", path],
    linux: ["import", "-window", "root", path],
  }[process.platform];
  const { status, error, stderr } = spawnSync(program, args, { encoding: "utf8" });
  // A missing picture does not mean that the app does not work
  if (status !== 0) console.warn(`   no picture of the screen: ${error?.message ?? stderr}`);
  else console.log(`   screen: ${file}`);
}
