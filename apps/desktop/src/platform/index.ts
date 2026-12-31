import type { Platform } from "./types";

export * from "./types";

export async function createPlatform(): Promise<Platform> {
  if ("__TAURI_INTERNALS__" in window) return (await import("./tauri")).createTauriPlatform();
  return (await import("./browser")).createBrowserPlatform();
}
