import { readFileSync } from "node:fs";
import { expect, it, vi } from "vitest";
import { createApp, h, nextTick, reactive, ref } from "vue";
import { appKey, type App } from "../src/app";
import TrayIconList from "../src/parts/TrayIconList.vue";

const read = (name: string) => readFileSync(`${import.meta.dirname}/../src/tray/${name}.svg`, "utf8");

it("chooses the icon with the common choices, each one shown on a light and on a dark bar", async () => {
  const icon = ref("auto");
  const change = vi.fn((value: string) => { icon.value = value; });
  const root = document.body.appendChild(document.createElement("div"));
  const view = createApp({ render: () => h(TrayIconList, { modelValue: icon.value as "auto", "onUpdate:modelValue": change }) });
  view.provide(appKey, reactive({ platform: { os: "mac" } }) as unknown as App);
  view.mount(root);
  const inputs = [...root.querySelectorAll("input")];
  expect(inputs.map((input) => [input.value, input.checked])).toEqual([["auto", true], ["white", false], ["black", false], ["orange", false], ["green", false]]);
  const samples = [...root.querySelectorAll(".app-tray-icons__sample")];
  expect(samples.map((sample) => [...sample.querySelectorAll<HTMLElement>("b")].map((drawing) => drawing.style.background))).toEqual([["black", "white"], ["white", "white"], ["black", "black"], [], []]);
  expect(samples.map((sample) => sample.querySelectorAll("img").length)).toEqual([0, 0, 0, 2, 2]);
  inputs[4]!.click();
  await nextTick();
  expect(change).toHaveBeenCalledWith("green");
  expect(inputs[4]!.checked).toBe(true);
  view.unmount();
});

it("draws the icon with one colour from the same sheet and the same pencil as the official one", () => {
  const paths = (svg: string) => [...svg.matchAll(/<path d="([^"]+)"/g)].map((match) => match[1]);
  const [sheet, , pencil] = paths(read("orange"));
  expect(new Set(paths(read("mono")))).toEqual(new Set([sheet, pencil]));
});
