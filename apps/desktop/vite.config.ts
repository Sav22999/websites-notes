import vue from "@vitejs/plugin-vue";
import { defineConfig } from "vite";

export default defineConfig({
  plugins: [vue()],
  clearScreen: false,
  server: { port: 5191, strictPort: true, watch: { ignored: ["**/src-tauri/**"] } },
  // WKWebView of macOS 12, WebView2 and WebKitGTK 2.40
  build: { target: ["safari15.6", "chrome110"], chunkSizeWarningLimit: 900 },
});
