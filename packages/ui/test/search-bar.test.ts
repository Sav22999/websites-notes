import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { createApp, defineComponent, h, nextTick, ref, type App } from "vue";
import NfSearchBar from "../src/components/NfSearchBar.vue";
import { setLocale } from "../src/locale";

let app: App;
const text = ref("");
const terms = ref<string[]>();
const $ = <T extends HTMLElement>(selector: string) => document.querySelector<T>(selector)!;
const input = () => $<HTMLInputElement>("input");
const shown = () => Array.from(document.querySelectorAll(".nf-tag"), (tag) => tag.textContent!.trim());

function mount(start: string[] | undefined) {
  text.value = "";
  terms.value = start;
  const root = document.body.appendChild(document.createElement("div"));
  // One note for each term
  app = createApp(defineComponent(() => () => h(NfSearchBar, {
    modelValue: text.value, "onUpdate:modelValue": (value: string) => { text.value = value; },
    terms: terms.value, "onUpdate:terms": (value: string[]) => { terms.value = value; }, found: terms.value?.length,
  })));
  app.mount(root);
}
async function write(value: string) {
  input().value = value;
  input().dispatchEvent(new Event("input", { bubbles: true }));
  await nextTick();
}
async function press(key: string, options: KeyboardEventInit = {}) {
  const event = new KeyboardEvent("keydown", { key, bubbles: true, cancelable: true, ...options });
  input().dispatchEvent(event);
  await nextTick();
  await nextTick();
  return event;
}

beforeEach(() => setLocale("it"));
afterEach(() => { app.unmount(); document.body.replaceChildren(); });

describe("NfSearchBar with terms", () => {
  it("turns the text into a term with Enter, once", async () => {
    mount([]);
    expect($(".nf-search__hint").hidden).toBe(true);
    await write("Perché  no");
    expect($(".nf-search__hint").hidden).toBe(false);
    expect((await press("Enter")).defaultPrevented).toBe(true);
    expect([shown(), text.value, input().value]).toEqual([["Perché no"], "", ""]);
    expect($("[role=status]").textContent).toBe("Aggiunto Perché no. 1 nota");
    await write("PERCHE NO");
    await press("Enter");
    expect([shown(), text.value]).toEqual([["Perché no"], ""]);
    await write("   ");
    await press("Enter");
    expect(shown()).toEqual(["Perché no"]);
  });

  it("leaves to the input method its own Enter", async () => {
    mount([]);
    await write("にほん");
    await press("Enter", { isComposing: true });
    await press("Enter", { keyCode: 229 });
    expect([shown(), text.value]).toEqual([[], "にほん"]);
  });

  it("takes the last term away with Backspace in the empty field", async () => {
    mount(["pane", "latte"]);
    await write("a");
    await press("Backspace");
    expect(shown()).toEqual(["pane", "latte"]);
    await write("");
    await press("Backspace", { repeat: true });
    expect(shown()).toEqual(["pane", "latte"]);
    await press("Backspace");
    expect(shown()).toEqual(["pane"]);
    expect($("[role=status]").textContent).toBe("Tolto latte. 1 nota");
  });

  it("takes a term away with its button; Esc empties the text, the other button everything", async () => {
    mount(["pane", "latte"]);
    const button = $<HTMLButtonElement>("[aria-label='Togli pane']");
    button.focus();
    button.click();
    await nextTick();
    expect(shown()).toEqual(["latte"]);
    expect(document.activeElement).toBe(input());
    await write("uova");
    await press("Escape");
    expect([shown(), text.value]).toEqual([["latte"], ""]);
    await write("uova");
    $<HTMLButtonElement>(".nf-search__clear").click();
    await nextTick();
    expect([shown(), text.value]).toEqual([[], ""]);
  });
});

it("NfSearchBar without terms stays as it was", async () => {
  mount(undefined);
  await write("pane");
  expect((await press("Enter")).defaultPrevented).toBe(false);
  await write("");
  await press("Backspace");
  expect([text.value, terms.value, document.querySelector(".nf-search__hint, [role=status], .nf-tag")]).toEqual(["", undefined, null]);
  expect(input().hasAttribute("enterkeyhint")).toBe(false);
});
