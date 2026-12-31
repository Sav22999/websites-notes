import { beforeEach, expect, test, vi } from "vitest";
import { back, canGoBack, detailPage, leavePage, open, openLayer, selectSection } from "../src/app/navigation";

const note = { name: "note", note: { url: "https://example.com", id: "1" } } as const;
beforeEach(() => selectSection("notes"));

test("back closes what is above the page first, then the page", () => {
  open(note);
  const close = vi.fn();
  openLayer(close);
  back();
  expect(close).toHaveBeenCalledOnce();
  expect(detailPage.value).toEqual(note);
  back();
  expect(detailPage.value).toBeFalsy();
  expect(canGoBack()).toBe(false);
});

test("an action chosen in a sheet leaves the page even if the sheet is still closing", () => {
  open(note);
  const close = vi.fn();
  const release = openLayer(close);
  leavePage();
  release();
  expect(close).toHaveBeenCalledOnce();
  expect(detailPage.value).toBeFalsy();
  expect(canGoBack()).toBe(false);
});
