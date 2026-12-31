import { SystemBars, SystemBarsStyle } from "@capacitor/core";
import { isNative } from "./platform";

/** Clock and battery must be readable on the background of the app, not on the one of the system */
export function applyTheme(isDark: boolean): void {
  if (isNative) void SystemBars.setStyle({ style: isDark ? SystemBarsStyle.Dark : SystemBarsStyle.Light });
}
