/** Differences between two texts, to compare the versions of a note */
export interface DiffPart { text: string; kind: "same" | "only-first" | "only-second" }

/** Longest common sequence. Beyond this size the table would be too large: the middle is shown as all different */
const MAX_CELLS = 4_000_000;

export function diffTexts(first: string, second: string, by: "words" | "lines" = "words"): DiffPart[] {
  const split = (text: string) => (by === "lines" ? text.split(/(?<=\n)/) : text.split(/(\s+|(?<=[^\s\p{L}\p{N}])|(?=[^\s\p{L}\p{N}]))/u)).filter((part) => part !== "");
  const a = split(first);
  const b = split(second);
  let start = 0;
  while (start < a.length && start < b.length && a[start] === b[start]) start++;
  let end = 0;
  while (end < a.length - start && end < b.length - start && a[a.length - 1 - end] === b[b.length - 1 - end]) end++;

  const parts: DiffPart[] = [];
  const add = (text: string, kind: DiffPart["kind"]) => {
    const previous = parts.at(-1);
    if (previous?.kind === kind) previous.text += text;
    else if (text) parts.push({ text, kind });
  };
  a.slice(0, start).forEach((part) => add(part, "same"));
  const x = a.slice(start, a.length - end);
  const y = b.slice(start, b.length - end);
  if (x.length * y.length > MAX_CELLS) {
    add(x.join(""), "only-first");
    add(y.join(""), "only-second");
  } else {
    const width = y.length + 1;
    const table = new Uint32Array((x.length + 1) * width);
    for (let i = x.length - 1; i >= 0; i--) {
      for (let j = y.length - 1; j >= 0; j--) {
        table[i * width + j] = x[i] === y[j] ? table[(i + 1) * width + j + 1] + 1 : Math.max(table[(i + 1) * width + j], table[i * width + j + 1]);
      }
    }
    let i = 0;
    let j = 0;
    while (i < x.length || j < y.length) {
      if (i < x.length && j < y.length && x[i] === y[j]) {
        add(x[i++], "same");
        j++;
      } else if (j >= y.length || (i < x.length && table[(i + 1) * width + j] >= table[i * width + j + 1])) add(x[i++], "only-first");
      else add(y[j++], "only-second");
    }
  }
  a.slice(a.length - end).forEach((part) => add(part, "same"));
  return parts;
}
