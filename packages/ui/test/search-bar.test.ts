import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { createApp, defineComponent, h, nextTick, ref, type App } from "vue";
import { addSearchTerm, type SearchTerm } from "@notefox/core";
import NfSearchBar from "../src/components/NfSearchBar.vue";
import NfSearchSummary from "../src/components/NfSearchSummary.vue";
import { setLocale } from "../src/locale";

let app: App;
const text = ref("");
const terms = ref<SearchTerm[]>();
const rule = ref<string | null>(null);
const toTerms = (...texts: string[]) => texts.reduce<SearchTerm[]>(addSearchTerm, []);
const $ = <T extends HTMLElement>(selector: string) => document.querySelector<T>(selector)!;
const input = () => $<HTMLInputElement>("input");
const shown = () => Array.from(document.querySelectorAll(".nf-term__rule"), (term) => term.getAttribute("aria-label")!);
const settle = async () => { for (let i = 0; i < 4; i++) await nextTick(); };

function mount(start: SearchTerm[] | undefined, { touch = false, pages = true } = {}) {
  text.value = "";
  terms.value = start;
  rule.value = null;
  const root = document.body.appendChild(document.createElement("div"));
  root.className = "nf";
  if (touch) root.dataset.density = "touch";
  // One note for each term
  app = createApp(defineComponent(() => () => h(NfSearchBar, {
    modelValue: text.value, "onUpdate:modelValue": (value: string) => { text.value = value; },
    terms: terms.value, "onUpdate:terms": (value: SearchTerm[]) => { terms.value = value; }, found: terms.value?.length, pages,
    rule: rule.value, "onUpdate:rule": (value: string | null) => { rule.value = value; },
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

beforeEach(() => {
  setLocale("it");
  // Nothing is drawn here: without a place the panel would close, as when its button scrolls away
  Element.prototype.getBoundingClientRect = () => new DOMRect(20, 20, 200, 40);
  globalThis.ResizeObserver ??= class { observe() {} unobserve() {} disconnect() {} };
});
afterEach(() => { app.unmount(); document.body.replaceChildren(); });

describe("NfSearchBar with terms", () => {
  it("says that Enter adds a term as soon as the field is chosen, and how to change a term when there is one", async () => {
    const isHidden = () => $(".nf-search__hint").hidden;
    const wait = () => new Promise((resolve) => setTimeout(resolve, 200));
    mount([]);
    expect(input().placeholder).toBe("Cerca più termini");
    input().focus();
    await settle();
    expect([isHidden(), $(".nf-search__hint").textContent]).toEqual([false, "Invio aggiunge il termine. Con + davanti deve esserci, con − non deve esserci."]);
    await write("pane");
    await press("Enter");
    expect($(".nf-search__hint").textContent).toBe("Premi un termine per scegliere se può, deve o non deve esserci, e dove cercarlo.");
    // A note under the field is being clicked: it must not move before the button of the mouse is up
    window.dispatchEvent(new Event("pointerdown"));
    input().blur();
    await wait();
    expect(isHidden()).toBe(false);
    window.dispatchEvent(new Event("pointerup"));
    await wait();
    expect(isHidden()).toBe(true);
  });

  it("turns the text into a term with Enter, once", async () => {
    mount([]);
    expect($(".nf-search__hint").hidden).toBe(true);
    await write("Perché  no");
    expect($(".nf-search__hint").hidden).toBe(false);
    expect((await press("Enter")).defaultPrevented).toBe(true);
    expect([shown(), text.value, input().value]).toEqual([["Perché no, Può esserci"], "", ""]);
    expect($("[role=status]").textContent).toBe("Aggiunto Perché no, può esserci. 1 nota");
    await write("PERCHE NO");
    await press("Enter");
    expect([shown(), text.value]).toEqual([["Perché no, Può esserci"], ""]);
    // The same one with another rule
    await write("-perche no");
    await press("Enter");
    expect([shown(), text.value]).toEqual([["senza Perché no"], ""]);
    expect($("[role=status]").textContent).toBe("Perché no ora non deve esserci. 1 nota");
    await write("+pane");
    await press("Enter");
    expect(terms.value!.at(-1)).toEqual({ text: "pane", mode: "must", where: "all" });
    await write("   ");
    await press("Enter");
    expect(shown()).toEqual(["senza Perché no", "pane, Deve esserci"]);
  });

  it("leaves to the input method its own Enter", async () => {
    mount([]);
    await write("にほん");
    await press("Enter", { isComposing: true });
    await press("Enter", { keyCode: 229 });
    expect([shown(), text.value]).toEqual([[], "にほん"]);
  });

  it("takes the last term away with Backspace in the empty field", async () => {
    mount(toTerms("pane", "latte"));
    await write("a");
    await press("Backspace");
    expect(shown()).toHaveLength(2);
    await write("");
    await press("Backspace", { repeat: true });
    expect(shown()).toHaveLength(2);
    await press("Backspace");
    expect(terms.value!.map(({ text }) => text)).toEqual(["pane"]);
    expect($("[role=status]").textContent).toBe("Tolto latte. 1 nota");
  });

  it("takes a term away with its button; Esc empties the text, the other button everything", async () => {
    mount(toTerms("pane", "latte"));
    const button = $<HTMLButtonElement>("[aria-label='Togli pane']");
    button.focus();
    button.click();
    await nextTick();
    expect(terms.value!.map(({ text }) => text)).toEqual(["latte"]);
    expect(document.activeElement).toBe(input());
    await write("uova");
    await press("Escape");
    expect([shown().length, text.value]).toEqual([1, ""]);
    await write("uova");
    $<HTMLButtonElement>(".nf-search__clear").click();
    await nextTick();
    expect([shown(), text.value]).toEqual([[], ""]);
  });

  it("changes the rule of a term in a panel, which Esc closes before anything else", async () => {
    mount(toTerms("remoto", "senior"));
    await write("uova");
    const term = document.querySelectorAll<HTMLButtonElement>(".nf-term__rule")[1];
    term.click();
    await settle();
    expect([term.getAttribute("aria-expanded"), rule.value, $("[role=dialog]").getAttribute("aria-label")]).toEqual(["true", "senior", "Regola per “senior”"]);
    const choose = async (name: string) => {
      Array.from(document.querySelectorAll<HTMLButtonElement>(".nf-rule button")).find((button) => button.textContent!.startsWith(name))!.click();
      await settle();
    };
    await choose("Non deve esserci");
    expect($("[role=status]").textContent).toBe("senior ora non deve esserci. 2 note");
    await choose("Nella pagina");
    expect(terms.value![1]).toEqual({ text: "senior", mode: "not", where: "page" });
    expect(shown()[1]).toBe("senza senior nella pagina");
    expect($("[role=status]").textContent).toBe("senior ora si cerca nella pagina. 2 note");
    await press("Escape");
    await settle();
    expect([document.querySelector("[role=dialog]"), rule.value, text.value]).toEqual([null, null, "uova"]);
  });

  it("does not offer the saved pages when there are none", async () => {
    mount(toTerms("remoto"), { pages: false });
    $(".nf-term__rule").click();
    await settle();
    const page = Array.from(document.querySelectorAll<HTMLButtonElement>(".nf-scope button")).at(-1)!;
    expect([page.disabled, $(".nf-rule__note").textContent]).toEqual([true, "Nessuna nota ha il testo della pagina salvato."]);
  });

  it("with the fingers has the terms under the field and their rule in a sheet", async () => {
    mount(toTerms("pane", "+latte"), { touch: true });
    await settle();
    expect([document.querySelector("label .nf-term"), document.querySelectorAll(".nf-search__below .nf-term").length, document.querySelector(".nf-term__remove")]).toEqual([null, 2, null]);
    document.querySelectorAll<HTMLButtonElement>(".nf-term__rule")[1].click();
    await settle();
    expect($(".nf-dialog h2").textContent).toBe("Regola per “latte”");
    // The app closes it, as with the back button of Android
    rule.value = null;
    await settle();
    expect(document.querySelector(".nf-dialog")).toBeNull();
    $(".nf-term__rule").click();
    await settle();
    Array.from(document.querySelectorAll<HTMLButtonElement>(".nf-rule__end button"))[0].click();
    await settle();
    expect([terms.value!.map(({ text }) => text), document.querySelector(".nf-dialog"), document.activeElement === input()]).toEqual([["latte"], null, false]);
  });
});

it("NfSearchSummary says what is searched with a whole sentence", () => {
  const say = (...texts: string[]) => {
    const root = document.body.appendChild(document.createElement("div"));
    app = createApp(NfSearchSummary, { count: 2, terms: toTerms(...texts), query: "" });
    app.mount(root);
    const sentence = root.textContent;
    if (texts.length < 4) app.unmount();
    return sentence;
  };
  expect([say(), say("vue"), say("+vue", "+php"), say("-vue"), say("vue", "-senior"), say("+remoto", "-senior"), say("vue", "+remoto")]).toEqual([
    "2 note", "2 note con vue", "2 note con vue e php", "2 note senza vue", "2 note con vue, senza senior", "2 note con remoto, senza senior", "2 note con vue, sempre con remoto",
  ]);
  expect(say("vue", "react", "+remoto", "-senior")).toBe("2 note con vue o react, sempre con remoto, senza senior");
});

it("NfSearchBar without terms stays as it was", async () => {
  mount(undefined);
  await write("pane");
  expect((await press("Enter")).defaultPrevented).toBe(false);
  await write("");
  await press("Backspace");
  expect([text.value, terms.value, document.querySelector(".nf-search__hint, [role=status], .nf-term")]).toEqual(["", undefined, null]);
  expect(input().hasAttribute("enterkeyhint")).toBe(false);
});
