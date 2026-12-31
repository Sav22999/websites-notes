import { afterEach, beforeEach, expect, it } from "vitest";
import { createApp, h, type App, type Component } from "vue";
import type { ReadableMessage } from "@notefox/core";
import NfMessage from "../src/components/NfMessage.vue";
import NfMessageDialog from "../src/components/NfMessageDialog.vue";
import { setLocale } from "../src/locale";

let app: App;
const MESSAGE: ReadableMessage = { id: 1, kind: "warning", title: "Una <b>copia</b>", text: "<img src=x onerror=alert(1)>", link: { url: "https://www.notefox.eu/help/", label: "" } };
const events: unknown[] = [];
function mount(component: Component, message: ReadableMessage) {
  const root = document.body.appendChild(document.createElement("div"));
  root.className = "nf";
  app = createApp({ render: () => h(component, { message, onClose: () => events.push("close"), onOpen: (url: string) => events.push(url) }) });
  app.mount(root);
}
const buttons = () => Array.from(document.querySelectorAll<HTMLButtonElement>("button"));
beforeEach(() => { setLocale("it"); events.length = 0; });
afterEach(() => { app.unmount(); document.body.replaceChildren(); });

it("shows a message as text, never as HTML", () => {
  mount(NfMessage, MESSAGE);
  expect([document.querySelector("strong")!.textContent, document.querySelector(".nf-message__text")!.textContent, document.querySelector("b, img")]).toEqual([MESSAGE.title, MESSAGE.text, null]);
  expect(buttons().map((button) => button.getAttribute("aria-label") ?? button.textContent)).toEqual(["Leggi", "Chiudi il messaggio"]);
  buttons().forEach((button) => button.click());
  expect(events).toEqual(["https://www.notefox.eu/help/", "close"]);
});

it("has no button to open without an address", () => {
  mount(NfMessage, { ...MESSAGE, kind: "news", link: null });
  expect([buttons().length, document.querySelector(".nf-notice--warning")]).toEqual([1, null]);
});

it("opens the page of an important message and closes its window", () => {
  mount(NfMessageDialog, { ...MESSAGE, kind: "important", link: { url: "https://www.notefox.eu/help/", label: "Esporta" } });
  expect([buttons().map(({ textContent }) => textContent), document.querySelector(".nf-dialog b, .nf-dialog img")]).toEqual([["Ho capito", "Esporta"], null]);
  document.querySelector("form")!.dispatchEvent(new Event("submit", { cancelable: true }));
  expect(events).toEqual(["https://www.notefox.eu/help/", "close"]);
});

it("has one button for an important message without an address, and Esc closes it", () => {
  mount(NfMessageDialog, { ...MESSAGE, kind: "important", link: null });
  expect(buttons().map(({ textContent }) => textContent)).toEqual(["Ho capito"]);
  document.querySelector(".nf-dialog")!.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true, cancelable: true }));
  expect(events).toEqual(["close"]);
});
