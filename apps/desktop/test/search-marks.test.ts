/** The marks of the searched words are drawn over the note, each one as tall as a line of text */
import { joinSearch } from "@notefox/core";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { SearchMarks } from "../src/search-marks";

let resized: () => void;
let observed: Element[];
/** Where jsdom would put the words, which it does not place: the letters are 10 wide, the text is 20 tall */
let top: number;
let marks: SearchMarks;
let root: HTMLElement;
let layer: HTMLElement;

beforeEach(() => {
  observed = [];
  top = 100;
  vi.stubGlobal("ResizeObserver", class {
    constructor(callback: () => void) { resized = callback; }
    observe(element: Element) { observed.push(element); }
    disconnect() { observed = []; }
  });
  Range.prototype.getClientRects = function () {
    return [new DOMRect(this.startOffset * 10, top, (this.endOffset - this.startOffset) * 10, 20)] as unknown as DOMRectList;
  };
  document.body.innerHTML = '<article><div id="layer"></div><div id="text" style="line-height: 28px"></div></article>';
  root = document.querySelector("#text")!;
  layer = document.querySelector("#layer")!;
  marks = new SearchMarks();
});
afterEach(() => marks.clear());

/** Left, top, width and height of each mark */
const boxes = () => Array.from((layer.getAttribute("style") ?? "").matchAll(/M(\S+) (\S+)h(\S+)v([^h]+)h/g), (match) => match.slice(1).map(Number));

it("marks the words next to a picture, to a title and in a code, without touching the note", () => {
  const html = 'one <img src="data:,"> one<h2>one</h2><code style="line-height: 28px">one</code>';
  root.innerHTML = html;
  marks.show(root, layer, joinSearch([], "one"));
  expect(boxes()).toHaveLength(4);
  // A line of 28 around a text of 20
  expect(boxes()[0]).toEqual([0, 96, 30, 28]);
  expect(boxes()[1]).toEqual([10, 96, 30, 28]);
  expect(root.innerHTML).toBe(html);
});

it("follows the words when they move, and goes away with the search", () => {
  root.textContent = "one two";
  marks.show(root, layer, joinSearch([], "two"));
  expect(boxes()).toEqual([[40, 96, 30, 28]]);
  expect(observed).toEqual([root, root.parentElement]);
  top = 150;
  resized();
  expect(boxes()).toEqual([[40, 146, 30, 28]]);
  top = 200;
  root.dispatchEvent(new Event("input"));
  expect(boxes()).toEqual([[40, 196, 30, 28]]);

  marks.show(root, layer, []);
  expect(boxes()).toEqual([]);
  expect(observed).toEqual([]);
  root.dispatchEvent(new Event("input"));
  expect(boxes()).toEqual([]);
});
