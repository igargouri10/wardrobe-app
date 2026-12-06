/** Today's date in the browser's own time zone, as YYYY-MM-DD. */
export function localToday(now = new Date()): string {
  const y = now.getFullYear(), m = String(now.getMonth() + 1).padStart(2, "0"), d = String(now.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

const fmt = (date: string, opts: Intl.DateTimeFormatOptions) =>
  new Date(`${date}T12:00:00Z`).toLocaleDateString("en-US", { timeZone: "UTC", ...opts });

export const weekdayLong = (date: string) => fmt(date, { weekday: "long" });
export const weekdayShort = (date: string) => fmt(date, { weekday: "short" }).toUpperCase();
export const monthDay = (date: string) => fmt(date, { month: "long", day: "numeric" });
export const longDate = (date: string) => fmt(date, { month: "long", day: "numeric", year: "numeric" });
