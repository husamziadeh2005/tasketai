import type { FocusSessionRow, Priority, TaskRow } from "@/types/database";
import { addDays, dateOfInstant, dateRange, diffDays, formatMinutes, type ISODate } from "./dates";
import { isOpen, priorityWeight } from "./tasks";

/**
 * Productivity analytics computed from real rows. Pure functions: callers pass
 * the records and the user's time zone; nothing here reads the clock except
 * through the `today` argument.
 */

type AnalyticsTask = Pick<
  TaskRow,
  "id" | "status" | "priority" | "due_date" | "completed_at" | "created_at" | "estimated_minutes" | "actual_minutes" | "category_id" | "project_id"
>;
type AnalyticsSession = Pick<FocusSessionRow, "kind" | "duration_seconds" | "started_at" | "task_id">;

export interface DailyPoint {
  date: ISODate;
  completed: number;
  created: number;
  focusMinutes: number;
}

/** Completed tasks, created tasks and focus minutes for each day in range. */
export function dailySeries(tasks: AnalyticsTask[], sessions: AnalyticsSession[], from: ISODate, to: ISODate, timezone: string): DailyPoint[] {
  const points = new Map<ISODate, DailyPoint>(dateRange(from, to).map((date) => [date, { date, completed: 0, created: 0, focusMinutes: 0 }]));
  for (const t of tasks) {
    if (t.completed_at && t.status === "done") {
      const p = points.get(dateOfInstant(t.completed_at, timezone));
      if (p) p.completed++;
    }
    const c = points.get(dateOfInstant(t.created_at, timezone));
    if (c) c.created++;
  }
  for (const s of sessions) {
    if (s.kind !== "focus") continue;
    const p = points.get(dateOfInstant(s.started_at, timezone));
    if (p) p.focusMinutes += s.duration_seconds / 60;
  }
  return [...points.values()].map((p) => ({ ...p, focusMinutes: Math.round(p.focusMinutes) }));
}

/** Groups daily points into consecutive buckets of `size` days (weeks, etc.). */
export function bucketSeries(points: DailyPoint[], size: number): (DailyPoint & { label: ISODate })[] {
  const out: (DailyPoint & { label: ISODate })[] = [];
  for (let i = 0; i < points.length; i += size) {
    const slice = points.slice(i, i + size);
    out.push({
      date: slice[0].date,
      label: slice[0].date,
      completed: slice.reduce((s, p) => s + p.completed, 0),
      created: slice.reduce((s, p) => s + p.created, 0),
      focusMinutes: slice.reduce((s, p) => s + p.focusMinutes, 0),
    });
  }
  return out;
}

export interface CompletionStats {
  /** Tasks due in the period. */
  due: number;
  /** Of those, completed. */
  completedOnTime: number;
  completedLate: number;
  /** completed / due, or null when nothing was due. */
  rate: number | null;
}

/** How many tasks due in [from, to] were completed, and how many on time. */
export function completionStats(tasks: AnalyticsTask[], from: ISODate, to: ISODate, timezone: string): CompletionStats {
  let due = 0;
  let onTime = 0;
  let late = 0;
  for (const t of tasks) {
    if (!t.due_date || t.due_date < from || t.due_date > to || t.status === "cancelled") continue;
    due++;
    if (t.status === "done" && t.completed_at) {
      if (dateOfInstant(t.completed_at, timezone) <= t.due_date) onTime++;
      else late++;
    }
  }
  return { due, completedOnTime: onTime, completedLate: late, rate: due === 0 ? null : (onTime + late) / due };
}

export function countBy<T, K extends string>(items: T[], key: (item: T) => K | null | undefined): Map<K, number> {
  const out = new Map<K, number>();
  for (const item of items) {
    const k = key(item);
    if (k == null) continue;
    out.set(k, (out.get(k) ?? 0) + 1);
  }
  return out;
}

export interface PriorityBreakdown {
  priority: Priority;
  open: number;
  completed: number;
}

export function byPriority(tasks: AnalyticsTask[]): PriorityBreakdown[] {
  const order: Priority[] = ["urgent", "high", "medium", "low"];
  return order.map((priority) => ({
    priority,
    open: tasks.filter((t) => t.priority === priority && isOpen(t)).length,
    completed: tasks.filter((t) => t.priority === priority && t.status === "done").length,
  }));
}

export interface EstimateAccuracy {
  samples: number;
  estimatedMinutes: number;
  actualMinutes: number;
  /** actual / estimated; > 1 means work takes longer than planned. */
  ratio: number | null;
}

/** Compares estimates with recorded actual time on completed tasks. */
export function estimateAccuracy(tasks: AnalyticsTask[]): EstimateAccuracy {
  const samples = tasks.filter((t) => t.status === "done" && t.estimated_minutes && t.actual_minutes);
  const estimated = samples.reduce((s, t) => s + (t.estimated_minutes ?? 0), 0);
  const actual = samples.reduce((s, t) => s + (t.actual_minutes ?? 0), 0);
  return { samples: samples.length, estimatedMinutes: estimated, actualMinutes: actual, ratio: estimated > 0 ? actual / estimated : null };
}

/**
 * Overdue count at the end of each day: tasks due before that day and not
 * completed by then (cancelled tasks excluded).
 */
export function overdueTrend(tasks: AnalyticsTask[], days: ISODate[], timezone: string): { date: ISODate; overdue: number }[] {
  return days.map((date) => ({
    date,
    overdue: tasks.filter((t) => {
      if (!t.due_date || t.due_date >= date || t.status === "cancelled") return false;
      if (dateOfInstant(t.created_at, timezone) > date) return false;
      if (t.status === "done" && t.completed_at) return dateOfInstant(t.completed_at, timezone) > date;
      return true;
    }).length,
  }));
}

/** Percentage change from previous to current, or null when undefined. */
export function percentChange(current: number, previous: number): number | null {
  if (previous === 0) return current === 0 ? 0 : null;
  return ((current - previous) / previous) * 100;
}

export interface Insight {
  tone: "positive" | "neutral" | "warning";
  text: string;
}

/** Plain-language observations derived from the numbers above. */
export function buildInsights(input: {
  thisWeek: number;
  lastWeek: number;
  completion: CompletionStats;
  accuracy: EstimateAccuracy;
  overdueNow: number;
  focusMinutesWeek: number;
  bestDay?: { date: ISODate; completed: number } | null;
  weightedOpen: number;
}): Insight[] {
  const out: Insight[] = [];
  const change = percentChange(input.thisWeek, input.lastWeek);
  if (input.thisWeek > 0 && change !== null && Math.abs(change) >= 10) {
    out.push({
      tone: change > 0 ? "positive" : "warning",
      text: `You completed ${input.thisWeek} task${input.thisWeek === 1 ? "" : "s"} in the last 7 days, ${Math.abs(Math.round(change))}% ${change > 0 ? "more" : "fewer"} than the week before.`,
    });
  } else if (input.thisWeek > 0) {
    out.push({ tone: "neutral", text: `You completed ${input.thisWeek} task${input.thisWeek === 1 ? "" : "s"} in the last 7 days.` });
  }
  if (input.completion.rate !== null) {
    const pct = Math.round(input.completion.rate * 100);
    out.push({
      tone: pct >= 80 ? "positive" : pct >= 50 ? "neutral" : "warning",
      text: `${pct}% of the tasks due in the last 30 days are done (${input.completion.completedLate} finished late).`,
    });
  }
  if (input.accuracy.samples >= 3 && input.accuracy.ratio !== null) {
    const r = input.accuracy.ratio;
    if (r > 1.2) out.push({ tone: "warning", text: `Tasks take about ${Math.round((r - 1) * 100)}% longer than you estimate. Pad your estimates.` });
    else if (r < 0.8) out.push({ tone: "neutral", text: `You finish tasks about ${Math.round((1 - r) * 100)}% faster than you estimate.` });
    else out.push({ tone: "positive", text: "Your time estimates are accurate (within 20%)." });
  }
  if (input.overdueNow > 0) {
    out.push({
      tone: "warning",
      text: `${input.overdueNow} task${input.overdueNow === 1 ? " is" : "s are"} overdue. Reschedule or finish ${input.overdueNow === 1 ? "it" : "them"} first.`,
    });
  }
  if (input.focusMinutesWeek > 0) {
    out.push({ tone: "neutral", text: `You focused for ${formatMinutes(input.focusMinutesWeek)} in the last 7 days.` });
  }
  if (input.bestDay && input.bestDay.completed > 1) {
    out.push({ tone: "positive", text: `Your most productive day recently: ${input.bestDay.completed} tasks completed.` });
  }
  return out;
}

/** Sum of priority weights of open tasks: a rough measure of pending load. */
export function weightedOpen(tasks: AnalyticsTask[]): number {
  return tasks.filter(isOpen).reduce((s, t) => s + priorityWeight(t.priority), 0);
}

export function lastNDays(today: ISODate, n: number): { from: ISODate; to: ISODate } {
  return { from: addDays(today, -(n - 1)), to: today };
}

export function daysBetween(a: ISODate, b: ISODate) {
  return diffDays(a, b);
}
