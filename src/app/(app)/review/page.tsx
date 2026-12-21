import type { Metadata } from "next";
import { CheckCircle2, Sparkles, Target } from "lucide-react";
import { PageHeader, Section } from "@/components/shared/page-header";
import { TaskList } from "@/components/tasks/task-list";
import { MoveAllToTomorrow, PlanForTomorrow, Reflection } from "@/components/review/review-actions";
import { getCompletedSince, getFocusSessions, getGoalLinks, getHabits, getLookups, getOpenTasks } from "@/lib/data/queries";
import { getUserContext } from "@/lib/data/session";
import { addDays, dateOfInstant, dayOfWeek, formatLongDate, formatMinutes, hhmmToMinutes, timeOfInstant } from "@/lib/domain/dates";
import { planDay } from "@/lib/domain/tasks";
import { isScheduled } from "@/lib/domain/habits";
import { goalProgress } from "@/lib/domain/progress";
import { inView } from "@/lib/domain/task-views";
import { cn } from "@/lib/utils";

export const metadata: Metadata = { title: "Daily review" };

export default async function ReviewPage() {
  const ctx = await getUserContext();
  const { today, timezone, prefs, nowMinutes } = ctx;
  const tomorrow = addDays(today, 1);
  const [open, done, focus, habitData, links, lookups] = await Promise.all([
    getOpenTasks(),
    getCompletedSince(today),
    getFocusSessions(today),
    getHabits(2),
    getGoalLinks(),
    getLookups(),
  ]);

  const scoreCtx = { today, nowMinutes };
  const doneToday = done.filter((t) => t.completed_at && dateOfInstant(t.completed_at, timezone) === today);
  const leftover = open.filter((t) => inView(t, "today", scoreCtx));
  const overdue = leftover.filter((t) => t.due_date !== null && t.due_date < today);
  const focusMin = Math.round(
    focus.filter((f) => f.kind === "focus" && dateOfInstant(f.started_at, timezone) === today).reduce((s, f) => s + f.duration_seconds, 0) / 60,
  );
  const doneSet = new Set(habitData.completions.filter((c) => c.completed_on === today).map((c) => c.habit_id));
  const habitsToday = habitData.habits.filter((h) => !h.archived && isScheduled(h.days_of_week, today));

  // Tomorrow: due tomorrow, today's leftovers and overdue, in-progress work. Scored as of tomorrow morning.
  const tomorrowCtx = { today: tomorrow, nowMinutes: hhmmToMinutes(prefs.work_start), labelToday: today };
  const candidates = open.filter(
    (t) => (t.due_date !== null && t.due_date <= tomorrow) || t.scheduled_date === tomorrow || t.status === "in_progress",
  );
  const capacity = prefs.work_days.includes(dayOfWeek(tomorrow)) ? prefs.daily_capacity_minutes : Math.round(prefs.daily_capacity_minutes / 3);
  const plan = planDay(candidates, tomorrowCtx, capacity);
  const suggestions = plan.items.slice(0, 6);

  const goals = lookups.goals.filter((g) => g.status === "active" && (g.horizon === "daily" || g.horizon === "weekly"));

  return (
    <div className="space-y-8">
      <PageHeader
        title="Daily review"
        description={`${formatLongDate(today)}. Close out today and set up tomorrow. Nothing moves unless you choose it.`}
        className="mb-0"
      />

      <dl className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        {[
          { label: "Completed today", value: String(doneToday.length) },
          { label: "Still open from today", value: String(leftover.length), warn: leftover.length > 0 },
          { label: "Focus time", value: formatMinutes(focusMin) },
          { label: "Habits", value: `${habitsToday.filter((h) => doneSet.has(h.id)).length}/${habitsToday.length}` },
        ].map((s) => (
          <div key={s.label} className="rounded-xl border bg-card p-4">
            <dt className="text-xs text-muted-foreground">{s.label}</dt>
            <dd className={cn("mt-1 text-2xl font-semibold tracking-tight", s.warn && "text-destructive")}>{s.value}</dd>
          </div>
        ))}
      </dl>

      <div className="grid gap-8 lg:grid-cols-2">
        <Section title="Done today" count={doneToday.length}>
          {doneToday.length ? (
            <ul className="divide-y rounded-xl border bg-card">
              {doneToday.map((t) => (
                <li key={t.id} className="flex items-center gap-2.5 px-3 py-2 text-sm">
                  <CheckCircle2 className="size-4 shrink-0 text-positive" aria-hidden />
                  <span className="min-w-0 flex-1 truncate">{t.title}</span>
                  <span className="text-xs text-muted-foreground tabular">{timeOfInstant(t.completed_at!, timezone)}</span>
                </li>
              ))}
            </ul>
          ) : (
            <p className="rounded-xl border border-dashed px-4 py-6 text-center text-sm text-muted-foreground">Nothing completed yet today.</p>
          )}
        </Section>

        <Section title="Not finished" count={leftover.length} action={<MoveAllToTomorrow ids={leftover.map((t) => t.id)} />}>
          {leftover.length ? (
            <>
              {overdue.length ? <p className="text-xs text-destructive">{overdue.length} of these were already overdue before today.</p> : null}
              <TaskList tasks={leftover} />
            </>
          ) : (
            <p className="rounded-xl border border-dashed px-4 py-6 text-center text-sm text-muted-foreground">
              Everything planned for today is done.
            </p>
          )}
        </Section>
      </div>

      <Section title="Suggested for tomorrow">
        <p className="-mt-1 text-xs text-muted-foreground">
          Ranked by deadline, priority and effort. {formatMinutes(plan.plannedMinutes)} of work against {formatMinutes(capacity)} available
          {plan.overflowMinutes ? <span className="font-medium text-destructive"> · {formatMinutes(plan.overflowMinutes)} over capacity</span> : null}
          .
        </p>
        {suggestions.length ? (
          <ol className="divide-y rounded-xl border bg-card">
            {suggestions.map((s, i) => (
              <li key={s.task.id} className="flex flex-wrap items-start gap-3 px-3 py-2.5">
                <span className="w-5 pt-0.5 font-heading text-sm font-semibold text-primary tabular">{i + 1}</span>
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-medium">{s.task.title}</p>
                  <p className="mt-0.5 flex items-start gap-1.5 text-xs text-muted-foreground">
                    <Sparkles className="mt-0.5 size-3 shrink-0 text-primary" aria-hidden />
                    {s.score.reasons.slice(0, 3).join(" · ") || "Open task"} · {formatMinutes(s.minutes)}
                  </p>
                </div>
                {s.task.due_date === tomorrow || s.task.scheduled_date === tomorrow ? (
                  <span className="pt-0.5 text-xs text-muted-foreground">Already tomorrow</span>
                ) : (
                  <PlanForTomorrow id={s.task.id} />
                )}
              </li>
            ))}
          </ol>
        ) : (
          <p className="rounded-xl border border-dashed px-4 py-6 text-center text-sm text-muted-foreground">
            Nothing due tomorrow. A good day to get ahead on a project.
          </p>
        )}
      </Section>

      <div className="grid gap-8 lg:grid-cols-2">
        <Section title="Goals this week">
          {goals.length ? (
            <ul className="space-y-2">
              {goals.map((g) => {
                const p = goalProgress(
                  g,
                  links.filter((l) => l.goal_id === g.id).map((l) => l.task),
                );
                return (
                  <li key={g.id} className="rounded-xl border bg-card px-3 py-2.5">
                    <div className="flex items-center gap-2 text-sm">
                      <Target className="size-4 shrink-0 text-primary" aria-hidden />
                      <span className="min-w-0 flex-1 truncate font-medium">{g.title}</span>
                      <span className="text-xs text-muted-foreground tabular">{p.percent}%</span>
                    </div>
                    <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-muted" aria-hidden>
                      <div className="h-full rounded-full bg-primary" style={{ width: `${p.percent}%` }} />
                    </div>
                  </li>
                );
              })}
            </ul>
          ) : (
            <p className="text-sm text-muted-foreground">No active daily or weekly goals.</p>
          )}
        </Section>
        <Section title="Reflection">
          <Reflection />
        </Section>
      </div>
    </div>
  );
}
