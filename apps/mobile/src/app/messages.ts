import { ref, shallowRef } from "vue";

export interface Message { title: string; text?: string; kind?: "info" | "success" | "warning" | "danger"; action?: { label: string; run: () => void } }

/** Short message at the bottom of the screen, for what the user has just done */
export const message = shallowRef<Message | null>(null);
let timer: ReturnType<typeof setTimeout> | undefined;

export function showMessage(next: Message): void {
  message.value = next;
  clearTimeout(timer);
  timer = setTimeout(hideMessage, next.action ? 8000 : 4000);
}

export function hideMessage(): void {
  clearTimeout(timer);
  message.value = null;
}

export interface Question { title: string; text: string; confirm: string; danger?: boolean; run: () => void }
/** Window which asks before something that cannot be undone */
export const question = ref<Question | null>(null);
export const ask = (next: Question) => { question.value = next; };
