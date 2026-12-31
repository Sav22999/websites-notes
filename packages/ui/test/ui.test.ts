import { readFileSync } from "node:fs";
import { afterEach, describe, expect, it } from "vitest";
import { defineTexts, setLocale } from "../src/locale";
import { formatNoteDate } from "../src/dates";
import { NOTE_COLOR_NAMES, noteColorName, noteColorStyle, toNoteColor } from "../src/note-colors";
import it_ from "../src/locales/it";
import en from "../src/locales/en";

afterEach(() => setLocale("it"));

describe("texts", () => {
  it("has the same keys and parameters in every language", () => {
    const parameters = (text: string) => [...new Set(Array.from(text.matchAll(/\{(\w+)\}/g), (match) => match[1]))].sort();
    expect(Object.keys(en).sort()).toEqual(Object.keys(it_).sort());
    for (const key of Object.keys(it_) as (keyof typeof it_)[]) expect(parameters(en[key]), key).toEqual(parameters(it_[key]));
  });

  it("chooses the plural and follows the language", () => {
    const text = defineTexts({ it: { notes: "{count} nota|{count} note" }, en: { notes: "{count} note|{count} notes" } });
    setLocale("it-IT");
    expect([text("notes", { count: 1 }), text("notes", { count: 0 }), text("notes", { count: 3 })]).toEqual(["1 nota", "0 note", "3 note"]);
    setLocale("fr");
    expect(text("notes", { count: 3 })).toBe("3 notes");
  });
});

it("writes the dates like the shared list", () => {
  const now = new Date(2026, 11, 31, 12, 0);
  setLocale("it");
  expect(formatNoteDate("2026-12-31 09:05:00", now)).toBe("oggi, 09:05");
  expect(formatNoteDate("2026-12-30 22:37:00", now)).toBe("ieri, 22:37");
  expect(formatNoteDate("2026-12-28 13:20:00", now)).toBe("28 dic, 13:20");
  expect(formatNoteDate("2025-01-02 13:20:00", now)).toBe("2 gen 2025, 13:20");
  expect(formatNoteDate("", now)).toBe("");
  expect(formatNoteDate("nope", now)).toBe("");
});

it("knows the 27 colours and treats the others as no colour", () => {
  expect(NOTE_COLOR_NAMES).toHaveLength(27);
  setLocale("it");
  expect([noteColorName("purple"), noteColorName("violet")]).toEqual(["Viola", "Violetto"]);
  expect([toNoteColor("none"), toNoteColor(undefined), toNoteColor("toString"), toNoteColor("teal")]).toEqual([null, null, null, "teal"]);
  expect(noteColorStyle("none")).toEqual({});
});

it("keeps the lines of an empty place together, also where it is much taller than them", () => {
  const css = readFileSync(`${import.meta.dirname}/../src/styles/components.css`, "utf8");
  expect(/\.nf \.nf-empty \{([^}]*)\}/.exec(css)![1]).toContain("align-content: center");
});
