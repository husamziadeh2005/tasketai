"use server";

import { revalidatePath } from "next/cache";
import { getUserContext } from "@/lib/data/session";
import { dbError, invalid, type ActionResult } from "@/lib/validation/action-result";
import { changePasswordSchema, idSchema, preferencesSchema, profileSchema } from "@/lib/validation/schemas";

const refresh = () => revalidatePath("/", "layout");

// ---------------------------------------------------------------------------
// Notifications
// ---------------------------------------------------------------------------

export async function markNotificationRead(id: string): Promise<ActionResult> {
  if (!idSchema.safeParse(id).success) return { ok: false, error: "Notification not found." };
  const { supabase, userId } = await getUserContext();
  const { error } = await supabase
    .from("tk_notifications")
    .update({ read_at: new Date().toISOString() })
    .eq("user_id", userId)
    .eq("id", id)
    .is("read_at", null);
  if (error) return dbError(error, "Could not update the notification.");
  refresh();
  return { ok: true };
}

export async function markAllNotificationsRead(): Promise<ActionResult> {
  const { supabase, userId } = await getUserContext();
  const { error } = await supabase.from("tk_notifications").update({ read_at: new Date().toISOString() }).eq("user_id", userId).is("read_at", null);
  if (error) return dbError(error, "Could not update notifications.");
  refresh();
  return { ok: true, message: "All caught up" };
}

export async function deleteNotification(id: string): Promise<ActionResult> {
  if (!idSchema.safeParse(id).success) return { ok: false, error: "Notification not found." };
  const { supabase, userId } = await getUserContext();
  const { error } = await supabase.from("tk_notifications").delete().eq("user_id", userId).eq("id", id);
  if (error) return dbError(error, "Could not delete the notification.");
  refresh();
  return { ok: true };
}

// ---------------------------------------------------------------------------
// Settings
// ---------------------------------------------------------------------------

export async function updateProfile(raw: unknown): Promise<ActionResult> {
  const parsed = profileSchema.safeParse(raw);
  if (!parsed.success) return invalid(parsed.error);
  if (!Intl.supportedValuesOf("timeZone").includes(parsed.data.timezone) && parsed.data.timezone !== "UTC") {
    return { ok: false, error: "Choose a time zone from the list.", fieldErrors: { timezone: "Unknown time zone" } };
  }
  const { supabase, userId } = await getUserContext();
  const { error } = await supabase
    .from("tk_profiles")
    .update({ full_name: parsed.data.fullName || null, timezone: parsed.data.timezone })
    .eq("id", userId);
  if (error) return dbError(error, "Could not save your profile.");
  refresh();
  return { ok: true, message: "Profile saved" };
}

export async function updatePreferences(raw: unknown): Promise<ActionResult> {
  const parsed = preferencesSchema.safeParse(raw);
  if (!parsed.success) return invalid(parsed.error);
  const v = parsed.data;
  const { supabase, userId } = await getUserContext();
  const { error } = await supabase
    .from("tk_preferences")
    .update({
      work_start: v.workStart,
      work_end: v.workEnd,
      work_days: [...new Set(v.workDays)].sort(),
      daily_capacity_minutes: v.dailyCapacityMinutes,
      week_starts_on: v.weekStartsOn,
      focus_minutes: v.focusMinutes,
      short_break_minutes: v.shortBreakMinutes,
      long_break_minutes: v.longBreakMinutes,
      long_break_every: v.longBreakEvery,
      notify_deadlines: v.notifyDeadlines,
      deadline_lead_hours: v.deadlineLeadHours,
      notify_overdue: v.notifyOverdue,
      notify_daily_planning: v.notifyDailyPlanning,
      daily_planning_time: v.dailyPlanningTime,
      notify_daily_review: v.notifyDailyReview,
      daily_review_time: v.dailyReviewTime,
      notify_habits: v.notifyHabits,
    })
    .eq("user_id", userId);
  if (error) return dbError(error, "Could not save your preferences.");
  refresh();
  return { ok: true, message: "Preferences saved" };
}

export async function changePassword(raw: unknown): Promise<ActionResult> {
  const parsed = changePasswordSchema.safeParse(raw);
  if (!parsed.success) return invalid(parsed.error);
  const { supabase } = await getUserContext();
  const { error } = await supabase.auth.updateUser({ password: parsed.data.password });
  if (error) {
    if (error.code === "same_password") return { ok: false, error: "Choose a password different from your current one." };
    if (error.code === "weak_password") return { ok: false, error: "Choose a stronger password." };
    if (error.code === "reauthentication_needed") return { ok: false, error: "Sign out and back in, then try again." };
    return { ok: false, error: "Could not change your password." };
  }
  return { ok: true, message: "Password changed" };
}
