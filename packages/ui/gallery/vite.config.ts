import vue from "@vitejs/plugin-vue";
import { defineConfig } from "vite";

/** Page with every shared component, to check them with the mouse, with touch sizes and in both themes */
export default defineConfig({ plugins: [vue()], server: { port: 5180, strictPort: true, fs: { allow: ["../../.."] } } });
