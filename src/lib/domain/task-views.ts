import type { Priority, TaskRow, TaskStatus } from "@/types/database";
import type { ISODate } from "./dates";
import { isOpen, isOverdue, priorityWeight, scoreTask, type ScoreContext } from "./tasks";

export const TASK_VIEWS = [
  { value: "today", label: "Today" },
  { value: "upcoming", label: "Upcoming" },
  { value: "overdue", label: "Overdue" },
  { value: "priorities", label: "My priorities" },
  { value: "all", label: "All tasks" },
  { value: "completed", label: "Completed" },
] as const;
export type TaskView = (typeof TASK_VIEWS)[number]["value"];

export const TASK_SORTS = [
  { value: "smart", label: "Smart (importance)" },
  { value: "due", label: "Due date" },
  { value: "priority", label: "Priority" },
  { value: "created", label: "Newest first" },
  { value: "title", label: "Title" },
  { value: "manual", label: "Manual order" },
] as const;
export type TaskSort = (typeof TASK_SORTS)[number]["value"];

export interface TaskFilter {
  view: TaskView;
  q?: string;
  priority?: Priority;
  status?: TaskStatus;
  projectId?: string;
  categoryId?: string;
  tagId?: string;
  sort?: TaskSort;
}

type ViewTask = TaskRow & { tag_ids: string[]; scheduled_date: ISODate | null };

export function inView<T extends ViewTask>(t: T, view: TaskView, ctx: ScoreContext): boolean {
  switch (view) {
    case "today":
      return isOpen(t) && ((t.due_date !== null && t.due_date <= ctx.today) || t.scheduled_date === ctx.today);
    case "upcoming":
      return isOpen(t) && ((t.due_date !== null && t.due_date > ctx.today) || (t.scheduled_date !== null && t.scheduled_date > ctx.today));
    case "overdue":
      return isOverdue(t, ctx.today, ctx.nowMinutes);
    case "priorities":
      return isOpen(t) && (t.priority === "urgent" || t.priority === "high");
    case "completed":
      return t.status === "done";
    case "all":
      return t.status !== "cancelled";
  }
}

export function matchesFilter<T extends ViewTask>(t: T, f: TaskFilter): boolean {
  if (f.priority && t.priority !== f.priority) return false;
  if (f.status && t.status !== f.status) return false;
  if (f.projectId && (f.projectId === "none" ? t.project_id !== null : t.project_id !== f.projectId)) return false;
  if (f.categoryId && t.category_id !== f.categoryId) return false;
  if (f.tagId && !t.tag_ids.includes(f.tagId)) return false;
  if (f.q) {
    const q = f.q.toLowerCase();
    const hay = `${t.title} ${t.description ?? ""} ${t.notes ?? ""}`.toLowerCase();
    if (!hay.includes(q)) return false;
  }
  return true;
}

export function sortTasks<T extends ViewTask>(tasks: T[], sort: TaskSort, ctx: ScoreContext): T[] {
  const byDue = (a: T, b: T) =>
    (a.due_date ?? "9999-12-31").localeCompare(b.due_date ?? "9999-12-31") || (a.due_time ?? "99").localeCompare(b.due_time ?? "99");
  const copy = [...tasks];
  switch (sort) {
    case "smart": {
      const scores = new Map(copy.map((t) => [t.id, scoreTask(t, ctx).score]));
      return copy.sort((a, b) => (scores.get(b.id) ?? 0) - (scores.get(a.id) ?? 0) || byDue(a, b));
    }
    case "due":
      return copy.sort((a, b) => byDue(a, b) || priorityWeight(b.priority) - priorityWeight(a.priority));
    case "priority":
      return copy.sort((a, b) => priorityWeight(b.priority) - priorityWeight(a.priority) || byDue(a, b));
    case "created":
      return copy.sort((a, b) => b.created_at.localeCompare(a.created_at));
    case "title":
      return copy.sort((a, b) => a.title.localeCompare(b.title));
    case "manual":
      return copy.sort((a, b) => a.position - b.position || a.created_at.localeCompare(b.created_at));
  }
}

/** Default sort for each view. */
export function defaultSort(view: TaskView): TaskSort {
  if (view === "upcoming") return "due";
  if (view === "completed") return "created";
  if (view === "all") return "manual";
  return "smart";
}

export function applyTaskFilter<T extends ViewTask>(tasks: T[], f: TaskFilter, ctx: ScoreContext): T[] {
  const visible = tasks.filter((t) => inView(t, f.view, ctx) && matchesFilter(t, f));
  if (f.view === "completed") {
    return [...visible].sort((a, b) => (b.completed_at ?? "").localeCompare(a.completed_at ?? ""));
  }
  return sortTasks(visible, f.sort ?? defaultSort(f.view), ctx);
}
