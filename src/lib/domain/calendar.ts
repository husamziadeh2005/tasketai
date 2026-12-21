import type { Priority, Recurrence, TaskRow } from "@/types/database";
import { hhmmToMinutes, type ISODate } from "./dates";
import { DEFAULT_ESTIMATE, isOpen, nextOccurrence } from "./tasks";

export type CalendarView = "month" | "week" | "day";

export interface CalendarEntry {
  /** Unique per rendered item (a task can appear as a block and a deadline). */
  key: string;
  taskId: string;
  title: string;
  date: ISODate;
  /**
   * block: a time block (scheduled_at); deadline: the due date;
   * repeat: a projected future occurrence of a recurring task (read-only).
   */
  kind: "block" | "deadline" | "repeat";
  /** "HH:MM" for blocks and timed deadlines. */
  time: string | null;
  /** Start minute for blocks. */
  start: number | null;
  minutes: number;
  priority: Priority;
  done: boolean;
  projectId: string | null;
}

type CalendarTask = Pick<
  TaskRow,
  | "id"
  | "title"
  | "due_date"
  | "due_time"
  | "estimated_minutes"
  | "priority"
  | "status"
  | "project_id"
  | "recurrence"
  | "recurrence_interval"
  | "recurrence_until"
> & { scheduled_date: ISODate | null; scheduled_time: string | null };

/**
 * Turns tasks into calendar entries for [from, to]. A task time-blocked on its
 * due date shows once (as the block). Open recurring tasks also show their
 * next occurrences as read-only previews; the database creates each real
 * occurrence when the previous one is completed.
 */
export function buildEntries(tasks: CalendarTask[], from: ISODate, to: ISODate, workDays: number[], maxRepeats = 62): CalendarEntry[] {
  const out: CalendarEntry[] = [];
  const inRange = (d: ISODate | null): d is ISODate => d !== null && d >= from && d <= to;

  for (const t of tasks) {
    const base = { taskId: t.id, title: t.title, priority: t.priority, done: t.status === "done", projectId: t.project_id };
    const minutes = t.estimated_minutes ?? DEFAULT_ESTIMATE;

    if (inRange(t.scheduled_date) && t.scheduled_time) {
      out.push({
        ...base,
        key: `b:${t.id}`,
        date: t.scheduled_date,
        kind: "block",
        time: t.scheduled_time,
        start: hhmmToMinutes(t.scheduled_time),
        minutes,
      });
    }
    if (inRange(t.due_date) && t.scheduled_date !== t.due_date) {
      out.push({
        ...base,
        key: `d:${t.id}`,
        date: t.due_date,
        kind: "deadline",
        time: t.due_time ? t.due_time.slice(0, 5) : null,
        start: null,
        minutes,
      });
    }

    if (t.recurrence && t.due_date && isOpen(t)) {
      const anchor = Number(t.due_date.slice(8, 10));
      const until = t.recurrence_until && t.recurrence_until < to ? t.recurrence_until : to;
      let next = t.due_date;
      for (let i = 0; i < maxRepeats; i++) {
        next = nextOccurrence(next, t.recurrence as Recurrence, t.recurrence_interval || 1, anchor, workDays);
        if (next > until) break;
        if (next >= from) {
          out.push({
            ...base,
            done: false,
            key: `r:${t.id}:${next}`,
            date: next,
            kind: "repeat",
            time: t.due_time ? t.due_time.slice(0, 5) : null,
            start: null,
            minutes,
          });
        }
      }
    }
  }

  return out.sort(
    (a, b) =>
      a.date.localeCompare(b.date) ||
      Number(a.done) - Number(b.done) ||
      (a.time ?? "99:99").localeCompare(b.time ?? "99:99") ||
      a.title.localeCompare(b.title),
  );
}

/** Side-by-side columns for overlapping blocks within one day. */
export function layoutBlocks<T extends { start: number | null; minutes: number }>(blocks: T[]): (T & { col: number; cols: number })[] {
  const sorted = [...blocks].sort((a, b) => (a.start ?? 0) - (b.start ?? 0) || b.minutes - a.minutes);
  const result: (T & { col: number; cols: number })[] = [];
  let cluster: (T & { col: number; cols: number })[] = [];
  let clusterEnd = -1;
  const colEnds: number[] = [];

  const flush = () => {
    const cols = Math.max(1, ...cluster.map((b) => b.col + 1));
    cluster.forEach((b) => (b.cols = cols));
    result.push(...cluster);
    cluster = [];
    colEnds.length = 0;
  };

  for (const b of sorted) {
    const start = b.start ?? 0;
    const end = start + Math.max(15, b.minutes);
    if (cluster.length && start >= clusterEnd) flush();
    let col = colEnds.findIndex((e) => e <= start);
    if (col === -1) {
      col = colEnds.length;
      colEnds.push(end);
    } else colEnds[col] = end;
    cluster.push({ ...b, col, cols: 1 });
    clusterEnd = Math.max(clusterEnd, end);
  }
  if (cluster.length) flush();
  return result;
}
