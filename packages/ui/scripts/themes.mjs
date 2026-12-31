// Writes src/styles/themes.css: the other themes of the add-on, as different values of the same names.
// Background, section and primary colour are those of the add-on; the others are derived from them and
// moved until the text is readable (docs/ui-rules.it.md). Run it with: npm run themes -w @notefox/ui
import { writeFileSync } from "node:fs";

const PALETTES = {
  mono: { light: ["#ffffff", "#eeeeee", "#333333"], dark: ["#000000", "#222222", "#ffffff"] },
  blue: { light: ["#ffffff", "#f1f5f9", "#3b82f6"], dark: ["#0f172a", "#1e293b", "#3b82f6"] },
  lavender: { light: ["#ffffff", "#f8f6ff", "#7b68ee"], dark: ["#1a0f1f", "#2d1b3d", "#8b7cf6"] },
  "retro-pink": { light: ["#ffffff", "#fdf2f8", "#be185d"], dark: ["#1a0a14", "#2d1b26", "#ec4899"] },
  matcha: { light: ["#ffffff", "#f8fcf6", "#4a7c59"], dark: ["#0d1510", "#1a2e20", "#7cb342"] },
  forest: { light: ["#ffffff", "#f0fdf4", "#166534"], dark: ["#0a0f0a", "#1a2518", "#22c55e"] },
  "retro-teal": { light: ["#ffffff", "#f0fdfa", "#0f766e"], dark: ["#0a1514", "#1b2e2a", "#14b8a6"] },
};

const parse = (hex) => [1, 3, 5].map((start) => parseInt(hex.slice(start, start + 2), 16));
const format = (rgb) => "#" + rgb.map((value) => Math.round(value).toString(16).padStart(2, "0")).join("");
/** `part` of the first colour, the rest of the second */
const mix = (a, b, part) => format(parse(a).map((value, index) => value * part + parse(b)[index] * (1 - part)));
const luminance = (hex) => {
  const [r, g, b] = parse(hex).map((value) => { const v = value / 255; return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
export const contrast = (a, b) => { const [x, y] = [luminance(a), luminance(b)].sort((m, n) => n - m); return (x + 0.05) / (y + 0.05); };
/** The colour, moved towards black or white until it can be read on all the grounds */
const readable = (color, grounds, ratio, towards) => {
  for (let part = 0; part <= 1; part += 0.02) {
    const moved = mix(towards, color, part);
    if (grounds.every((ground) => contrast(moved, ground) >= ratio)) return moved;
  }
  throw new Error(`No readable colour for ${color}`);
};

function derive([background, section, base], isDark) {
  const far = isDark ? "#ffffff" : "#000000";
  const under = isDark ? section : background;
  const side = isDark ? mix(base, background, 0.12) : mix(base, background, 0.09);
  const tint = mix(base, under, isDark ? 0.16 : 0.1);
  const selected = mix(base, under, isDark ? 0.26 : 0.19);
  const strongest = isDark ? "#ffffff" : mix(base, "#1a1a1a", 0.08);
  const onPrimary = isDark && contrast(base, "#ffffff") < 4.5 ? "#111111" : contrast(base, "#ffffff") >= 3 ? "#ffffff" : "#111111";
  const primary = readable(base, [onPrimary], 4.5, onPrimary === "#ffffff" ? "#000000" : "#ffffff");
  const text = isDark ? mix(base, "#ffffff", 0.05) : strongest;
  let part = isDark ? 0.4 : 0.34;
  while (contrast(text, mix(base, under, part)) < 4.8) part -= 0.02;
  const current = mix(base, under, part);
  return {
    background, section, popover: isDark ? section : background, side, tint, selected, "nav-current": current, highlight: current,
    text, "text-muted": readable(mix(text, under, 0.62), [background, section, side, tint, selected], 4.5, far),
    title: readable(base, [background, section], 3.2, far), accent: readable(base, [background, section, side, tint, selected], 4.6, far),
    "icon-accent": readable(base, [background, section, side, tint], 3, far), primary, "on-primary": onPrimary,
    border: mix(text, under, isDark ? 0.24 : 0.2), off: mix(text, under, isDark ? 0.55 : 0.5), knob: isDark ? section : "#ffffff",
    track: mix(text, under, isDark ? 0.28 : 0.2),
  };
}

let css = "/* Written by scripts/themes.mjs: do not edit by hand */\n";
for (const [name, palette] of Object.entries(PALETTES)) {
  for (const theme of ["light", "dark"]) {
    const values = derive(palette[theme], theme === "dark");
    for (const [a, b, ratio] of [
      ["text", "background", 7], ["text", "section", 7], ["text", "nav-current", 4.5], ["text", "highlight", 4.5], ["on-primary", "primary", 4.5],
      ["accent", "tint", 4.5], ["accent", "selected", 4.5], ["text-muted", "side", 4.5], ["title", "background", 3],
    ]) {
      if (contrast(values[a], values[b]) < ratio) throw new Error(`${name} ${theme}: ${a} on ${b} is ${contrast(values[a], values[b]).toFixed(2)}`);
    }
    css += `[data-theme="${theme}"][data-palette="${name}"] {\n${Object.entries(values).map(([key, value]) => `  --${key}: ${value};\n`).join("")}}\n`;
  }
}
writeFileSync(new URL("../src/styles/themes.css", import.meta.url), css);
console.log("themes.css: %d themes", Object.keys(PALETTES).length * 2);
