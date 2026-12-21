import type { Priority, Recurrence } from "@/types/database";
import { addDays, dayOfWeek, isISODate, startOfWeek, type ISODate } from "./dates";

/**
 * Natural-language quick add.
 *
 *   "Submit lab report tomorrow 5pm !high #University @Learning +exam ~45m"
 *
 *   !urgent !high !medium !low (or !1–!4)  priority
 *   #Project                               project (prefix match, - or _ for spaces)
 *   @Category                              category (prefix match)
 *   +tag                                   tag (created when new)
 *   ~45m ~1h ~1h30m ~90                    estimate
 *   today, tomorrow, mon…sun, next week,
 *   in 3 days, 24 dec, dec 24, 24/12,
 *   2026-12-24                             due date
 *   17:00, 5pm, 5:30pm, at 9               due time
 *   daily, every day, weekly, every 2 weeks,
 *   every workday, monthly, yearly         recurrence
 *
 * Everything not recognised stays in the title.
 */

export interface NamedRef {
  id: string;
  name: string;
}

export interface QuickAddContext {
  today: ISODate;
  weekStartsOn?: number;
  projects?: NamedRef[];
  categories?: NamedRef[];
  tags?: NamedRef[];
}

export interface QuickAddResult {
  title: string;
  priority?: Priority;
  dueDate?: ISODate;
  dueTime?: string;
  projectId?: string;
  categoryId?: string;
  tagIds: string[];
  newTags: string[];
  estimatedMinutes?: number;
  recurrence?: Recurrence;
  recurrenceInterval?: number;
  /** Human-readable chips describing what was recognised. */
  chips: string[];
}

const WEEKDAYS = ["sunday", "monday", "tuesday", "wednesday", "thursday", "friday", "saturday"];
const MONTHS = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];
const PRIORITY_WORDS: Record<string, Priority> = {
  urgent: "urgent",
  u: "urgent",
  "1": "urgent",
  p1: "urgent",
  high: "high",
  h: "high",
  "2": "high",
  p2: "high",
  medium: "medium",
  med: "medium",
  m: "medium",
  "3": "medium",
  p3: "medium",
  low: "low",
  l: "low",
  "4": "low",
  p4: "low",
};

function weekdayIndex(word: string): number {
  if (word.length < 3) return -1;
  return WEEKDAYS.findIndex((d) => d.startsWith(word));
}

function monthIndex(word: string): number {
  if (word.length < 3) return -1;
  return MONTHS.findIndex((m) => word.startsWith(m));
}

/** Upcoming date with the given day-of-month and month (this year or next). */
function upcomingDate(today: ISODate, month: number, day: number, year?: number): ISODate | undefined {
  const y = year ?? Number(today.slice(0, 4));
  const candidate = `${y}-${String(month + 1).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
  if (!isISODate(candidate)) return undefined;
  if (year === undefined && candidate < today) {
    const next = `${y + 1}${candidate.slice(4)}`;
    return isISODate(next) ? next : undefined;
  }
  return candidate;
}

function parseTime(word: string, next?: string): { time: string; consumed: number } | null {
  let m = /^(\d{1,2}):(\d{2})(am|pm)?$/.exec(word);
  if (m) return to24(Number(m[1]), Number(m[2]), m[3] as "am" | "pm" | undefined, 1);
  m = /^(\d{1,2})(am|pm)$/.exec(word);
  if (m) return to24(Number(m[1]), 0, m[2] as "am" | "pm", 1);
  if (next && /^\d{1,2}(:\d{2})?$/.test(word) && (next === "am" || next === "pm")) {
    const [h, min] = word.split(":").map(Number);
    return to24(h, min || 0, next, 2);
  }
  return null;
}

function to24(h: number, min: number, meridiem: "am" | "pm" | undefined, consumed: number) {
  if (min > 59) return null;
  if (meridiem) {
    if (h < 1 || h > 12) return null;
    if (meridiem === "pm" && h !== 12) h += 12;
    if (meridiem === "am" && h === 12) h = 0;
  }
  if (h > 23) return null;
  return { time: `${String(h).padStart(2, "0")}:${String(min).padStart(2, "0")}`, consumed };
}

function parseEstimate(raw: string): number | undefined {
  const m = /^(?:(\d+(?:\.\d+)?)h)?(?:(\d+)m?)?$/.exec(raw);
  if (!m || (!m[1] && !m[2])) return undefined;
  const minutes = Math.round(Number(m[1] ?? 0) * 60 + Number(m[2] ?? 0));
  return minutes >= 1 && minutes <= 1440 ? minutes : undefined;
}

const normalise = (s: string) => s.toLowerCase().replace(/[-_]+/g, " ").trim();

/** Exact name match first, then prefix match. */
function matchRef(query: string, refs: NamedRef[] = []): NamedRef | undefined {
  const q = normalise(query);
  if (!q) return undefined;
  return refs.find((r) => normalise(r.name) === q) ?? refs.find((r) => normalise(r.name).startsWith(q));
}

export function parseQuickAdd(input: string, ctx: QuickAddContext): QuickAddResult {
  const words = input.trim().split(/\s+/).filter(Boolean);
  const keep: string[] = [];
  const result: QuickAddResult = { title: "", tagIds: [], newTags: [], chips: [] };
  const today = ctx.today;
  const weekStartsOn = ctx.weekStartsOn ?? 0;

  const setDate = (date: ISODate | undefined, label: string) => {
    if (!date || result.dueDate) return false;
    result.dueDate = date;
    result.chips.push(label);
    return true;
  };

  for (let i = 0; i < words.length; i++) {
    const raw = words[i];
    const w = raw.toLowerCase();
    const next = words[i + 1]?.toLowerCase();
    const next2 = words[i + 2]?.toLowerCase();

    // Sigils
    if (w.length > 1 && w.startsWith("!") && PRIORITY_WORDS[w.slice(1)] && !result.priority) {
      result.priority = PRIORITY_WORDS[w.slice(1)];
      result.chips.push(`Priority: ${result.priority}`);
      continue;
    }
    if (raw.length > 1 && raw.startsWith("#")) {
      const p = matchRef(raw.slice(1), ctx.projects);
      if (p && !result.projectId) {
        result.projectId = p.id;
        result.chips.push(`Project: ${p.name}`);
        continue;
      }
    }
    if (raw.length > 1 && raw.startsWith("@")) {
      const c = matchRef(raw.slice(1), ctx.categories);
      if (c && !result.categoryId) {
        result.categoryId = c.id;
        result.chips.push(`Category: ${c.name}`);
        continue;
      }
    }
    if (raw.length > 1 && raw.startsWith("+")) {
      const name = raw.slice(1).replace(/[-_]+/g, " ").slice(0, 32);
      const t = ctx.tags?.find((x) => normalise(x.name) === normalise(name));
      if (t) {
        if (!result.tagIds.includes(t.id)) result.tagIds.push(t.id);
      } else if (!result.newTags.some((n) => normalise(n) === normalise(name))) {
        result.newTags.push(name);
      }
      result.chips.push(`Tag: ${t?.name ?? name}`);
      continue;
    }
    if (w.length > 1 && w.startsWith("~") && result.estimatedMinutes === undefined) {
      const est = parseEstimate(w.slice(1));
      if (est) {
        result.estimatedMinutes = est;
        result.chips.push(`Estimate: ${est}m`);
        continue;
      }
    }

    // Recurrence
    if (!result.recurrence) {
      const simple: Record<string, Recurrence> = {
        daily: "daily",
        weekly: "weekly",
        monthly: "monthly",
        yearly: "yearly",
        weekdays: "workdays",
        workdays: "workdays",
      };
      if (simple[w]) {
        result.recurrence = simple[w];
        result.recurrenceInterval = 1;
        result.chips.push(`Repeats ${w}`);
        continue;
      }
      if (w === "every" && next) {
        const units: Record<string, Recurrence> = {
          day: "daily",
          days: "daily",
          week: "weekly",
          weeks: "weekly",
          month: "monthly",
          months: "monthly",
          year: "yearly",
          years: "yearly",
          workday: "workdays",
          workdays: "workdays",
          weekday: "workdays",
          weekdays: "workdays",
        };
        if (units[next]) {
          result.recurrence = units[next];
          result.recurrenceInterval = 1;
          result.chips.push(`Repeats every ${next}`);
          i += 1;
          continue;
        }
        if (/^\d+$/.test(next) && next2 && units[next2] && units[next2] !== "workdays") {
          result.recurrence = units[next2];
          result.recurrenceInterval = Math.min(365, Math.max(1, Number(next)));
          result.chips.push(`Repeats every ${next} ${next2}`);
          i += 2;
          continue;
        }
        const wd = weekdayIndex(next);
        if (wd >= 0) {
          result.recurrence = "weekly";
          result.recurrenceInterval = 1;
          setDate(addDays(today, (wd - dayOfWeek(today) + 7) % 7), `Every ${WEEKDAYS[wd]}`);
          i += 1;
          continue;
        }
      }
    }

    // Dates
    if (!result.dueDate) {
      if (w === "today" || w === "tod") {
        setDate(today, "Today");
        continue;
      }
      if (w === "tomorrow" || w === "tmr" || w === "tom") {
        setDate(addDays(today, 1), "Tomorrow");
        continue;
      }
      if (w === "next" && next === "week") {
        setDate(addDays(startOfWeek(today, weekStartsOn), 7), "Next week");
        i += 1;
        continue;
      }
      if (w === "in" && next && /^\d+$/.test(next) && next2 && /^(day|days|week|weeks)$/.test(next2)) {
        const n = Number(next) * (next2.startsWith("week") ? 7 : 1);
        setDate(addDays(today, n), `In ${next} ${next2}`);
        i += 2;
        continue;
      }
      const wd = weekdayIndex(w.replace(/[,.]$/, ""));
      if (wd >= 0 && !(w.length < 5 && WEEKDAYS[wd].slice(0, 3) !== w.slice(0, 3))) {
        setDate(addDays(today, (wd - dayOfWeek(today) + 7) % 7), WEEKDAYS[wd][0].toUpperCase() + WEEKDAYS[wd].slice(1));
        continue;
      }
      if (/^\d{4}-\d{2}-\d{2}$/.test(w) && isISODate(w)) {
        setDate(w, w);
        continue;
      }
      let m = /^(\d{1,2})\/(\d{1,2})(?:\/(\d{4}))?$/.exec(w);
      if (m) {
        const d = upcomingDate(today, Number(m[2]) - 1, Number(m[1]), m[3] ? Number(m[3]) : undefined);
        if (setDate(d, w)) continue;
      }
      m = /^(\d{1,2})$/.exec(w);
      if (m && next && monthIndex(next) >= 0) {
        const d = upcomingDate(today, monthIndex(next), Number(m[1]));
        if (setDate(d, `${m[1]} ${next}`)) {
          i += 1;
          continue;
        }
      }
      if (monthIndex(w) >= 0 && next && /^\d{1,2}$/.test(next)) {
        const d = upcomingDate(today, monthIndex(w), Number(next));
        if (setDate(d, `${w} ${next}`)) {
          i += 1;
          continue;
        }
      }
    }

    // Times
    if (!result.dueTime) {
      if (w === "at" && next) {
        const t = parseTime(next, next2) ?? (/^\d{1,2}$/.test(next) ? to24(Number(next), 0, undefined, 1) : null);
        if (t) {
          result.dueTime = t.time;
          result.chips.push(`At ${t.time}`);
          i += t.consumed;
          continue;
        }
      }
      const t = parseTime(w, next);
      if (t) {
        result.dueTime = t.time;
        result.chips.push(`At ${t.time}`);
        i += t.consumed - 1;
        continue;
      }
    }

    keep.push(raw);
  }

  // A time without a date means today; recurrence needs a starting date.
  if ((result.dueTime || result.recurrence) && !result.dueDate) result.dueDate = today;

  result.title = keep.join(" ").trim();
  return result;
}
