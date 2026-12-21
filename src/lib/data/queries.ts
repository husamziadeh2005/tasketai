import "server-only";
import { cache } from "react";
import { addDays, dateOfInstant, timeOfInstant, type ISODate } from "@/lib/domain/dates";
import type {
  CategoryRow,
  FocusSessionRow,
  GoalRow,
  HabitCompletionRow,
  HabitRow,
  NoteRow,
  NotificationRow,
  ProjectRow,
  ReminderRow,
  SubtaskRow,
  TagRow,
  TaskRow,
} from "@/types/database";
import { getUserContext } from "./session";

/**
 * Read-only queries. Every query runs with the user's JWT, so RLS limits the
 * results to their own rows; the explicit user_id filters below are there for
 * index use and as defence in depth.
 */

export interface TaskItem extends TaskRow {
  tag_ids: string[];
  goal_ids: string[];
  subtask_total: number;
  subtask_done: number;
  /** Local date/time of scheduled_at in the user's zone. */
  scheduled_date: ISODate | null;
  scheduled_time: string | null;
}

const TASK_SELECT = "*, tk_task_tags(tag_id), tk_goal_tasks(goal_id), tk_subtasks(done)";

type TaskQueryRow = TaskRow & {
  tk_task_tags: { tag_id: string }[] | null;
  tk_goal_tasks: { goal_id: string }[] | null;
  tk_subtasks: { done: boolean }[] | null;
};

function toTaskItem(row: TaskQueryRow, timezone: string): TaskItem {
  const { tk_task_tags, tk_goal_tasks, tk_subtasks, ...task } = row;
  return {
    ...task,
    tag_ids: (tk_task_tags ?? []).map((t) => t.tag_id),
    goal_ids: (tk_goal_tasks ?? []).map((g) => g.goal_id),
    subtask_total: tk_subtasks?.length ?? 0,
    subtask_done: tk_subtasks?.filter((s) => s.done).length ?? 0,
    scheduled_date: task.scheduled_at ? dateOfInstant(task.scheduled_at, timezone) : null,
    scheduled_time: task.scheduled_at ? timeOfInstant(task.scheduled_at, timezone) : null,
  };
}

function check<T>(label: string, result: { data: T | null; error: { code?: string; message: string } | null }): T {
  if (result.error) {
    console.error(`[query] ${label}`, result.error.code, result.error.message);
    throw new Error(`Could not load ${label}.`);
  }
  return result.data as T;
}

// ---------------------------------------------------------------------------
// Lookups used by pickers across the app
// ---------------------------------------------------------------------------

export interface Lookups {
  projects: ProjectRow[];
  categories: CategoryRow[];
  tags: TagRow[];
  goals: GoalRow[];
}

export const getLookups = cache(async (): Promise<Lookups> => {
  const { supabase, userId } = await getUserContext();
  const [projects, categories, tags, goals] = await Promise.all([
    supabase.from("tk_projects").select("*").eq("user_id", userId).order("position").order("name"),
    supabase.from("tk_categories").select("*").eq("user_id", userId).order("position").order("name"),
    supabase.from("tk_tags").select("*").eq("user_id", userId).order("name"),
    supabase.from("tk_goals").select("*").eq("user_id", userId).order("created_at", { ascending: false }),
  ]);
  return {
    projects: check("projects", projects) ?? [],
    categories: check("categories", categories) ?? [],
    tags: check("tags", tags) ?? [],
    goals: check("goals", goals) ?? [],
  };
});

// ---------------------------------------------------------------------------
// Tasks
// ---------------------------------------------------------------------------

/** All open (not done/cancelled) tasks. A personal backlog fits in one query. */
export const getOpenTasks = cache(async (): Promise<TaskItem[]> => {
  const { supabase, userId, timezone } = await getUserContext();
  const result = await supabase
    .from("tk_tasks")
    .select(TASK_SELECT)
    .eq("user_id", userId)
    .not("status", "in", "(done,cancelled)")
    .order("position")
    .order("created_at")
    .limit(3000);
  return (check("tasks", result) as unknown as TaskQueryRow[]).map((r) => toTaskItem(r, timezone));
});

/** Escapes a search term for a PostgREST ilike filter inside or(). */
function ilikeValue(q: string) {
  const escaped = q.replace(/[\\%_]/g, (c) => `\\${c}`).replace(/["]/g, '\\"');
  return `"%${escaped}%"`;
}

export async function getCompletedTasks(q?: string, limit = 200): Promise<TaskItem[]> {
  const { supabase, userId, timezone } = await getUserContext();
  let query = supabase.from("tk_tasks").select(TASK_SELECT).eq("user_id", userId).eq("status", "done");
  if (q) query = query.or(`title.ilike.${ilikeValue(q)},description.ilike.${ilikeValue(q)}`);
  const result = await query.order("completed_at", { ascending: false }).limit(limit);
  return (check("completed tasks", result) as unknown as TaskQueryRow[]).map((r) => toTaskItem(r, timezone));
}

/** Tasks completed on or after `since` (local date). */
export const getCompletedSince = cache(async (since: ISODate): Promise<TaskItem[]> => {
  const { supabase, userId, timezone } = await getUserContext();
  const result = await supabase
    .from("tk_tasks")
    .select(TASK_SELECT)
    .eq("user_id", userId)
    .eq("status", "done")
    .gte("completed_at", new Date(new Date(`${since}T00:00:00Z`).getTime() - 14 * 3600_000).toISOString())
    .order("completed_at", { ascending: false })
    .limit(2000);
  return (check("completed tasks", result) as unknown as TaskQueryRow[])
    .map((r) => toTaskItem(r, timezone))
    .filter((t) => t.completed_at && dateOfInstant(t.completed_at, timezone) >= since);
});

/** Open tasks plus tasks completed in [from, to], for calendars. */
export async function getCalendarTasks(from: ISODate, to: ISODate): Promise<TaskItem[]> {
  const [open, done] = await Promise.all([getOpenTasks(), getCompletedSince(from)]);
  const inRange = (d: ISODate | null) => d !== null && d >= from && d <= to;
  return [...open, ...done.filter((t) => inRange(t.due_date) || inRange(t.scheduled_date))];
}

export interface TaskDetail {
  task: TaskItem;
  subtasks: SubtaskRow[];
  reminders: ReminderRow[];
  notes: Pick<NoteRow, "id" | "title" | "content" | "updated_at">[];
  focusSeconds: number;
}

export async function getTaskDetail(id: string): Promise<TaskDetail | null> {
  const { supabase, userId, timezone } = await getUserContext();
  const [task, subtasks, reminders, notes, focus] = await Promise.all([
    supabase.from("tk_tasks").select(TASK_SELECT).eq("user_id", userId).eq("id", id).maybeSingle(),
    supabase.from("tk_subtasks").select("*").eq("user_id", userId).eq("task_id", id).order("position").order("created_at"),
    supabase.from("tk_reminders").select("*").eq("user_id", userId).eq("task_id", id).order("remind_at"),
    supabase
      .from("tk_notes")
      .select("id, title, content, updated_at")
      .eq("user_id", userId)
      .eq("task_id", id)
      .order("updated_at", { ascending: false }),
    supabase.from("tk_focus_sessions").select("duration_seconds").eq("user_id", userId).eq("task_id", id).eq("kind", "focus"),
  ]);
  const row = check("task", task) as unknown as TaskQueryRow | null;
  if (!row) return null;
  return {
    task: toTaskItem(row, timezone),
    subtasks: check("subtasks", subtasks) ?? [],
    reminders: check("reminders", reminders) ?? [],
    notes: check("notes", notes) ?? [],
    focusSeconds: (check("focus", focus) ?? []).reduce((s, f) => s + f.duration_seconds, 0),
  };
}

/** Unsent reminders due within the next `hours`. */
export async function getUpcomingReminders(hours = 36): Promise<ReminderRow[]> {
  const { supabase, userId } = await getUserContext();
  const now = Date.now();
  const result = await supabase
    .from("tk_reminders")
    .select("*")
    .eq("user_id", userId)
    .is("sent_at", null)
    .gte("remind_at", new Date(now - 5 * 60_000).toISOString())
    .lte("remind_at", new Date(now + hours * 3600_000).toISOString())
    .order("remind_at")
    .limit(20);
  return check("reminders", result) ?? [];
}

// ---------------------------------------------------------------------------
// Projects
// ---------------------------------------------------------------------------

export interface ProjectStats {
  total: number;
  done: number;
  open: number;
  overdue: number;
  percent: number;
  nextDue: ISODate | null;
}

/** Task counts per project (all time, cancelled excluded). */
export const getProjectStats = cache(async (): Promise<Map<string, ProjectStats>> => {
  const { supabase, userId, today } = await getUserContext();
  const result = await supabase
    .from("tk_tasks")
    .select("project_id, status, due_date")
    .eq("user_id", userId)
    .not("project_id", "is", null)
    .neq("status", "cancelled")
    .limit(10000);
  const stats = new Map<string, ProjectStats>();
  for (const t of check("project stats", result) ?? []) {
    if (!t.project_id) continue;
    const s = stats.get(t.project_id) ?? { total: 0, done: 0, open: 0, overdue: 0, percent: 0, nextDue: null };
    s.total++;
    if (t.status === "done") s.done++;
    else {
      s.open++;
      if (t.due_date && t.due_date < today) s.overdue++;
      if (t.due_date && t.due_date >= today && (!s.nextDue || t.due_date < s.nextDue)) s.nextDue = t.due_date;
    }
    s.percent = Math.round((s.done / s.total) * 100);
    stats.set(t.project_id, s);
  }
  return stats;
});

export async function getProjectTasks(projectId: string): Promise<TaskItem[]> {
  const { supabase, userId, timezone } = await getUserContext();
  const result = await supabase
    .from("tk_tasks")
    .select(TASK_SELECT)
    .eq("user_id", userId)
    .eq("project_id", projectId)
    .neq("status", "cancelled")
    .order("position")
    .order("created_at")
    .limit(2000);
  return (check("project tasks", result) as unknown as TaskQueryRow[]).map((r) => toTaskItem(r, timezone));
}

export async function getProjectNotes(projectId: string) {
  const { supabase, userId } = await getUserContext();
  const result = await supabase
    .from("tk_notes")
    .select("id, title, content, pinned, updated_at")
    .eq("user_id", userId)
    .eq("project_id", projectId)
    .order("pinned", { ascending: false })
    .order("updated_at", { ascending: false })
    .limit(50);
  return check("project notes", result) ?? [];
}

// ---------------------------------------------------------------------------
// Goals
// ---------------------------------------------------------------------------

export interface GoalLinkedTask {
  goal_id: string;
  task: Pick<TaskRow, "id" | "title" | "status" | "due_date" | "priority">;
}

export async function getGoalLinks(): Promise<GoalLinkedTask[]> {
  const { supabase, userId } = await getUserContext();
  const result = await supabase
    .from("tk_goal_tasks")
    .select("goal_id, tk_tasks(id, title, status, due_date, priority)")
    .eq("user_id", userId)
    .limit(5000);
  const rows = (check("goal links", result) ?? []) as unknown as { goal_id: string; tk_tasks: GoalLinkedTask["task"] | null }[];
  return rows.filter((r) => r.tk_tasks).map((r) => ({ goal_id: r.goal_id, task: r.tk_tasks! }));
}

// ---------------------------------------------------------------------------
// Habits
// ---------------------------------------------------------------------------

export async function getHabits(historyDays = 120): Promise<{ habits: HabitRow[]; completions: HabitCompletionRow[] }> {
  const { supabase, userId, today } = await getUserContext();
  const [habits, completions] = await Promise.all([
    supabase.from("tk_habits").select("*").eq("user_id", userId).order("archived").order("position").order("created_at"),
    supabase
      .from("tk_habit_completions")
      .select("*")
      .eq("user_id", userId)
      .gte("completed_on", addDays(today, -historyDays))
      .order("completed_on")
      .limit(20000),
  ]);
  return { habits: check("habits", habits) ?? [], completions: check("habit history", completions) ?? [] };
}

// ---------------------------------------------------------------------------
// Focus
// ---------------------------------------------------------------------------

export async function getFocusSessions(sinceDate: ISODate): Promise<FocusSessionRow[]> {
  const { supabase, userId } = await getUserContext();
  const since = new Date(new Date(`${sinceDate}T00:00:00Z`).getTime() - 14 * 3600_000).toISOString();
  const result = await supabase
    .from("tk_focus_sessions")
    .select("*")
    .eq("user_id", userId)
    .gte("started_at", since)
    .order("started_at", { ascending: false })
    .limit(5000);
  return check("focus sessions", result) ?? [];
}

// ---------------------------------------------------------------------------
// Notes
// ---------------------------------------------------------------------------

export interface NoteItem extends NoteRow {
  tag_ids: string[];
}

export async function getNotes(filter: {
  q?: string;
  categoryId?: string;
  projectId?: string;
  tagId?: string;
  pinned?: boolean;
}): Promise<NoteItem[]> {
  const { supabase, userId } = await getUserContext();
  let query = supabase.from("tk_notes").select("*, tk_note_tags(tag_id)").eq("user_id", userId);
  if (filter.q) query = query.or(`title.ilike.${ilikeValue(filter.q)},content.ilike.${ilikeValue(filter.q)}`);
  if (filter.categoryId) query = query.eq("category_id", filter.categoryId);
  if (filter.projectId) query = query.eq("project_id", filter.projectId);
  if (filter.pinned) query = query.eq("pinned", true);
  const result = await query.order("pinned", { ascending: false }).order("updated_at", { ascending: false }).limit(500);
  const rows = (check("notes", result) ?? []) as unknown as (NoteRow & { tk_note_tags: { tag_id: string }[] | null })[];
  const notes = rows.map(({ tk_note_tags, ...n }) => ({ ...n, tag_ids: (tk_note_tags ?? []).map((t) => t.tag_id) }));
  return filter.tagId ? notes.filter((n) => n.tag_ids.includes(filter.tagId!)) : notes;
}

// ---------------------------------------------------------------------------
// Notifications
// ---------------------------------------------------------------------------

export const getNotifications = cache(async (limit = 30): Promise<{ items: NotificationRow[]; unread: number }> => {
  const { supabase, userId } = await getUserContext();
  const [items, unread] = await Promise.all([
    supabase.from("tk_notifications").select("*").eq("user_id", userId).order("created_at", { ascending: false }).limit(limit),
    supabase.from("tk_notifications").select("id", { count: "exact", head: true }).eq("user_id", userId).is("read_at", null),
  ]);
  if (unread.error) console.error("[query] unread", unread.error.message);
  return { items: check("notifications", items) ?? [], unread: unread.count ?? 0 };
});

// ---------------------------------------------------------------------------
// Analytics
// ---------------------------------------------------------------------------

/** Tasks relevant to the last `days` days: created, due or completed in range, or still open. */
export async function getAnalyticsTasks(days: number): Promise<TaskRow[]> {
  const { supabase, userId, today } = await getUserContext();
  const from = addDays(today, -days);
  const fromInstant = new Date(new Date(`${from}T00:00:00Z`).getTime() - 14 * 3600_000).toISOString();
  const result = await supabase
    .from("tk_tasks")
    .select("*")
    .eq("user_id", userId)
    .or(`created_at.gte.${fromInstant},completed_at.gte.${fromInstant},due_date.gte.${from},status.in.(todo,in_progress,blocked)`)
    .limit(10000);
  return check("analytics", result) ?? [];
}
