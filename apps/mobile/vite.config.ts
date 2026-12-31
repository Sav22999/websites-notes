import vue from "@vitejs/plugin-vue";
import { defineConfig } from "vite";

/** On a touch screen :hover stays on what is under the last touch: those styles are only for a mouse or a trackpad */
const hoverOnlyWithMouse = {
  postcssPlugin: "hover-only-with-mouse",
  Rule(rule: any, { AtRule }: any) {
    const withHover = rule.selectors.filter((selector: string) => selector.includes(":hover"));
    if (!withHover.length || rule.parent.params === "(hover: hover)") return;
    const media = new AtRule({ name: "media", params: "(hover: hover)" });
    media.append(rule.clone({ selectors: withHover }));
    rule.after(media);
    const others = rule.selectors.filter((selector: string) => !selector.includes(":hover"));
    if (others.length) rule.selectors = others;
    else rule.remove();
  },
};

export default defineConfig({
  plugins: [
    vue(),
    // Only the development server needs a connection
    { name: "csp", apply: "build", transformIndexHtml: (html) => html.replace(" ws://localhost:*", "") },
  ],
  css: { postcss: { plugins: [hoverOnlyWithMouse] } },
  // The files are opened from inside the app, not from a website
  base: "./",
  build: { target: ["safari16", "chrome100"], assetsInlineLimit: 0 },
  server: { port: 5190, strictPort: true, fs: { allow: ["../.."] } },
});
