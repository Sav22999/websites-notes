/** Dates of the snapshot: "YYYY-MM-DD HH:MM:SS", local time of the device, as in the add-on. */

const SNAPSHOT_DATE = /^(\d{4})-(\d{1,2})-(\d{1,2})[ T](\d{1,2}):(\d{1,2})(?::(\d{1,2}))?$/;

const two = (value: number) => String(value).padStart(2, "0");

export function formatSnapshotDate(date: Date): string {
  return `${date.getFullYear()}-${two(date.getMonth() + 1)}-${two(date.getDate())} `
    + `${two(date.getHours())}:${two(date.getMinutes())}:${two(date.getSeconds())}`;
}

/**
 * Milliseconds of a date, 0 when it is missing or not valid. The snapshot format is read by hand:
 * `new Date("2026-12-31 10:00:00")` is not standard and not every engine accepts it.
 */
export function parseSnapshotDate(value: string | null | undefined): number {
  if (value === undefined || value === null || value === "") return 0;
  const parts = typeof value === "string" ? SNAPSHOT_DATE.exec(value) : null;
  const time = parts
    ? new Date(+parts[1], +parts[2] - 1, +parts[3], +parts[4], +parts[5], +(parts[6] ?? 0)).getTime()
    : new Date(value).getTime();
  return Number.isNaN(time) ? 0 : time;
}

/** The dates which the server writes (sign-ins, history) are in its time zone: the same moment, in the time of the device */
export function serverDateToLocal(value: string, timeZone: string): string {
  const wall = Date.parse(`${value.replace(" ", "T")}Z`);
  if (Number.isNaN(wall)) return value;
  try {
    const shown = Date.parse(`${new Date(wall).toLocaleString("sv-SE", { timeZone }).replace(" ", "T")}Z`);
    return formatSnapshotDate(new Date(wall - (shown - wall)));
  } catch {
    return value;
  }
}
