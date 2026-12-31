import { locale } from "./locale";
import { uiText } from "./texts";

/** "oggi, 18:42", "ieri, 21:10", "28 dic, 13:20", "28 dic 2025, 13:20" */
export function formatNoteDate(value: string | number | Date | null | undefined, now: Date = new Date()): string {
  if (value === null || value === undefined || value === "") return "";
  const date = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(date.getTime())) return "";
  const language = locale.value === "it" ? "it-IT" : "en-GB";
  const time = date.toLocaleTimeString(language, { hour: "2-digit", minute: "2-digit" });
  const day = (other: Date) => new Date(other.getFullYear(), other.getMonth(), other.getDate()).getTime();
  const days = Math.round((day(now) - day(date)) / 86400000);
  if (days === 0) return uiText("date.today", { time });
  if (days === 1) return uiText("date.yesterday", { time });
  const year = date.getFullYear() === now.getFullYear() ? undefined : "numeric";
  return `${date.toLocaleDateString(language, { day: "numeric", month: "short", year })}, ${time}`;
}
