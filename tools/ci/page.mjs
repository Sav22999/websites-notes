/**
 * The page inside an app, driven from outside: nothing is added to the app.
 *   connectCdp        Chrome DevTools: WebView2 on Windows, the web view of Android
 *   openWithWebDriver WebDriver: WebKitGTK on Linux. The driver starts the app and closes it
 * Only what Node has: no packages to install.
 */
import { spawn } from "node:child_process";
import { mkdirSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";

export const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

/** @param {() => Promise<T | null | undefined | false>} read @returns {Promise<T>} */
export async function waitFor(what, read, seconds = 60) {
  const end = Date.now() + seconds * 1000;
  let error;
  while (Date.now() < end) {
    try {
      const value = await read();
      if (value) return value;
      error = undefined;
    } catch (reason) {
      error = reason;
    }
    await sleep(300);
  }
  throw new Error(`Not found in ${seconds} s: ${what}${error ? ` (${error.message})` : ""}`);
}

const save = (path, base64) => {
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, Buffer.from(base64, "base64"));
  console.log(`   picture: ${path}`);
};

/** The visible element with this selector and, when given, exactly these words, without counts and shortcuts, or this label. Written for the page */
const FIND = `(selector, words) => [...document.querySelectorAll(selector)].find((element) => {
  const { width, height } = element.getBoundingClientRect();
  if (!width || !height || element.disabled) return false;
  const copy = element.cloneNode(true);
  copy.querySelectorAll("kbd, small").forEach((extra) => extra.remove());
  return words === undefined || copy.textContent.trim() === words || element.getAttribute("aria-label") === words;
}) ?? null`;
const call = (selector, words) => `(${FIND})(${JSON.stringify(selector)}, ${JSON.stringify(words)})`;

class Page {
  /** Waits for the element, then presses it */
  async press(selector, words) {
    const name = words ? `${selector} "${words}"` : selector;
    await waitFor(name, () => this.evaluate(`${call(selector, words)} !== null`));
    await this.click(selector, words);
    console.log(`   pressed ${name}`);
  }
  async write(selector, text) {
    await this.press(selector);
    await this.type(selector, text);
    await waitFor(`"${text}" in ${selector}`, async () => (await this.read(selector))?.includes(text), 10);
    console.log(`   wrote "${text}"`);
  }
  read(selector) {
    return this.evaluate(`(() => { const element = ${call(selector)}; return element && (element.value ?? element.textContent); })()`);
  }
  /** Asks something to the native side of a Tauri app */
  invoke(command, args) { return this.wait(`window.__TAURI_INTERNALS__.invoke(${JSON.stringify(command)}, ${JSON.stringify(args)})`); }
  shows(words, seconds) {
    return waitFor(`"${words}" in the page`, () => this.evaluate(`document.body.innerText.includes(${JSON.stringify(words)})`), seconds);
  }
}

class CdpPage extends Page {
  #socket; #next = 1; #waiting = new Map();
  constructor(socket) {
    super();
    this.#socket = socket;
    socket.onmessage = ({ data }) => {
      const { id, result, error } = JSON.parse(data);
      const waiting = this.#waiting.get(id);
      this.#waiting.delete(id);
      if (error) waiting?.reject(new Error(error.message));
      else waiting?.resolve(result);
    };
    socket.onclose = () => { for (const { reject } of this.#waiting.values()) reject(new Error("the page was closed")); this.#waiting.clear(); };
  }
  send(method, params = {}) {
    const id = this.#next++;
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error(`${method}: no answer`)), 20_000);
      const end = (action) => (value) => { clearTimeout(timer); action(value); };
      this.#waiting.set(id, { resolve: end(resolve), reject: end(reject) });
      this.#socket.send(JSON.stringify({ id, method, params }));
    });
  }
  async evaluate(expression) {
    const { result, exceptionDetails } = await this.send("Runtime.evaluate", { expression, returnByValue: true, awaitPromise: true });
    if (exceptionDetails) throw new Error(exceptionDetails.exception?.description ?? exceptionDetails.text);
    return result.value;
  }
  wait(promise) { return this.evaluate(promise); }
  async click(selector, words) {
    const { x, y } = await this.evaluate(`(() => {
      const element = ${call(selector, words)};
      element.scrollIntoView({ block: "nearest" });
      const { left, top, width, height } = element.getBoundingClientRect();
      return { x: left + width / 2, y: top + height / 2 };
    })()`);
    for (const type of ["mousePressed", "mouseReleased"]) await this.send("Input.dispatchMouseEvent", { type, x, y, button: "left", clickCount: 1 });
  }
  type(_selector, text) { return this.send("Input.insertText", { text }); }
  async picture(path) { save(path, (await this.send("Page.captureScreenshot", { format: "png" })).data); }
  close() { this.#socket.close(); }
}

/** @param {number} port where DevTools answers @param {number} [seconds] how long the app can take to start */
export function connectCdp(port, seconds = 90) {
  return waitFor(`the page of the app on port ${port}`, async () => {
    const list = await (await fetch(`http://127.0.0.1:${port}/json/list`)).json();
    const target = list.find(({ type, url, webSocketDebuggerUrl }) => type === "page" && webSocketDebuggerUrl && !url.startsWith("devtools:") && url !== "about:blank");
    if (!target) return null;
    const socket = new WebSocket(target.webSocketDebuggerUrl.replace("localhost", "127.0.0.1"));
    await new Promise((resolve, reject) => { socket.onopen = resolve; socket.onerror = () => reject(new Error("DevTools refused the connection")); });
    const page = new CdpPage(socket);
    // While the app is starting the page can move to another process: this connection would stay with the old one, which never answers
    if (await Promise.race([page.evaluate("document.readyState === 'complete'").catch(() => false), sleep(5000)])) return page;
    page.close();
    return null;
  }, seconds);
}

const ELEMENT = "element-6066-11e4-a52e-4f735466cecf";

class WebDriverPage extends Page {
  constructor(address, session, driver) { super(); Object.assign(this, { address, session, driver }); }
  async request(method, path, body) {
    const response = await fetch(`${this.address}/session${this.session ? `/${this.session}` : ""}${path}`, {
      method, headers: { "Content-Type": "application/json" }, body: body && JSON.stringify(body), signal: AbortSignal.timeout(60_000),
    });
    const { value } = await response.json();
    if (!response.ok) throw new Error(`${path || "session"}: ${value?.error} ${value?.message}`);
    return value;
  }
  evaluate(expression) { return this.request("POST", "/execute/sync", { script: `return ${expression}`, args: [] }); }
  async wait(promise) {
    const script = `const done = arguments[arguments.length - 1]; ${promise}.then((value) => done({ value }), (error) => done({ error: String(error) }));`;
    const { value, error } = await this.request("POST", "/execute/async", { script, args: [] });
    if (error) throw new Error(error);
    return value;
  }
  async #element(selector, words) { return (await this.evaluate(call(selector, words)))[ELEMENT]; }
  async click(selector, words) { await this.request("POST", `/element/${await this.#element(selector, words)}/click`, {}); }
  async type(selector, text) { await this.request("POST", `/element/${await this.#element(selector)}/value`, { text }); }
  async picture(path) { save(path, await this.request("GET", "/screenshot")); }
  close() { this.driver.kill(); }
}

/** @param {string} program full path of the app */
export async function openWithWebDriver(program, port = 4460) {
  // Tauri lets a page be driven only when this variable says so
  const driver = spawn("WebKitWebDriver", [`--port=${port}`], { stdio: "inherit", env: { ...process.env, TAURI_WEBVIEW_AUTOMATION: "true" } });
  driver.on("error", (error) => console.error("WebKitWebDriver:", error.message));
  const page = new WebDriverPage(`http://127.0.0.1:${port}`, null, driver);
  await waitFor("WebKitWebDriver", async () => (await fetch(`${page.address}/status`)).ok, 20);
  try {
    const { sessionId } = await page.request("POST", "", { capabilities: { alwaysMatch: { "webkitgtk:browserOptions": { binary: program, args: [] } } } });
    page.session = sessionId;
  } catch (error) {
    driver.kill();
    throw error;
  }
  return page;
}
