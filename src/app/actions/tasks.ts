"use server";

import { revalidatePath } from "next/cache";
import { getUserContext, type UserContext } from "@/lib/data/session";
import { formatDate, zonedToISO } from "@/lib/domain/dates";
import { parseQuickAdd } from "@/lib/domain/quick-add";
import { nextOccurrence } from "@/lib/domain/tasks";
import { clientKey, rateLimit } from "@/lib/rate-limit";
import { dbError, invalid, type ActionResult } from "@/lib/validation/action-result";
import {
  idListSchema,
  idSchema,
  quickAddSchema,
  STATUS_VALUES,
  taskPatchSchema,
  taskSchema,
  type TaskInput,
  type TaskPatch,
} from "@/lib/validation/schemas";
import type { Database, TaskRow, TaskStatus } from "@/types/database";

type TaskUpdate = Database["public"]["Tables"]["tk_tasks"]["Update"];

const refresh = () => revalidatePath("/", "layout");
const badId: ActionResult<never> = { ok: false, error: "That task no longer exists." };

/** New tasks go to the end of manual order. */
const nextPosition = () => Date.now() / 1000;

/** UUIDs only (validated), so safe inside a PostgREST in() list. */
const inList = (ids: string[]) => `(${ids.join(",")})`;

function toRow(v: TaskInput, timezone: string): TaskUpdate {
  return {
    title: v.title,
    description: v.description,
    notes: v.notes,
    priority: v.priority,
    status: v.status,
    due_date: v.dueDate,
    due_time: v.dueTime,
    start_date: v.startDate,
    scheduled_at: v.scheduledDate && v.scheduledTime ? zonedToISO(v.scheduledDate, v.scheduledTime, timezone) : null,
    estimated_minutes: v.estimatedMinutes,
    actual_minutes: v.actualMinutes,
    category_id: v.categoryId,
    project_id: v.projectId,
    recurrence: v.recurrence,
    recurrence_interval: v.recurrence ? v.recurrenceInterval : 1,
    recurrence_until: v.recurrence ? v.recurrenceUntil : null,
  };
}

async function syncRelations(ctx: UserContext, taskId: string, v: TaskInput): Promise<ActionResult | null> {
  const { supabase, userId, timezone } = ctx;

  // Tags
  let del = supabase.from("tk_task_tags").delete().eq("user_id", userId).eq("task_id", taskId);
  if (v.tagIds.length) del = del.not("tag_id", "in", inList(v.tagIds));
  let { error } = await del;
  if (!error && v.tagIds.length) {
    ({ error } = await supabase.from("tk_task_tags").upsert(
      v.tagIds.map((tag_id) => ({ task_id: taskId, tag_id, user_id: userId })),
      { onConflict: "task_id,tag_id", ignoreDuplicates: true },
    ));
  }
  if (error) return dbError(error, "Saved the task, but its tags could not be updated.");

  // Goals
  let delGoals = supabase.from("tk_goal_tasks").delete().eq("user_id", userId).eq("task_id", taskId);
  if (v.goalIds.length) delGoals = delGoals.not("goal_id", "in", inList(v.goalIds));
  ({ error } = await delGoals);
  if (!error && v.goalIds.length) {
    ({ error } = await supabase.from("tk_goal_tasks").upsert(
      v.goalIds.map((goal_id) => ({ goal_id, task_id: taskId, user_id: userId })),
      { onConflict: "goal_id,task_id", ignoreDuplicates: true },
    ));
  }
  if (error) return dbError(error, "Saved the task, but its goals could not be updated.");

  // Subtasks: keep listed ids, delete the rest, upsert in order.
  const keepIds = v.subtasks.flatMap((s) => (s.id ? [s.id] : []));
  let delSubs = supabase.from("tk_subtasks").delete().eq("user_id", userId).eq("task_id", taskId);
  if (keepIds.length) delSubs = delSubs.not("id", "in", inList(keepIds));
  ({ error } = await delSubs);
  if (!error && v.subtasks.length) {
    const rows = v.subtasks.map((s, i) => ({ task_id: taskId, user_id: userId, title: s.title, done: s.done, position: i }));
    const existing = v.subtasks.map((s, i) => ({ ...rows[i], id: s.id })).filter((r) => r.id) as ((typeof rows)[number] & { id: string })[];
    const fresh = rows.filter((_, i) => !v.subtasks[i].id);
    if (existing.length) ({ error } = await supabase.from("tk_subtasks").upsert(existing, { onConflict: "id" }));
    if (!error && fresh.length) ({ error } = await supabase.from("tk_subtasks").insert(fresh));
  }
  if (error) return dbError(error, "Saved the task, but its subtasks could not be updated.");

  // Pending reminders are replaced; reminders already sent stay as history.
  ({ error } = await supabase.from("tk_reminders").delete().eq("user_id", userId).eq("task_id", taskId).is("sent_at", null));
  if (!error && v.reminders.length) {
    ({ error } = await supabase
      .from("tk_reminders")
      .insert(v.reminders.map((r) => ({ user_id: userId, task_id: taskId, title: v.title, remind_at: zonedToISO(r.date, r.time, timezone) }))));
  }
  if (error) return dbError(error, "Saved the task, but its reminders could not be updated.");
  return null;
}

/** Creates (id = null) or updates a task with its tags, goals, subtasks and reminders. */
export async function saveTask(id: string | null, raw: unknown): Promise<ActionResult<{ id: string }>> {
  if (id !== null && !idSchema.safeParse(id).success) return badId;
  const parsed = taskSchema.safeParse(raw);
  if (!parsed.success) return invalid(parsed.error);
  const ctx = await getUserContext();
  const row = toRow(parsed.data, ctx.timezone);

  let taskId = id;
  if (id) {
    const { data, error } = await ctx.supabase.from("tk_tasks").update(row).eq("user_id", ctx.userId).eq("id", id).select("id").maybeSingle();
    if (error) return dbError(error, "Could not save the task.");
    if (!data) return badId;
  } else {
    const { data, error } = await ctx.supabase
      .from("tk_tasks")
      .insert({ ...row, title: parsed.data.title, user_id: ctx.userId, position: nextPosition() })
      .select("id")
      .single();
    if (error) return dbError(error, "Could not create the task.");
    taskId = data.id;
  }

  const relError = await syncRelations(ctx, taskId!, parsed.data);
  refresh();
  if (relError) return relError;
  return { ok: true, message: id ? "Task saved" : "Task created", data: { id: taskId! } };
}

/** Finds or creates tags by name (case-insensitive) and returns their ids. */
async function ensureTags(ctx: UserContext, names: string[]): Promise<string[]> {
  const ids: string[] = [];
  for (const name of names) {
    const clean = name.trim().slice(0, 32);
    if (!clean) continue;
    const { data, error } = await ctx.supabase.from("tk_tags").insert({ name: clean, user_id: ctx.userId }).select("id").single();
    if (data) ids.push(data.id);
    else if (error?.code === "23505") {
      const { data: existing } = await ctx.supabase
        .from("tk_tags")
        .select("id, name")
        .eq("user_id", ctx.userId)
        .ilike("name", clean.replace(/[\\%_]/g, "\\$&"));
      if (existing?.[0]) ids.push(existing[0].id);
    }
  }
  return ids;
}

/** Natural-language quick add (see lib/domain/quick-add.ts). */
export async function quickAddTask(raw: unknown): Promise<ActionResult<{ id: string; title: string }>> {
  const parsed = quickAddSchema.safeParse(raw);
  if (!parsed.success) return invalid(parsed.error);
  if (!rateLimit(await clientKey("quick-add"), 60, 60_000)) return { ok: false, error: "Slow down a little and try again." };
  const ctx = await getUserContext();

  const [projects, categories, tags] = await Promise.all([
    ctx.supabase.from("tk_projects").select("id, name").eq("user_id", ctx.userId).neq("status", "archived"),
    ctx.supabase.from("tk_categories").select("id, name").eq("user_id", ctx.userId),
    ctx.supabase.from("tk_tags").select("id, name").eq("user_id", ctx.userId),
  ]);
  const r = parseQuickAdd(parsed.data.text, {
    today: ctx.today,
    weekStartsOn: ctx.prefs.week_starts_on,
    projects: projects.data ?? [],
    categories: categories.data ?? [],
    tags: tags.data ?? [],
  });
  if (!r.title) return { ok: false, error: "Add a title as well as the details." };
  if (r.title.length > 200) return { ok: false, error: "Keep the title under 200 characters." };

  const d = parsed.data.defaults ?? {};
  const { data, error } = await ctx.supabase
    .from("tk_tasks")
    .insert({
      user_id: ctx.userId,
      title: r.title,
      priority: r.priority ?? "medium",
      due_date: r.dueDate ?? d.dueDate ?? null,
      due_time: r.dueTime ?? null,
      scheduled_at: d.scheduledAt ?? null,
      project_id: r.projectId ?? d.projectId ?? null,
      category_id: r.categoryId ?? null,
      estimated_minutes: r.estimatedMinutes ?? null,
      recurrence: r.recurrence ?? null,
      recurrence_interval: r.recurrenceInterval ?? 1,
      position: nextPosition(),
    })
    .select("id, title")
    .single();
  if (error) return dbError(error, "Could not add the task.");

  const tagIds = [...r.tagIds, ...(await ensureTags(ctx, r.newTags))];
  if (tagIds.length) {
    await ctx.supabase.from("tk_task_tags").insert(tagIds.map((tag_id) => ({ task_id: data.id, tag_id, user_id: ctx.userId })));
  }
  refresh();
  return { ok: true, message: `Added “${data.title}”`, data };
}

function completionMessage(task: Pick<TaskRow, "recurrence" | "recurrence_interval" | "due_date" | "recurrence_until">, ctx: UserContext) {
  if (!task.recurrence || !task.due_date) return "Task completed";
  let next = task.due_date;
  for (let i = 0; i < 1000 && next <= task.due_date; i++)
    next = nextOccurrence(next, task.recurrence, task.recurrence_interval, undefined, ctx.prefs.work_days);
  while (next < ctx.today) next = nextOccurrence(next, task.recurrence, task.recurrence_interval, undefined, ctx.prefs.work_days);
  if (task.recurrence_until && next > task.recurrence_until) return "Task completed. That was the last occurrence.";
  return `Task completed. Next one is due ${formatDate(next, ctx.today)}.`;
}

export async function setTaskStatus(id: string, status: TaskStatus): Promise<ActionResult> {
  if (!idSchema.safeParse(id).success || !STATUS_VALUES.includes(status)) return badId;
  const ctx = await getUserContext();
  const { data, error } = await ctx.supabase
    .from("tk_tasks")
    .update({ status })
    .eq("user_id", ctx.userId)
    .eq("id", id)
    .select("recurrence, recurrence_interval, due_date, recurrence_until")
    .maybeSingle();
  if (error) return dbError(error, "Could not update the task.");
  if (!data) return badId;
  refresh();
  return { ok: true, message: status === "done" ? completionMessage(data, ctx) : status === "todo" ? "Marked as not done" : "Status updated" };
}

export async function updateTask(id: string, raw: unknown): Promise<ActionResult> {
  if (!idSchema.safeParse(id).success) return badId;
  const parsed = taskPatchSchema.safeParse(raw);
  if (!parsed.success) return invalid(parsed.error);
  const ctx = await getUserContext();
  const { data, error } = await ctx.supabase
    .from("tk_tasks")
    .update(patchToRow(parsed.data))
    .eq("user_id", ctx.userId)
    .eq("id", id)
    .select("id")
    .maybeSingle();
  if (error) return dbError(error, "Could not update the task.");
  if (!data) return badId;
  refresh();
  return { ok: true };
}

function patchToRow(p: TaskPatch): TaskUpdate {
  const row: TaskUpdate = {};
  if (p.status !== undefined) row.status = p.status;
  if (p.priority !== undefined) row.priority = p.priority;
  if (p.projectId !== undefined) row.project_id = p.projectId;
  if (p.categoryId !== undefined) row.category_id = p.categoryId;
  if (p.dueDate !== undefined) {
    row.due_date = p.dueDate;
    if (p.dueDate === null) {
      row.due_time = null;
      row.recurrence = null;
    }
  }
  if (p.scheduledAt !== undefined) row.scheduled_at = p.scheduledAt;
  if (p.estimatedMinutes !== undefined) row.estimated_minutes = p.estimatedMinutes;
  if (p.actualMinutes !== undefined) row.actual_minutes = p.actualMinutes;
  return row;
}

export async function bulkUpdateTasks(ids: string[], raw: unknown): Promise<ActionResult> {
  const idList = idListSchema.safeParse(ids);
  const parsed = taskPatchSchema.safeParse(raw);
  if (!idList.success) return invalid(idList.error);
  if (!parsed.success) return invalid(parsed.error);
  const ctx = await getUserContext();
  const { data, error } = await ctx.supabase
    .from("tk_tasks")
    .update(patchToRow(parsed.data))
    .eq("user_id", ctx.userId)
    .in("id", idList.data)
    .select("id");
  if (error) return dbError(error, "Could not update the selected tasks.");
  refresh();
  return { ok: true, message: `Updated ${data.length} task${data.length === 1 ? "" : "s"}` };
}

export async function deleteTasks(ids: string[]): Promise<ActionResult> {
  const idList = idListSchema.safeParse(ids);
  if (!idList.success) return invalid(idList.error);
  const ctx = await getUserContext();
  const { data, error } = await ctx.supabase.from("tk_tasks").delete().eq("user_id", ctx.userId).in("id", idList.data).select("id");
  if (error) return dbError(error, "Could not delete.");
  refresh();
  return { ok: true, message: data.length === 1 ? "Task deleted" : `Deleted ${data.length} tasks` };
}

export async function duplicateTask(id: string): Promise<ActionResult<{ id: string }>> {
  if (!idSchema.safeParse(id).success) return badId;
  const ctx = await getUserContext();
  const { supabase, userId } = ctx;
  const { data: t } = await supabase.from("tk_tasks").select("*").eq("user_id", userId).eq("id", id).maybeSingle();
  if (!t) return badId;
  const { data: copy, error } = await supabase
    .from("tk_tasks")
    .insert({
      user_id: userId,
      title: `${t.title.slice(0, 192)} (copy)`,
      description: t.description,
      notes: t.notes,
      priority: t.priority,
      status: "todo",
      due_date: t.due_date,
      due_time: t.due_time,
      start_date: t.start_date,
      scheduled_at: t.scheduled_at,
      estimated_minutes: t.estimated_minutes,
      category_id: t.category_id,
      project_id: t.project_id,
      recurrence: t.recurrence,
      recurrence_interval: t.recurrence_interval,
      recurrence_until: t.recurrence_until,
      position: t.position + 0.001,
    })
    .select("id")
    .single();
  if (error) return dbError(error, "Could not duplicate the task.");

  const [subs, tags, goals] = await Promise.all([
    supabase.from("tk_subtasks").select("title, position").eq("user_id", userId).eq("task_id", id),
    supabase.from("tk_task_tags").select("tag_id").eq("user_id", userId).eq("task_id", id),
    supabase.from("tk_goal_tasks").select("goal_id").eq("user_id", userId).eq("task_id", id),
  ]);
  await Promise.all([
    subs.data?.length ? supabase.from("tk_subtasks").insert(subs.data.map((s) => ({ ...s, task_id: copy.id, user_id: userId }))) : null,
    tags.data?.length ? supabase.from("tk_task_tags").insert(tags.data.map((x) => ({ tag_id: x.tag_id, task_id: copy.id, user_id: userId }))) : null,
    goals.data?.length
      ? supabase.from("tk_goal_tasks").insert(goals.data.map((g) => ({ goal_id: g.goal_id, task_id: copy.id, user_id: userId })))
      : null,
  ]);
  refresh();
  return { ok: true, message: "Task duplicated", data: { id: copy.id } };
}

/** Persists a manual order: ids in their new order get increasing positions. */
export async function reorderTasks(ids: string[]): Promise<ActionResult> {
  const idList = idListSchema.safeParse(ids);
  if (!idList.success) return invalid(idList.error);
  const ctx = await getUserContext();
  const { data: rows } = await ctx.supabase.from("tk_tasks").select("id, position").eq("user_id", ctx.userId).in("id", idList.data);
  if (!rows || rows.length !== idList.data.length) return { ok: false, error: "Some tasks changed. Reload and try again." };
  // Reuse the existing set of positions so the moved block keeps its place among other tasks.
  const positions = rows.map((r) => r.position).sort((a, b) => a - b);
  const results = await Promise.all(
    idList.data.map((taskId, i) =>
      ctx.supabase
        .from("tk_tasks")
        .update({ position: positions[i] + i * 1e-6 })
        .eq("user_id", ctx.userId)
        .eq("id", taskId),
    ),
  );
  const failed = results.find((r) => r.error);
  if (failed?.error) return dbError(failed.error, "Could not save the new order.");
  refresh();
  return { ok: true };
}

// ---------------------------------------------------------------------------
// Subtasks (inline editing in the task panel)
// ---------------------------------------------------------------------------

export async function addSubtask(taskId: string, title: string): Promise<ActionResult> {
  const clean = title.trim();
  if (!idSchema.safeParse(taskId).success) return badId;
  if (!clean || clean.length > 200) return { ok: false, error: "Subtasks need a title under 200 characters." };
  const ctx = await getUserContext();
  const { count } = await ctx.supabase
    .from("tk_subtasks")
    .select("id", { count: "exact", head: true })
    .eq("user_id", ctx.userId)
    .eq("task_id", taskId);
  if ((count ?? 0) >= 50) return { ok: false, error: "A task can have up to 50 subtasks." };
  const { error } = await ctx.supabase.from("tk_subtasks").insert({ task_id: taskId, user_id: ctx.userId, title: clean, position: count ?? 0 });
  if (error) return dbError(error, "Could not add the subtask.");
  refresh();
  return { ok: true };
}

export async function toggleSubtask(id: string, done: boolean): Promise<ActionResult> {
  if (!idSchema.safeParse(id).success) return { ok: false, error: "Subtask not found." };
  const ctx = await getUserContext();
  const { error } = await ctx.supabase
    .from("tk_subtasks")
    .update({ done: Boolean(done) })
    .eq("user_id", ctx.userId)
    .eq("id", id);
  if (error) return dbError(error, "Could not update the subtask.");
  refresh();
  return { ok: true };
}

export async function deleteSubtask(id: string): Promise<ActionResult> {
  if (!idSchema.safeParse(id).success) return { ok: false, error: "Subtask not found." };
  const ctx = await getUserContext();
  const { error } = await ctx.supabase.from("tk_subtasks").delete().eq("user_id", ctx.userId).eq("id", id);
  if (error) return dbError(error, "Could not delete the subtask.");
  refresh();
  return { ok: true };
}

/** Loads a task with its subtasks, reminders, notes and focus time for the task dialog. */
export async function fetchTaskDetail(id: string) {
  if (!idSchema.safeParse(id).success) return null;
  const { getTaskDetail } = await import("@/lib/data/queries");
  return getTaskDetail(id);
}
