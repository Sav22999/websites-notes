import { defineTexts, locale } from "@notefox/ui";
import { device } from "../native/platform";
import en from "./en";
import it, { type AppText } from "./it";

export const text = defineTexts({ it, en });
export type { AppText };

/** "iPhone", "telefono"... to use as {device} */
export const deviceName = () => text(`device.${device}`);
export const thisDevice = () => text(`this.${device}`);

/** "6 gennaio 2027" */
export function formatDay(date: number | Date, month: "long" | "short" = "long"): string {
  return new Date(date).toLocaleDateString(locale.value === "it" ? "it-IT" : "en-GB", { day: "numeric", month, year: "numeric" });
}

export function formatSize(bytes: number): string {
  const megabytes = bytes / (1024 * 1024);
  return `${megabytes.toLocaleString(locale.value === "it" ? "it-IT" : "en-GB", { maximumFractionDigits: megabytes < 10 ? 1 : 0 })} MB`;
}
