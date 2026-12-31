export interface TextPart { text: string; changed: boolean }

const MAX_WORDS = 800;

/** The words of `text` which are not in `other`, to show what changes between two versions */
export function markDifferences(text: string, other: string): TextPart[] {
  const words = text.split(/(\s+)/).filter(Boolean);
  const others = other.split(/(\s+)/).filter(Boolean);
  if (words.length > MAX_WORDS * 2 || others.length > MAX_WORDS * 2) return [{ text, changed: false }];
  // Longest common subsequence
  const lengths = Array.from({ length: words.length + 1 }, () => new Uint16Array(others.length + 1));
  for (let i = words.length - 1; i >= 0; i--) {
    for (let j = others.length - 1; j >= 0; j--) lengths[i][j] = words[i] === others[j] ? lengths[i + 1][j + 1] + 1 : Math.max(lengths[i + 1][j], lengths[i][j + 1]);
  }
  const parts: TextPart[] = [];
  const add = (word: string, changed: boolean) => {
    const last = parts[parts.length - 1];
    if (last && last.changed === changed) last.text += word;
    else parts.push({ text: word, changed });
  };
  let j = 0;
  words.forEach((word, i) => {
    while (j < others.length && word !== others[j] && lengths[i][j + 1] > lengths[i + 1][j]) j++;
    if (j < others.length && word === others[j]) {
      j++;
      add(word, false);
    } else add(word, word.trim() !== "");
  });
  return parts;
}
