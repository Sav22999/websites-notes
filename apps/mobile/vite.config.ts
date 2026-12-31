import vue from "@vitejs/plugin-vue";
import { defineConfig } from "vite";

export default defineConfig({
  plugins: [vue()],
  // The files are opened from inside the app, not from a website
  base: "./",
  build: { target: ["safari16", "chrome100"], assetsInlineLimit: 0 },
  server: { port: 5190, strictPort: true, fs: { allow: ["../.."] } },
});
