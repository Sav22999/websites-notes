import { describe, expect, it } from "vitest";
import { cleanNoteHtml, noteHtmlToText } from "../src";

describe("cleanNoteHtml", () => {
  it("keeps the formatting of the add-on", () => {
    const html = '<b>a</b> <mark>b</mark> <a href="https://example.com/">c</a><ul><li>d</li></ul>';
    expect(cleanNoteHtml(html)).toBe(html);
  });

  it("keeps only the known text colours, and only on a span", () => {
    expect(cleanNoteHtml('<span data-text-color="red">a</span>')).toBe('<span data-text-color="red">a</span>');
    expect(cleanNoteHtml('<span data-text-color="pink">a</span>')).toBe("<span>a</span>");
    expect(cleanNoteHtml('<b data-text-color="red" style="color:red">a</b>')).toBe("<b>a</b>");
  });

  it("removes what could run code", () => {
    expect(cleanNoteHtml('<img src="x" onerror="alert(1)">')).toBe('<img src="x">');
    expect(cleanNoteHtml('<img/onerror="alert(1)" src=x>')).toBe('<img src="x">');
    expect(cleanNoteHtml('<img src="x"onerror="alert(1)">')).toBe('<img src="x">');
    expect(cleanNoteHtml("<script>alert(1)</script><svg onload=alert(1)></svg>a")).toBe("a");
    expect(cleanNoteHtml('<a href="java\nscript:alert(1)">a</a>')).toBe("<a>a</a>");
    expect(cleanNoteHtml('<a href="data:text/html,x">a</a>')).toBe("<a>a</a>");
    expect(cleanNoteHtml('<section><iframe src="//x"></iframe><b onclick="x()">a</b></section>')).toBe("<span><b>a</b></span>");
  });

  it("is stable: cleaning twice changes nothing", () => {
    const once = cleanNoteHtml('<form><p>a<table><tr><td>b</td></tr></table></form><math><mi>x</mi></math>');
    expect(cleanNoteHtml(once)).toBe(once);
  });
});

describe("noteHtmlToText", () => {
  it("separates the blocks and drops the tags", () => {
    expect(noteHtmlToText("<div>a <b>b</b></div><ul><li>c</li><li>d</li></ul>e<br>f")).toBe("a b\nc\nd\ne\nf");
    expect(noteHtmlToText("eggs<div><ul><li>first</li></ul></div>")).toBe("eggs\nfirst");
  });
  it("divides the words around a picture", () => {
    expect(noteHtmlToText('two<img src="https://example.com/a.png">pasted <img src="https://example.com/b.png"> end')).toBe("two pasted end");
  });
});
