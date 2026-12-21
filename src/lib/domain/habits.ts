import { addDays, dayOfWeek, type ISODate } from "./dates";

export const WEEKDAY_SHORT = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

export function isScheduled(daysOfWeek: number[], date: ISODate): boolean {
  return daysOfWeek.includes(dayOfWeek(date));
}

/**
 * Current streak: consecutive scheduled days completed, counting back from
 * today. Today only breaks the streak once it is over, so an unfinished
 * today does not reset a streak built on previous days.
 */
export function currentStreak(daysOfWeek: number[], completed: Set<ISODate>, today: ISODate): number {
  if (daysOfWeek.length === 0) return 0;
  let streak = 0;
  let day = today;
  for (let i = 0; i < 3660; i++) {
    if (isScheduled(daysOfWeek, day)) {
      if (completed.has(day)) streak++;
      else if (day !== today) break;
    }
    day = addDays(day, -1);
  }
  return streak;
}

/** Longest run of consecutive completed scheduled days in the given history. */
export function longestStreak(daysOfWeek: number[], completed: Set<ISODate>, from: ISODate, to: ISODate): number {
  let best = 0;
  let run = 0;
  for (let day = from; day <= to; day = addDays(day, 1)) {
    if (!isScheduled(daysOfWeek, day)) continue;
    if (completed.has(day)) {
      run++;
      best = Math.max(best, run);
    } else if (day !== to) {
      run = 0;
    }
  }
  return best;
}

/** Share (0–1) of scheduled days in [from, to] that were completed. */
export function completionRate(daysOfWeek: number[], completed: Set<ISODate>, from: ISODate, to: ISODate): number {
  let scheduled = 0;
  let done = 0;
  for (let day = from; day <= to; day = addDays(day, 1)) {
    if (!isScheduled(daysOfWeek, day)) continue;
    scheduled++;
    if (completed.has(day)) done++;
  }
  return scheduled === 0 ? 0 : done / scheduled;
}

export function describeDays(daysOfWeek: number[]): string {
  const sorted = [...daysOfWeek].sort();
  if (sorted.length === 7) return "Every day";
  if (sorted.join() === "0,1,2,3,4") return "Sun–Thu";
  if (sorted.join() === "1,2,3,4,5") return "Mon–Fri";
  if (sorted.join() === "5,6") return "Weekends";
  return sorted.map((d) => WEEKDAY_SHORT[d]).join(", ");
}
