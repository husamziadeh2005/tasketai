import { TZDate } from "@date-fns/tz";

/**
 * Date helpers.
 *
 * Calendar dates (due dates, habit days, …) are plain "YYYY-MM-DD" strings in
 * the user's own time zone. Arithmetic on them is done in UTC so the result
 * never depends on the time zone of the machine running the code (Vercel runs
 * in UTC, browsers in local time). Instants (scheduled_at, completed_at) are
 * ISO timestamps converted to the user's zone with @date-fns/tz.
 */

export const DEFAULT_TIMEZONE = "Asia/Amman";

export type ISODate = string; // YYYY-MM-DD

const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;

export function isISODate(value: unknown): value is ISODate {
  if (typeof value !== "string" || !ISO_DATE.test(value)) return false;
  const d = parseISODate(value);
  return toISODate(d) === value;
}

/** Parses YYYY-MM-DD into a Date at 00:00 UTC. */
export function parseISODate(value: ISODate): Date {
  const [y, m, d] = value.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d));
}

/** Formats a Date's UTC calendar day as YYYY-MM-DD. */
export function toISODate(date: Date): ISODate {
  const y = date.getUTCFullYear();
  const m = String(date.getUTCMonth() + 1).padStart(2, "0");
  const d = String(date.getUTCDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

export function addDays(date: ISODate, days: number): ISODate {
  const d = parseISODate(date);
  d.setUTCDate(d.getUTCDate() + days);
  return toISODate(d);
}

export function addMonths(date: ISODate, months: number): ISODate {
  const d = parseISODate(date);
  const day = d.getUTCDate();
  d.setUTCDate(1);
  d.setUTCMonth(d.getUTCMonth() + months);
  d.setUTCDate(Math.min(day, daysInMonth(toISODate(d))));
  return toISODate(d);
}

/** Whole days from `a` to `b` (positive when b is later). */
export function diffDays(a: ISODate, b: ISODate): number {
  return Math.round((parseISODate(b).getTime() - parseISODate(a).getTime()) / 86_400_000);
}

/** 0 = Sunday … 6 = Saturday. */
export function dayOfWeek(date: ISODate): number {
  return parseISODate(date).getUTCDay();
}

export function daysInMonth(date: ISODate): number {
  const d = parseISODate(date);
  return new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0)).getUTCDate();
}

export function startOfMonth(date: ISODate): ISODate {
  return `${date.slice(0, 7)}-01`;
}

export function endOfMonth(date: ISODate): ISODate {
  return `${date.slice(0, 7)}-${String(daysInMonth(date)).padStart(2, "0")}`;
}

/** First day of the week containing `date`. */
export function startOfWeek(date: ISODate, weekStartsOn = 0): ISODate {
  const offset = (dayOfWeek(date) - weekStartsOn + 7) % 7;
  return addDays(date, -offset);
}

/** Inclusive list of dates from `from` to `to`. */
export function dateRange(from: ISODate, to: ISODate): ISODate[] {
  const out: ISODate[] = [];
  for (let d = from; d <= to; d = addDays(d, 1)) out.push(d);
  return out;
}

/** 6×7 grid of dates covering the month of `date`. */
export function monthGrid(date: ISODate, weekStartsOn = 0): ISODate[] {
  const first = startOfWeek(startOfMonth(date), weekStartsOn);
  return Array.from({ length: 42 }, (_, i) => addDays(first, i));
}

// ---------------------------------------------------------------------------
// Time zone aware helpers
// ---------------------------------------------------------------------------

/** The user's current calendar date. */
export function todayIn(timezone: string, now: Date = new Date()): ISODate {
  const z = new TZDate(now.getTime(), timezone);
  return `${z.getFullYear()}-${String(z.getMonth() + 1).padStart(2, "0")}-${String(z.getDate()).padStart(2, "0")}`;
}

/** Minutes since local midnight for an instant in the user's zone. */
export function minutesOfDayIn(timezone: string, instant: Date | string = new Date()): number {
  const z = new TZDate(new Date(instant).getTime(), timezone);
  return z.getHours() * 60 + z.getMinutes();
}

/** Local calendar date of an instant in the user's zone. */
export function dateOfInstant(instant: string | Date, timezone: string): ISODate {
  return todayIn(timezone, new Date(instant));
}

/** Converts a local date + "HH:MM" in the user's zone to an ISO instant. */
export function zonedToISO(date: ISODate, time: string, timezone: string): string {
  const [y, m, d] = date.split("-").map(Number);
  const [hh, mm] = time.split(":").map(Number);
  return new Date(new TZDate(y, m - 1, d, hh, mm, 0, timezone).getTime()).toISOString();
}

/** "HH:MM" (24h) of an instant in the user's zone. */
export function timeOfInstant(instant: string, timezone: string): string {
  return minutesToHHMM(minutesOfDayIn(timezone, instant));
}

/** Parses "HH:MM" or "HH:MM:SS" into minutes since midnight. */
export function hhmmToMinutes(value: string): number {
  const [h, m] = value.split(":").map(Number);
  return h * 60 + (m || 0);
}

export function minutesToHHMM(minutes: number): string {
  const clamped = Math.max(0, Math.min(24 * 60 - 1, Math.round(minutes)));
  return `${String(Math.floor(clamped / 60)).padStart(2, "0")}:${String(clamped % 60).padStart(2, "0")}`;
}

// ---------------------------------------------------------------------------
// Display
// ---------------------------------------------------------------------------

const fmtCache = new Map<string, Intl.DateTimeFormat>();
function fmt(options: Intl.DateTimeFormatOptions) {
  const key = JSON.stringify(options);
  let f = fmtCache.get(key);
  if (!f) {
    f = new Intl.DateTimeFormat("en-GB", { timeZone: "UTC", ...options });
    fmtCache.set(key, f);
  }
  return f;
}

/** e.g. "Mon 23 Dec" (adds the year when it differs from `today`'s). */
export function formatDate(date: ISODate, today?: ISODate): string {
  const sameYear = !today || date.slice(0, 4) === today.slice(0, 4);
  return fmt({ weekday: "short", day: "numeric", month: "short", ...(sameYear ? {} : { year: "numeric" }) })
    .format(parseISODate(date))
    .replace(",", "");
}

/** e.g. "Monday, 23 December". */
export function formatLongDate(date: ISODate): string {
  return fmt({ weekday: "long", day: "numeric", month: "long" }).format(parseISODate(date)).replace(",", "");
}

export function formatMonth(date: ISODate): string {
  return fmt({ month: "long", year: "numeric" }).format(parseISODate(date));
}

export function formatShortDay(date: ISODate): string {
  return fmt({ weekday: "short" }).format(parseISODate(date));
}

/** Relative label for a due date: Today, Tomorrow, Yesterday, weekday or date. */
export function relativeDay(date: ISODate, today: ISODate): string {
  const diff = diffDays(today, date);
  if (diff === 0) return "Today";
  if (diff === 1) return "Tomorrow";
  if (diff === -1) return "Yesterday";
  if (diff > 1 && diff < 7) return fmt({ weekday: "long" }).format(parseISODate(date));
  return formatDate(date, today);
}

/** "1h 30m", "45m", "2h". */
export function formatMinutes(minutes: number | null | undefined): string {
  if (!minutes || minutes <= 0) return "0m";
  const h = Math.floor(minutes / 60);
  const m = Math.round(minutes % 60);
  if (h === 0) return `${m}m`;
  return m === 0 ? `${h}h` : `${h}h ${m}m`;
}

/** "HH:MM" → "09:30". Accepts "HH:MM:SS" from Postgres. */
export function formatTime(value: string | null | undefined): string {
  return value ? value.slice(0, 5) : "";
}

export function greetingFor(minutesOfDay: number): string {
  if (minutesOfDay < 5 * 60) return "Working late";
  if (minutesOfDay < 12 * 60) return "Good morning";
  if (minutesOfDay < 17 * 60) return "Good afternoon";
  return "Good evening";
}
