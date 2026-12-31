import type { CapacitorConfig } from "@capacitor/cli";
import { KeyboardResize } from "@capacitor/keyboard";

const config: CapacitorConfig = {
  appId: "eu.notefox.app",
  appName: "Notefox",
  webDir: "dist",
  // Notes and addresses must not end up in the log of the device
  loggingBehavior: "none",
  ios: { contentInset: "never" },
  // The colours of the interface need color-mix(), which arrived with 111
  android: { minWebViewVersion: 111 },
  plugins: {
    Keyboard: { resize: KeyboardResize.Native, resizeOnFullScreen: true },
  },
};

export default config;
