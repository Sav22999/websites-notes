import { afterEach, beforeAll, describe, expect, it } from "vitest";
import { createApp, h, nextTick, reactive, type App, type Component, type VNode } from "vue";
import NfDialog from "../src/components/NfDialog.vue";
import NfMenu from "../src/components/NfMenu.vue";
import NfNavigation from "../src/components/NfNavigation.vue";
import NfPopover from "../src/components/NfPopover.vue";
import NfSelect from "../src/components/NfSelect.vue";
import NfThemeChoice from "../src/components/NfThemeChoice.vue";
import { setLocale } from "../src/locale";

let app: App | undefined;
const $ = <T extends HTMLElement>(selector: string) => document.querySelector<T>(selector);

function mount(component: Component, props: Record<string, unknown>) {
  const state = reactive(props);
  const root = document.body.appendChild(document.createElement("div"));
  root.className = "nf";
  app = createApp({ render: () => h(component, state) });
  app.mount(root);
  return state;
}
async function press(target: HTMLElement | null, key: string) {
  target?.dispatchEvent(new KeyboardEvent("keydown", { key, bubbles: true, cancelable: true }));
  await nextTick();
}
beforeAll(() => {
  setLocale("it");
  // jsdom does not lay out the page: without a size a button counts as out of sight, and its list closes
  Element.prototype.getBoundingClientRect = () => new DOMRect(20, 20, 200, 40);
  Object.defineProperty(HTMLElement.prototype, "offsetParent", { configurable: true, get() { return this.parentElement; } });
  globalThis.ResizeObserver ??= class { observe() {} unobserve() {} disconnect() {} };
  Element.prototype.scrollIntoView ??= () => {};
});
afterEach(() => {
  app?.unmount();
  document.body.replaceChildren();
});

describe("NfNavigation: folders", () => {
  const folders = [{ name: "Casa", count: 2 }, { name: "Lavoro", count: 4 }];
  const arrow = () => $<HTMLButtonElement>(".nf-sidebar__arrow");
  const isOpen = () => arrow()?.getAttribute("aria-expanded") === "true" && $(".nf-sidebar__folders")?.style.display !== "none";
  const current = () => $("[aria-current='page']")?.textContent?.replace(/\s+/g, " ").trim();

  it("are closed at the start; the arrow opens them and the choice is told", async () => {
    const chosen: boolean[] = [];
    mount(NfNavigation, { current: "notes", folders, "onUpdate:foldersOpen": (open: boolean) => chosen.push(open) });
    expect(isOpen()).toBe(false);
    expect(document.getElementById(arrow()!.getAttribute("aria-controls")!)).toBe($(".nf-sidebar__folders"));
    arrow()!.click();
    await nextTick();
    expect(isOpen()).toBe(true);
    // Like Safari, jsdom does not focus a button which is clicked
    await press(document.activeElement as HTMLElement, "ArrowRight");
    await press(document.activeElement as HTMLElement, "ArrowLeft");
    expect(isOpen()).toBe(false);
    expect(chosen).toEqual([true, false]);
  });

  it("have no arrow when there is none, or outside the sidebar", async () => {
    const state = mount(NfNavigation, { current: "notes", folders: [] as typeof folders, shape: "sidebar" });
    expect(arrow()).toBeNull();
    state.folders = folders;
    await nextTick();
    expect(arrow()).not.toBeNull();
    state.shape = "rail";
    await nextTick();
    expect(arrow()).toBeNull();
  });

  it("open by themselves when one is entered from elsewhere, without changing the choice", async () => {
    const chosen: boolean[] = [];
    const state = mount(NfNavigation, { current: "folders", folder: null as string | null, folders, "onUpdate:foldersOpen": (open: boolean) => chosen.push(open) });
    expect(current()).toBe("Cartelle");
    state.folder = "Lavoro";
    await nextTick();
    expect([isOpen(), current(), chosen]).toEqual([true, "Lavoro4", []]);
    // Closed while inside: the section stands for the folder, and the focus stays on the arrow
    $(".nf-sidebar__folder")!.focus();
    await press($(".nf-sidebar__folder"), "ArrowLeft");
    expect([isOpen(), current(), document.activeElement]).toEqual([false, "Cartelle", arrow()]);
  });
});

describe("NfSelect", () => {
  const options = [{ value: "auto", label: "Come il sistema" }, { value: "it", label: "Italiano", disabled: true }, { value: "en", label: "English" }];
  const button = () => $<HTMLButtonElement>("[role='combobox']");
  const active = () => document.getElementById(button()?.getAttribute("aria-activedescendant") ?? "")?.textContent?.trim();

  it("chooses with the keyboard, skipping what is disabled", async () => {
    const chosen: string[] = [];
    mount(NfSelect, { options, modelValue: "auto", label: "Lingua", "onUpdate:modelValue": (value: string) => chosen.push(value) });
    button()!.focus();
    await press(button(), "ArrowDown");
    expect([button()!.getAttribute("aria-expanded"), active()]).toEqual(["true", "Come il sistema"]);
    await press(button(), "ArrowDown");
    expect(active()).toBe("English");
    await press(button(), "Escape");
    expect([button()!.getAttribute("aria-expanded"), chosen]).toEqual(["false", []]);
    await press(button(), "Enter");
    await press(button(), "e");
    await press(button(), "Enter");
    expect(chosen).toEqual(["en"]);
  });
});

describe("NfPopover: a menu opened with a click, where the click does not focus the button", () => {
  const items = [{ id: "a", label: "Area" }, { id: "b", label: "File" }];
  const menu = () => $(".nf-floating");
  const setUp = () => mount({
    render: () => h(NfPopover, null, { button: ({ toggle }: { toggle: () => void }) => h("button", { id: "button", onClick: toggle }, "Allega"), default: () => h(NfMenu, { items, label: "Allega" }) }),
  }, {});

  /** The panel listens to the keys once it has its place */
  const open = async () => {
    $("#button")!.click();
    await new Promise((resolve) => setTimeout(resolve));
  };

  it("goes through the choices with the arrows, and Esc closes it and gives the focus to the button", async () => {
    setUp();
    await open();
    expect(menu()).not.toBeNull();
    expect(document.activeElement).toBe(document.body);
    // Every element has the same place in jsdom: only the first step can be checked here, the others in a browser
    await press(document.body, "ArrowDown");
    expect(menu()!.contains(document.activeElement)).toBe(true);
    await press(document.activeElement as HTMLElement, "Escape");
    expect(menu()).toBeNull();
    expect(document.activeElement).toBe($("#button"));
  });

  it("leaves the focus to who is writing", async () => {
    setUp();
    const field = document.body.appendChild(document.createElement("input"));
    field.focus();
    await open();
    await press(field, "Escape");
    expect(menu()).toBeNull();
    expect(document.activeElement).toBe(field);
  });
});

describe("Esc with a panel open in a window", () => {
  const settle = () => new Promise((resolve) => setTimeout(resolve));
  const options = [{ value: "a", label: "Casa" }, { value: "b", label: "Lavoro" }];
  const contents: Record<string, () => VNode> = {
    NfSelect: () => h(NfSelect, { id: "opener", modelValue: "a", options, label: "Cartella" }),
    NfPopover: () => h(NfPopover, null, { button: ({ toggle }: { toggle: () => void }) => h("button", { type: "button", id: "opener", onClick: toggle }, "Apri"), default: () => h(NfMenu, { items: [{ id: "a", label: "Area" }], label: "Apri" }) }),
  };

  it.each(Object.keys(contents))("closes the panel first and the window after: %s", async (name) => {
    let closed = 0;
    mount({ render: () => h(NfDialog, { title: "Esporta", onClose: () => closed++ }, { default: contents[name] }) }, {});
    const dialog = $("[role='dialog']")!;
    (dialog.querySelector<HTMLElement>("[role='combobox']") ?? $("#opener"))!.click();
    await settle();
    expect($(".nf-floating")).not.toBeNull();
    await press(document.activeElement as HTMLElement, "Escape");
    expect([$(".nf-floating"), closed]).toEqual([null, 0]);
    expect(dialog.contains(document.activeElement)).toBe(true);
    await press(document.activeElement as HTMLElement, "Escape");
    expect(closed).toBe(1);
  });
});

describe("NfThemeChoice", () => {
  const options = [{ value: "auto", title: "Come il sistema" }, { value: "light", title: "Chiaro" }, { value: "blue-dark", title: "Blu scuro" }];
  const samples = () => [...document.querySelectorAll(".nf-theme__sample")].map((sample) => (
    [...sample.querySelectorAll<HTMLElement>("i")].map(({ dataset }) => [dataset.theme, dataset.palette].filter(Boolean).join(" "))
  ));

  it("shows each theme in its colours, and the one of the system half light and half dark", () => {
    mount(NfThemeChoice, { modelValue: "light", label: "Tema", options });
    expect(samples()).toEqual([["light", "dark"], ["light"], ["dark blue"]]);
  });

  it("is a group of radio buttons with a name and a state", async () => {
    let chosen = "";
    const state = mount(NfThemeChoice, { modelValue: "light", label: "Tema", options, "onUpdate:modelValue": (value: string) => { chosen = value; } });
    const inputs = [...document.querySelectorAll<HTMLInputElement>("[role='radiogroup'][aria-label='Tema'] input[type='radio']")];
    expect(inputs.map(({ labels, checked }) => [labels?.[0]?.textContent?.trim(), checked])).toEqual([["Come il sistema", false], ["Chiaro", true], ["Blu scuro", false]]);
    expect($(".nf-theme__sample")?.getAttribute("aria-hidden")).toBe("true");
    inputs[2]!.click();
    expect(chosen).toBe("blue-dark");
    state.modelValue = "blue-dark";
    await nextTick();
    expect(inputs.map(({ checked }) => checked)).toEqual([false, false, true]);
  });
});
