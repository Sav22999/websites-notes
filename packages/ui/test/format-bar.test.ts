import { afterEach, beforeAll, describe, expect, it } from "vitest";
import { createApp, h, nextTick, reactive, type App, type Component } from "vue";
import NfFormatBar from "../src/components/NfFormatBar.vue";
import NfFormatChoice from "../src/components/NfFormatChoice.vue";
import { FORMAT_BUTTONS, toHiddenFormats, type FormatButton } from "../src/format-buttons";
import { setLocale } from "../src/locale";

let app: App | undefined;
let width = 2000;
function mount(component: Component, props: Record<string, unknown>) {
  const state = reactive(props);
  app = createApp({ render: () => h(component, state) });
  // the menus open inside .nf, the root of the design system
  const root = document.body.appendChild(document.createElement("div"));
  root.className = "nf";
  app.mount(root.appendChild(document.createElement("div")));
  return state;
}
const buttons = () => [...document.querySelectorAll<HTMLElement>(".nf-format > div button")].map((button) => button.getAttribute("aria-label"));
async function more() {
  document.querySelector<HTMLElement>('.nf-format [aria-label="Altri formati"]')?.click();
  await nextTick();
  const items = [...document.querySelectorAll('[role^="menuitem"]')].map((item) => item.textContent?.trim());
  document.querySelector<HTMLElement>('.nf-format [aria-label="Altri formati"]')?.click();
  await nextTick();
  return items;
}

beforeAll(() => {
  setLocale("it");
  globalThis.ResizeObserver ??= class { observe() {} unobserve() {} disconnect() {} } as unknown as typeof ResizeObserver;
  Object.defineProperty(HTMLElement.prototype, "clientWidth", { configurable: true, get: () => width });
  Object.defineProperty(HTMLElement.prototype, "offsetWidth", { configurable: true, get: () => 32 });
  Object.defineProperty(HTMLElement.prototype, "offsetParent", { configurable: true, get() { return this.parentElement; } });
});
afterEach(() => {
  app?.unmount();
  document.body.replaceChildren();
  width = 2000;
});

const ALL = ["Annulla", "Ripeti", "Grassetto", "Corsivo", "Sottolineato", "Barrato", "Colore del testo", "Evidenzia", "Elenco puntato", "Elenco numerato", "Collegamento", "Inserisci un’immagine nel testo", "Screenshot", "Altri formati"];
const MORE = ["Intestazione", "Blocco di codice", "Controllo ortografico", "Cancella formattazione"];

describe("NfFormatBar", () => {
  it("has every button when nothing is chosen", async () => {
    mount(NfFormatBar, { image: true, screenshot: true });
    await nextTick();
    expect(buttons()).toEqual(ALL);
    expect(await more()).toEqual(MORE);
  });

  it("takes out each button, in a wide and in a narrow window", async () => {
    const names: Record<FormatButton, string[]> = {
      history: ["Annulla", "Ripeti"], styles: ["Grassetto", "Corsivo", "Sottolineato", "Barrato"], color: ["Colore del testo"], highlight: ["Evidenzia"], link: ["Collegamento"], image: ["Inserisci un’immagine nel testo"],
      screenshot: ["Screenshot"], heading: ["Intestazione"], bullets: ["Elenco puntato"], numbers: ["Elenco numerato"], code: ["Blocco di codice"], spellcheck: ["Controllo ortografico"], clear: ["Cancella formattazione"],
    };
    const everything = [...ALL.slice(0, -1), ...MORE].sort();
    for (width of [2000, 330]) {
      for (const button of FORMAT_BUTTONS) {
        mount(NfFormatBar, { image: true, screenshot: true, hidden: [button] });
        await nextTick();
        const found = [...buttons().filter((name) => name !== "Altri formati"), ...await more()].sort();
        expect(found, `${button} ${width}`).toEqual(everything.filter((name) => !names[button].includes(name)));
        app!.unmount();
        document.body.replaceChildren();
      }
    }
  });

  it("has no \"Altri formati\" without anything in it, and no bar without buttons", async () => {
    const state = mount(NfFormatBar, { image: true, hidden: ["heading", "code", "spellcheck", "clear"] });
    await nextTick();
    expect(buttons()).not.toContain("Altri formati");
    expect(document.querySelector(".nf-format")).not.toBeNull();
    state.hidden = [...FORMAT_BUTTONS];
    await nextTick();
    expect(document.querySelector(".nf-format")).toBeNull();
    // what this device never has does not keep an empty bar open
    state.hidden = FORMAT_BUTTONS.filter((button) => button !== "screenshot" && button !== "history");
    state.hideHistory = true;
    await nextTick();
    expect(document.querySelector(".nf-format")).toBeNull();
  });
});

describe("NfFormatChoice", () => {
  it("shows what the device has, and saves only what is taken out", async () => {
    const state = mount(NfFormatChoice, { without: ["history", "screenshot"], modelValue: ["code"], "onUpdate:modelValue": (value: FormatButton[]) => { state.modelValue = value; } });
    const inputs = [...document.querySelectorAll("input")];
    expect(inputs).toHaveLength(FORMAT_BUTTONS.length - 2);
    expect(inputs.filter((input) => !input.checked).map((input) => input.value)).toEqual(["code"]);
    inputs.find((input) => input.value === "color")!.click();
    await nextTick();
    expect(state.modelValue).toEqual(["color", "code"]);
    inputs.find((input) => input.value === "code")!.click();
    await nextTick();
    expect(state.modelValue).toEqual(["color"]);
  });

  it("reads only what it knows", () => {
    expect(toHiddenFormats(undefined)).toEqual([]);
    expect(toHiddenFormats("code")).toEqual([]);
    expect(toHiddenFormats(["later", "clear", 3, "color", "color"])).toEqual(["color", "clear"]);
  });
});
