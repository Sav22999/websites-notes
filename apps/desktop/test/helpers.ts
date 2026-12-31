import { createMemorySecrets, createMemoryStore } from "@notefox/core";
import type { Platform, WindowSpec } from "../src/platform";

export function createTestPlatform() {
  const windows = new Map<string, WindowSpec>();
  const emitted: { target: string | null; event: string; payload: unknown }[] = [];
  const saved: { name: string; text: string }[] = [];
  const platform = {
    os: "mac", kv: createMemoryStore(), secrets: createMemorySecrets(), transport: async () => { throw new Error("offline"); },
    window: { getWorkArea: async () => ({ x: 0, y: 25, width: 1440, height: 800 }), focus: async () => undefined },
    openWindow: async (spec: WindowSpec) => void windows.set(spec.label, spec),
    focusWindow: async (label: string) => windows.has(label),
    closeWindow: async (label: string) => void windows.delete(label),
    emit: async (target: string | null, event: string, payload: unknown) => void emitted.push({ target, event, payload }),
    saveFile: async (name: string, text: string) => { saved.push({ name, text }); return name; },
  } as unknown as Platform;
  return { platform, windows, emitted, saved };
}
