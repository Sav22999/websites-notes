import { afterEach, beforeAll, describe, expect, it } from "vitest";
import { createApp, h, nextTick, reactive, type App, type Component } from "vue";
import NfNavigation from "../src/components/NfNavigation.vue";
import NfSelect from "../src/components/NfSelect.vue";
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
    await press(arrow(), "ArrowRight");
    await press(arrow(), "ArrowLeft");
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
