/**
 * A false www.notefox.eu for the trial of the updates: it gives the list of the versions and the packages, and nothing else.
 *   node update-server.mjs <folder>, started by update-server.sh
 * In the folder: update.json, the packages, the certificate. "mode" decides what is given: with "tampered" one byte of the package is changed.
 * Every request is written in "requests.txt".
 */
import { appendFileSync, existsSync, readFileSync } from "node:fs";
import { createServer } from "node:https";
import { basename, join } from "node:path";

const folder = process.argv[2];
if (!process.env.CI) throw new Error("only on a CI machine");
const mode = () => readFileSync(join(folder, "mode"), "utf8").trim();

createServer({ cert: readFileSync(join(folder, "server.crt")), key: readFileSync(join(folder, "server.key")) }, ({ url }, response) => {
  const path = new URL(url, "https://www.notefox.eu").pathname;
  appendFileSync(join(folder, "requests.txt"), `${mode()} ${url}\n`);
  if (path === "/apps/update.json") return response.writeHead(200, { "Content-Type": "application/json" }).end(readFileSync(join(folder, "update.json")));
  const file = join(folder, basename(path));
  if (!path.startsWith("/packages/") || !existsSync(file)) return response.writeHead(503).end();
  const bytes = readFileSync(file);
  if (mode() === "tampered") bytes[bytes.length >> 1] ^= 1;
  response.writeHead(200, { "Content-Type": "application/octet-stream", "Content-Length": bytes.length }).end(bytes);
}).listen(443, "127.0.0.1", () => console.log("The false www.notefox.eu answers"));
