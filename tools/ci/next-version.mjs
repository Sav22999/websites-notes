/** The configuration of a package with a version after this one, and before the next which will be given to people: "6.0.3-test.1" after 6.0.2 */
import { readFileSync } from "node:fs";

const { version } = JSON.parse(readFileSync(new URL("../../package.json", import.meta.url), "utf8"));
const [major, minor, patch] = version.split(".").map(Number);
console.log(JSON.stringify({ version: `${major}.${minor}.${patch + 1}-test.1` }));
