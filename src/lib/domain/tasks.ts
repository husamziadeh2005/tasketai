import type { Priority, Recurrence, TaskRow, TaskStatus } from "@/types/database";
import { addMonths, addDays, dayOfWeek, diffDays, hhmmToMinutes, type ISODate } from "./dates";

export const PRIORITIES: { value: Priority; label: string; weight: number }[] = [
  { value: "urgent", label: "Urgent", weight: 4 },
  { value: "high", label: "High", weight: 3 },
  { value: "medium", label: "Medium", weight: 2 },
  { value: "low", label: "Low", weight: 1 },
];

export const STATUSES: { value: TaskStatus; label: string }[] = [
  { value: "todo", label: "To do" },
  { value: "in_progress", label: "In progress" },
  { value: "blocked", label: "Blocked" },
  { value: "done", label: "Done" },
  { value: "cancelled", label: "Cancelled" },
];

export const RECURRENCES: { value: Recurrence; label: string; unit: string }[] = [
  { value: "daily", label: "Daily", unit: "day" },
  { value: "workdays", label: "Every work day", unit: "work day" },
  { value: "weekly", label: "Weekly", unit: "week" },
  { value: "monthly", label: "Monthly", unit: "month" },
  { value: "yearly", label: "Yearly", unit: "year" },
];

export const priorityWeight = (p: Priority) => PRIORITIES.find((x) => x.value === p)?.weight ?? 2;
export const priorityLabel = (p: Priority) => PRIORITIES.find((x) => x.value === p)?.label ?? p;
export const statusLabel = (s: TaskStatus) => STATUSES.find((x) => x.value === s)?.label ?? s;

export function recurrenceLabel(rule: Recurrence | null, interval = 1): string | null {
  if (!rule) return null;
  const meta = RECURRENCES.find((r) => r.value === rule);
  if (!meta) return null;
  if (interval <= 1 || rule === "workdays") return meta.label;
  return `Every ${interval} ${meta.unit}s`;
}

type TaskLike = Pick<TaskRow, "status" | "due_date" | "due_time">;

export const isOpen = (t: Pick<TaskRow, "status">) => t.status !== "done" && t.status !== "cancelled";

/** Overdue = open and its deadline (end of day when no time is set) has passed. */
export function isOverdue(t: TaskLike, today: ISODate, nowMinutes: number): boolean {
  if (!isOpen(t) || !t.due_date) return false;
  if (t.due_date < today) return true;
  if (t.due_date > today) return false;
  return t.due_time ? hhmmToMinutes(t.due_time) < nowMinutes : false;
}

/**
 * Mirrors tk_next_occurrence() in the database so the UI can preview the
 * next date of a recurring task. Monthly keeps the anchor day of month.
 */
export function nextOccurrence(from: ISODate, rule: Recurrence, interval = 1, anchorDay?: number, workDays: number[] = [0, 1, 2, 3, 4]): ISODate {
  switch (rule) {
    case "daily":
      return addDays(from, interval);
    case "weekly":
      return addDays(from, 7 * interval);
    case "yearly":
      return addMonths(from, 12 * interval);
    case "monthly": {
      const target = addMonths(`${from.slice(0, 7)}-01`, interval);
      const anchor = anchorDay ?? Number(from.slice(8, 10));
      const last = Number(addDays(addMonths(target, 1), -1).slice(8, 10));
      return `${target.slice(0, 8)}${String(Math.min(anchor, last)).padStart(2, "0")}`;
    }
    case "workdays": {
      let next = from;
      for (let i = 0; i < 7; i++) {
        next = addDays(next, 1);
        if (workDays.includes(dayOfWeek(next))) return next;
      }
      return addDays(from, 1);
    }
  }
}

// ---------------------------------------------------------------------------
// Priority scoring
// ---------------------------------------------------------------------------

export interface ScoreContext {
  today: ISODate;
  nowMinutes: number;
  /**
   * The user's real today, when scoring for another day (e.g. planning
   * tomorrow during the evening review). Reasons are worded relative to it.
   */
  labelToday?: ISODate;
}

/** Deadline wording, relative to the user's real today. */
function deadlineReason(task: ScorableTask & { due_date: ISODate }, ctx: ScoreContext): string {
  const ref = ctx.labelToday ?? ctx.today;
  const days = diffDays(ref, task.due_date);
  const at = task.due_time ? ` at ${task.due_time.slice(0, 5)}` : "";
  const overdue = ctx.labelToday ? days < 0 : isOverdue(task, ctx.today, ctx.nowMinutes);
  if (overdue) {
    const late = Math.max(0, -days);
    return late === 0 ? "Overdue today" : `Overdue by ${late} day${late === 1 ? "" : "s"}`;
  }
  if (days === 0) return `Due today${at}`;
  if (days === 1) return `Due tomorrow${at}`;
  if (days <= 7) return days <= 3 ? `Due in ${days} days` : "Due this week";
  return `Due in ${days} days`;
}

export interface TaskScore {
  score: number;
  /** Short, human explanations, most important first. */
  reasons: string[];
}

type ScorableTask = Pick<TaskRow, "priority" | "status" | "due_date" | "due_time" | "estimated_minutes" | "scheduled_at">;

/**
 * Importance score (0–100) from urgency, deadline proximity, priority, effort
 * and status. Deterministic and explainable: every point comes with a reason.
 */
export function scoreTask(task: ScorableTask, ctx: ScoreContext): TaskScore {
  if (!isOpen(task)) return { score: 0, reasons: [] };
  const parts: { points: number; reason: string }[] = [];

  // Priority: up to 40 points.
  const pw = priorityWeight(task.priority);
  parts.push({ points: pw * 10, reason: `${priorityLabel(task.priority)} priority` });

  // Deadline proximity: up to 45 points.
  if (task.due_date) {
    const days = diffDays(ctx.today, task.due_date);
    const reason = deadlineReason({ ...task, due_date: task.due_date }, ctx);
    const points = isOverdue(task, ctx.today, ctx.nowMinutes)
      ? 45
      : days === 0
        ? 38
        : days === 1
          ? 28
          : days <= 3
            ? 20
            : days <= 7
              ? 10
              : Math.max(0, 6 - Math.floor(days / 7));
    parts.push({ points, reason });
  }

  // Status: momentum on started work, penalty for blocked work.
  if (task.status === "in_progress") parts.push({ points: 8, reason: "Already in progress" });
  if (task.status === "blocked") parts.push({ points: -20, reason: "Blocked" });

  // Effort: quick wins get a nudge; big tasks due soon need an early start.
  const est = task.estimated_minutes ?? 0;
  if (est > 0 && est <= 20) parts.push({ points: 5, reason: "Quick win" });
  if (est >= 120 && task.due_date && diffDays(ctx.today, task.due_date) <= 3) {
    parts.push({ points: 7, reason: "Large task due soon" });
  }

  const score = Math.max(
    0,
    Math.min(
      100,
      parts.reduce((s, p) => s + p.points, 0),
    ),
  );
  const reasons = parts
    .filter((p) => p.points > 0 || p.reason === "Blocked")
    .sort((a, b) => Math.abs(b.points) - Math.abs(a.points))
    .map((p) => p.reason);
  return { score, reasons };
}

// ---------------------------------------------------------------------------
// Daily planning
// ---------------------------------------------------------------------------

export interface PlannedTask<T> {
  task: T;
  score: TaskScore;
  minutes: number;
  /** Minutes planned up to and including this task. */
  cumulative: number;
  fits: boolean;
}

export interface DayPlan<T> {
  items: PlannedTask<T>[];
  plannedMinutes: number;
  capacityMinutes: number;
  overflowMinutes: number;
}

/** Default effort when a task has no estimate. */
export const DEFAULT_ESTIMATE = 30;

/**
 * Suggested order for today's candidates (due today, overdue, in progress or
 * scheduled today): highest score first, ties broken by earlier deadline then
 * shorter effort. Never changes any task; it only proposes an order.
 */
export function planDay<T extends ScorableTask>(tasks: T[], ctx: ScoreContext, capacityMinutes: number): DayPlan<T> {
  const scored = tasks
    .filter(isOpen)
    .map((task) => ({ task, score: scoreTask(task, ctx), minutes: task.estimated_minutes ?? DEFAULT_ESTIMATE }))
    .sort((a, b) => b.score.score - a.score.score || (a.task.due_date ?? "9999").localeCompare(b.task.due_date ?? "9999") || a.minutes - b.minutes);

  let cumulative = 0;
  const items = scored.map((s) => {
    cumulative += s.minutes;
    return { ...s, cumulative, fits: cumulative <= capacityMinutes };
  });
  return {
    items,
    plannedMinutes: cumulative,
    capacityMinutes,
    overflowMinutes: Math.max(0, cumulative - capacityMinutes),
  };
}

// ---------------------------------------------------------------------------
// Workload
// ---------------------------------------------------------------------------

export interface DayLoad {
  date: ISODate;
  minutes: number;
  taskCount: number;
  capacity: number;
  ratio: number;
  level: "free" | "light" | "balanced" | "busy" | "overloaded";
}

type LoadTask = Pick<TaskRow, "status" | "due_date" | "estimated_minutes" | "scheduled_at" | "start_date"> & {
  /** Local date of scheduled_at, when scheduled. */
  scheduled_date?: ISODate | null;
};

/** The day a task's work is planned for: its time block, else its due date. */
export function workDayOf(task: LoadTask): ISODate | null {
  return task.scheduled_date ?? task.due_date ?? null;
}

/** Planned minutes per day compared with daily capacity (non-work days have none). */
export function workloadByDay(tasks: LoadTask[], days: ISODate[], capacityMinutes: number, workDays: number[]): DayLoad[] {
  const byDay = new Map<ISODate, { minutes: number; count: number }>();
  for (const t of tasks) {
    if (!isOpen(t)) continue;
    const day = workDayOf(t);
    if (!day) continue;
    const entry = byDay.get(day) ?? { minutes: 0, count: 0 };
    entry.minutes += t.estimated_minutes ?? DEFAULT_ESTIMATE;
    entry.count += 1;
    byDay.set(day, entry);
  }
  return days.map((date) => {
    const { minutes = 0, count = 0 } = byDay.get(date) ?? {};
    const capacity = workDays.includes(dayOfWeek(date)) ? capacityMinutes : Math.round(capacityMinutes / 3);
    const ratio = capacity > 0 ? minutes / capacity : 0;
    const level: DayLoad["level"] = minutes === 0 ? "free" : ratio > 1 ? "overloaded" : ratio > 0.85 ? "busy" : ratio > 0.4 ? "balanced" : "light";
    return { date, minutes, taskCount: count, capacity, ratio, level };
  });
}
