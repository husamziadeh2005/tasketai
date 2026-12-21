import type { PreferencesRow } from "@/types/database";

/** Preferences row → the shape preferencesSchema / updatePreferences expect. */
export function prefsToForm(p: PreferencesRow) {
  return {
    workStart: p.work_start.slice(0, 5),
    workEnd: p.work_end.slice(0, 5),
    workDays: [...p.work_days],
    dailyCapacityMinutes: p.daily_capacity_minutes,
    weekStartsOn: p.week_starts_on,
    focusMinutes: p.focus_minutes,
    shortBreakMinutes: p.short_break_minutes,
    longBreakMinutes: p.long_break_minutes,
    longBreakEvery: p.long_break_every,
    notifyDeadlines: p.notify_deadlines,
    deadlineLeadHours: p.deadline_lead_hours,
    notifyOverdue: p.notify_overdue,
    notifyDailyPlanning: p.notify_daily_planning,
    dailyPlanningTime: p.daily_planning_time.slice(0, 5),
    notifyDailyReview: p.notify_daily_review,
    dailyReviewTime: p.daily_review_time.slice(0, 5),
    notifyHabits: p.notify_habits,
  };
}
export type PreferencesForm = ReturnType<typeof prefsToForm>;
