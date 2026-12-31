import { SystemBars, SystemBarsStyle } from "@capacitor/core";
import { isNative } from "./platform";
import { native } from "./plugin";

/** Clock and battery must be readable on the background of the app, not on the one of the system */
export function applyTheme(theme: "system" | "light" | "dark", isDark: boolean): void {
  if (!isNative) return;
  void SystemBars.setStyle({ style: isDark ? SystemBarsStyle.Dark : SystemBarsStyle.Light });
  void native.setTheme({ theme, isDark });
}
