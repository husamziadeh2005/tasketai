"use server";

import { revalidatePath } from "next/cache";
import { getUserContext } from "@/lib/data/session";
import { addDays, dateOfInstant } from "@/lib/domain/dates";
import { dbError, invalid, type ActionResult } from "@/lib/validation/action-result";
import { dateSchema, focusSessionSchema, goalSchema, habitSchema, idSchema } from "@/lib/validation/schemas";

const refresh = () => revalidatePath("/", "layout");

// ---------------------------------------------------------------------------
// Goals
// ---------------------------------------------------------------------------

export async function saveGoal(id: string | null, raw: unknown): Promise<ActionResult<{ id: string }>> {
  if (id !== null && !idSchema.safeParse(id).success) return { ok: false, error: "That goal no longer exists." };
  const parsed = goalSchema.safeParse(raw);
  if (!parsed.success) return invalid(parsed.error);
  const { supabase, userId } = await getUserContext();
  const v = parsed.data;
  const row = {
    title: v.title,
    description: v.description,
    horizon: v.horizon,
    target_date: v.targetDate,
    status: v.status,
    progress_mode: v.progressMode,
    manual_progress: v.manualProgress,
  };
  const { data, error } = id
    ? await supabase.from("tk_goals").update(row).eq("user_id", userId).eq("id", id).select("id").maybeSingle()
    : await supabase
        .from("tk_goals")
        .insert({ ...row, user_id: userId })
        .select("id")
        .single();
  if (error) return dbError(error, "Could not save the goal.");
  if (!data) return { ok: false, error: "That goal no longer exists." };

  // Replace linked tasks.
  let del = supabase.from("tk_goal_tasks").delete().eq("user_id", userId).eq("goal_id", data.id);
  if (v.taskIds.length) del = del.not("task_id", "in", `(${v.taskIds.join(",")})`);
  const { error: delError } = await del;
  if (delError) return dbError(delError, "Saved the goal, but its tasks could not be updated.");
  if (v.taskIds.length) {
    const { error: linkError } = await supabase.from("tk_goal_tasks").upsert(
      v.taskIds.map((task_id) => ({ goal_id: data.id, task_id, user_id: userId })),
      { onConflict: "goal_id,task_id", ignoreDuplicates: true },
    );
    if (linkError) return dbError(linkError, "Saved the goal, but its tasks could not be linked.");
  }
  refresh();
  return { ok: true, message: id ? "Goal saved" : "Goal created", data: { id: data.id } };
}

export async function setGoalStatus(id: string, status: "active" | "completed" | "abandoned"): Promise<ActionResult> {
  if (!idSchema.safeParse(id).success || !["active", "completed", "abandoned"].includes(status))
    return { ok: false, error: "That goal no longer exists." };
  const { supabase, userId } = await getUserContext();
  const { error } = await supabase.from("tk_goals").update({ status }).eq("user_id", userId).eq("id", id);
  if (error) return dbError(error, "Could not update the goal.");
  refresh();
  return { ok: true, message: status === "completed" ? "Goal achieved" : "Goal updated" };
}

export async function deleteGoal(id: string): Promise<ActionResult> {
  if (!idSchema.safeParse(id).success) return { ok: false, error: "That goal no longer exists." };
  const { supabase, userId } = await getUserContext();
  const { error } = await supabase.from("tk_goals").delete().eq("user_id", userId).eq("id", id);
  if (error) return dbError(error, "Could not delete the goal.");
  refresh();
  return { ok: true, message: "Goal deleted. Its tasks were kept." };
}

// ---------------------------------------------------------------------------
// Habits
// ---------------------------------------------------------------------------

export async function saveHabit(id: string | null, raw: unknown): Promise<ActionResult> {
  if (id !== null && !idSchema.safeParse(id).success) return { ok: false, error: "That habit no longer exists." };
  const parsed = habitSchema.safeParse(raw);
  if (!parsed.success) return invalid(parsed.error);
  const { supabase, userId } = await getUserContext();
  const v = parsed.data;
  const row = {
    name: v.name,
    description: v.description,
    color: v.color,
    icon: v.icon,
    days_of_week: [...new Set(v.daysOfWeek)].sort(),
    reminder_time: v.reminderTime,
  };
  const { error } = id
    ? await supabase.from("tk_habits").update(row).eq("user_id", userId).eq("id", id)
    : await supabase.from("tk_habits").insert({ ...row, user_id: userId, position: Math.floor(Date.now() / 1000) });
  if (error) return dbError(error, "Could not save the habit.");
  refresh();
  return { ok: true, message: id ? "Habit saved" : "Habit created" };
}

export async function setHabitArchived(id: string, archived: boolean): Promise<ActionResult> {
  if (!idSchema.safeParse(id).success) return { ok: false, error: "That habit no longer exists." };
  const { supabase, userId } = await getUserContext();
  const { error } = await supabase
    .from("tk_habits")
    .update({ archived: Boolean(archived) })
    .eq("user_id", userId)
    .eq("id", id);
  if (error) return dbError(error, "Could not update the habit.");
  refresh();
  return { ok: true, message: archived ? "Habit archived" : "Habit restored" };
}

export async function deleteHabit(id: string): Promise<ActionResult> {
  if (!idSchema.safeParse(id).success) return { ok: false, error: "That habit no longer exists." };
  const { supabase, userId } = await getUserContext();
  const { error } = await supabase.from("tk_habits").delete().eq("user_id", userId).eq("id", id);
  if (error) return dbError(error, "Could not delete the habit.");
  refresh();
  return { ok: true, message: "Habit deleted" };
}

/** Marks a habit done or not done on a day (today or up to 60 days back). */
export async function setHabitDone(habitId: string, date: string, done: boolean): Promise<ActionResult> {
  if (!idSchema.safeParse(habitId).success || !dateSchema.safeParse(date).success) return { ok: false, error: "Invalid habit or day." };
  const { supabase, userId, today } = await getUserContext();
  if (date > today) return { ok: false, error: "You can't complete a habit in the future." };
  if (date < addDays(today, -60)) return { ok: false, error: "That day is too far back to change." };
  const { error } = done
    ? await supabase
        .from("tk_habit_completions")
        .upsert({ habit_id: habitId, completed_on: date, user_id: userId }, { onConflict: "habit_id,completed_on", ignoreDuplicates: true })
    : await supabase.from("tk_habit_completions").delete().eq("user_id", userId).eq("habit_id", habitId).eq("completed_on", date);
  if (error) return dbError(error, "Could not update the habit.");
  refresh();
  return { ok: true };
}

// ---------------------------------------------------------------------------
// Focus sessions
// ---------------------------------------------------------------------------

/**
 * Records a finished (or stopped) session. Focus time on a task is also added
 * to the task's actual duration so estimates can be compared with reality.
 */
export async function saveFocusSession(raw: unknown): Promise<ActionResult> {
  const parsed = focusSessionSchema.safeParse(raw);
  if (!parsed.success) return invalid(parsed.error);
  const { supabase, userId, timezone, today } = await getUserContext();
  const v = parsed.data;
  if (dateOfInstant(v.startedAt, timezone) < addDays(today, -2)) return { ok: false, error: "That session is too old to record." };

  const { error } = await supabase.from("tk_focus_sessions").insert({
    user_id: userId,
    task_id: v.taskId,
    kind: v.kind,
    planned_minutes: v.plannedMinutes,
    duration_seconds: v.durationSeconds,
    started_at: v.startedAt,
    ended_at: v.endedAt,
    completed: v.completed,
  });
  if (error) return dbError(error, "Could not save the session.");

  if (v.taskId && v.kind === "focus" && v.durationSeconds >= 60) {
    const { data: task } = await supabase.from("tk_tasks").select("actual_minutes").eq("user_id", userId).eq("id", v.taskId).maybeSingle();
    if (task) {
      await supabase
        .from("tk_tasks")
        .update({ actual_minutes: Math.min(100000, (task.actual_minutes ?? 0) + Math.round(v.durationSeconds / 60)) })
        .eq("user_id", userId)
        .eq("id", v.taskId);
    }
  }
  refresh();
  return { ok: true, message: v.kind === "focus" ? (v.completed ? "Focus session saved" : "Partial session saved") : undefined };
}

export async function deleteFocusSession(id: string): Promise<ActionResult> {
  if (!idSchema.safeParse(id).success) return { ok: false, error: "Session not found." };
  const { supabase, userId } = await getUserContext();
  const { error } = await supabase.from("tk_focus_sessions").delete().eq("user_id", userId).eq("id", id);
  if (error) return dbError(error, "Could not delete the session.");
  refresh();
  return { ok: true, message: "Session deleted" };
}
