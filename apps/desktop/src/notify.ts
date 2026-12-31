import { shallowReactive } from "vue";

export interface Message { id: number; title: string; text?: string; kind: "info" | "success" | "warning" | "danger" }

export const messages = shallowReactive<Message[]>([]);
let last = 0;

/** Short message at the bottom of the window. Errors stay longer */
export function notify(title: string, text?: string, kind: Message["kind"] = "success"): void {
  const message = { id: ++last, title, text, kind };
  messages.splice(0, messages.length, message);
  setTimeout(() => dismiss(message.id), kind === "success" || kind === "info" ? 4000 : 9000);
}

export function dismiss(id: number): void {
  const index = messages.findIndex((message) => message.id === id);
  if (index !== -1) messages.splice(index, 1);
}
