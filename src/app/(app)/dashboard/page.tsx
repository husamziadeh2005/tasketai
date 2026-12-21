import type { Metadata } from "next";
import Link from "next/link";
import { AlarmClock, CalendarClock, Flame } from "lucide-react";
import { PageHeader, Section } from "@/components/shared/page-header";
import { Button } from "@/components/ui/button";
import { TaskList } from "@/components/tasks/task-list";
import { DayStrip, type StripBlock, type StripDeadline } from "@/components/dashboard/day-strip";
import { PlanList } from "@/components/dashboard/plan-list";
import { HabitsToday } from "@/components/dashboard/habits-today";
import { QuickCapture } from "@/components/dashboard/quick-capture";
import { WeekOverview, type WeekDay } from "@/components/dashboard/week-overview";
import { RescheduleOverdue } from "@/components/dashboard/overdue-actions";
import { ProgressRing } from "@/components/dashboard/progress-ring";
import { getCompletedSince, getFocusSessions, getHabits, getOpenTasks, getUpcomingReminders } from "@/lib/data/queries";
import { getUserContext } from "@/lib/data/session";
import {
  addDays,
  dateOfInstant,
  dateRange,
  dayOfWeek,
  formatLongDate,
  formatMinutes,
  formatShortDay,
  greetingFor,
  hhmmToMinutes,
  relativeDay,
  startOfWeek,
  timeOfInstant,
} from "@/lib/domain/dates";
import { DEFAULT_ESTIMATE, isOverdue, planDay, scoreTask, workloadByDay } from "@/lib/domain/tasks";
import { inView } from "@/lib/domain/task-views";
import { currentStreak, isScheduled } from "@/lib/domain/habits";

export const metadata: Metadata = { title: "My Day" };

export default async function DashboardPage() {
  const ctx = await getUserContext();
  const { today, nowMinutes, prefs, timezone } = ctx;
  const scoreCtx = { today, nowMinutes };
  const weekDays = dateRange(startOfWeek(today, prefs.week_starts_on), addDays(startOfWeek(today, prefs.week_starts_on), 6));
  const since = weekDays[0] < addDays(today, -6) ? weekDays[0] : addDays(today, -6);

  const [open, recentDone, habitData, focus, reminders] = await Promise.all([
    getOpenTasks(),
    getCompletedSince(since),
    getHabits(400),
    getFocusSessions(today),
    getUpcomingReminders(36),
  ]);

  // ---- Today ---------------------------------------------------------------
  const doneToday = recentDone.filter((t) => t.completed_at && dateOfInstant(t.completed_at, timezone) === today);
  const todayOpen = open.filter((t) => inView(t, "today", scoreCtx));
  const total = todayOpen.length + doneToday.length;
  const percent = total ? Math.round((doneToday.length / total) * 100) : 0;
  const overdue = open.filter((t) => isOverdue(t, today, nowMinutes));
  const focusMinutes = Math.round(
    focus.filter((f) => f.kind === "focus" && dateOfInstant(f.started_at, timezone) === today).reduce((s, f) => s + f.duration_seconds, 0) / 60,
  );

  // ---- Plan: today's candidates in suggested order -------------------------
  const dayCapacity = prefs.work_days.includes(dayOfWeek(today)) ? prefs.daily_capacity_minutes : Math.round(prefs.daily_capacity_minutes / 3);
  const spentToday = doneToday.reduce((s, t) => s + (t.actual_minutes ?? t.estimated_minutes ?? 0), 0);
  const capacityLeft = Math.max(0, dayCapacity - spentToday);
  const candidates = open.filter((t) => inView(t, "today", scoreCtx) || t.status === "in_progress");
  const plan = planDay(candidates, scoreCtx, capacityLeft);
  const planIds = new Set(candidates.map((t) => t.id));

  // ---- Other sections ------------------------------------------------------
  const highPriority = open
    .filter((t) => !planIds.has(t.id) && (t.priority === "urgent" || t.priority === "high"))
    .map((t) => ({ t, s: scoreTask(t, scoreCtx).score }))
    .sort((a, b) => b.s - a.s)
    .slice(0, 5)
    .map((x) => x.t);
  const highIds = new Set(highPriority.map((t) => t.id));
  const weekAhead = addDays(today, 7);
  const deadlines = open
    .filter((t) => t.due_date && t.due_date > today && t.due_date <= weekAhead && !highIds.has(t.id))
    .sort((a, b) => a.due_date!.localeCompare(b.due_date!) || (a.due_time ?? "99").localeCompare(b.due_time ?? "99"))
    .slice(0, 8);

  // ---- Day strip -----------------------------------------------------------
  const todays = [...open, ...doneToday];
  const blocks: StripBlock[] = todays
    .filter((t) => t.scheduled_date === today && t.scheduled_time)
    .map((t) => {
      const start = hhmmToMinutes(t.scheduled_time!);
      return {
        id: t.id,
        title: t.title,
        start,
        end: Math.min(24 * 60, start + (t.estimated_minutes ?? DEFAULT_ESTIMATE)),
        priority: t.priority,
        done: t.status === "done",
      };
    });
  const blocked = new Set(blocks.map((b) => b.id));
  const timedDeadlines: StripDeadline[] = todays
    .filter((t) => t.due_date === today && t.due_time && !blocked.has(t.id))
    .map((t) => ({ id: t.id, title: t.title, at: hhmmToMinutes(t.due_time!), done: t.status === "done" }));

  // ---- Habits --------------------------------------------------------------
  const byHabit = new Map<string, Set<string>>();
  for (const c of habitData.completions) {
    if (!byHabit.has(c.habit_id)) byHabit.set(c.habit_id, new Set());
    byHabit.get(c.habit_id)!.add(c.completed_on);
  }
  const habitsToday = habitData.habits
    .filter((h) => !h.archived && isScheduled(h.days_of_week, today))
    .map((h) => {
      const done = byHabit.get(h.id) ?? new Set<string>();
      return { id: h.id, name: h.name, color: h.color, icon: h.icon, done: done.has(today), streak: currentStreak(h.days_of_week, done, today) };
    });

  // ---- Week ----------------------------------------------------------------
  const loads = workloadByDay(open, weekDays, prefs.daily_capacity_minutes, prefs.work_days);
  const completedByDay = new Map<string, number>();
  for (const t of recentDone) {
    const d = dateOfInstant(t.completed_at!, timezone);
    completedByDay.set(d, (completedByDay.get(d) ?? 0) + 1);
  }
  const week: WeekDay[] = loads.map((l) => ({
    date: l.date,
    label: formatShortDay(l.date),
    completed: completedByDay.get(l.date) ?? 0,
    plannedMinutes: l.minutes,
    capacity: l.capacity,
    level: l.level,
    isToday: l.date === today,
    isPast: l.date < today,
  }));

  const firstName = (ctx.profile.full_name ?? "").trim().split(/\s+/)[0];

  return (
    <div className="space-y-6">
      <PageHeader
        title={`${greetingFor(nowMinutes)}${firstName ? `, ${firstName}` : ""}`}
        description={
          <>
            {formatLongDate(today)} · {timezone.replace(/_/g, " ")}
          </>
        }
        className="mb-0"
      />

      {/* Today's numbers */}
      <div className="flex flex-wrap items-center gap-x-8 gap-y-4 rounded-xl border bg-card px-4 py-3.5">
        <div className="flex items-center gap-3.5">
          <ProgressRing percent={percent} />
          <div>
            <p className="text-sm font-medium">{total === 0 ? "Nothing due today" : `${doneToday.length} of ${total} done`}</p>
            <p className="text-xs text-muted-foreground">
              {total === 0
                ? "Add a task or pull one forward."
                : todayOpen.length === 0
                  ? "Everything for today is done."
                  : `${todayOpen.length} remaining`}
            </p>
          </div>
        </div>
        <dl className="flex flex-wrap gap-x-8 gap-y-3 text-sm">
          <div>
            <dt className="text-xs text-muted-foreground">Overdue</dt>
            <dd className={overdue.length ? "font-semibold text-destructive tabular" : "font-semibold tabular"}>{overdue.length}</dd>
          </div>
          <div>
            <dt className="text-xs text-muted-foreground">Planned</dt>
            <dd className="font-semibold tabular">
              {formatMinutes(plan.plannedMinutes)} <span className="font-normal text-muted-foreground">/ {formatMinutes(capacityLeft)}</span>
            </dd>
          </div>
          <div>
            <dt className="text-xs text-muted-foreground">Focused</dt>
            <dd className="font-semibold tabular">{formatMinutes(focusMinutes)}</dd>
          </div>
          <div>
            <dt className="text-xs text-muted-foreground">Habits</dt>
            <dd className="font-semibold tabular">
              {habitsToday.filter((h) => h.done).length}/{habitsToday.length}
            </dd>
          </div>
        </dl>
        <div className="ml-auto flex gap-2">
          <Button variant="outline" size="sm" nativeButton={false} render={<Link href="/focus" />}>
            <Flame /> Focus
          </Button>
          <Button variant="outline" size="sm" nativeButton={false} render={<Link href="/review" />}>
            Review day
          </Button>
        </div>
      </div>

      <DayStrip blocks={blocks} deadlines={timedDeadlines} workStart={hhmmToMinutes(prefs.work_start)} workEnd={hhmmToMinutes(prefs.work_end)} />

      <div className="grid gap-8 lg:grid-cols-[minmax(0,1fr)_320px]">
        <div className="min-w-0 space-y-8">
          <Section title="Today's focus" count={plan.items.length}>
            <PlanList
              entries={plan.items.map((i) => ({ task: i.task, reasons: i.score.reasons, minutes: i.minutes, fits: i.fits }))}
              capacity={capacityLeft}
              planned={plan.plannedMinutes}
            />
          </Section>

          {overdue.length ? (
            <Section title="Overdue" count={overdue.length} action={<RescheduleOverdue ids={overdue.map((t) => t.id)} />}>
              <TaskList tasks={overdue.slice(0, 10)} />
              {overdue.length > 10 ? (
                <Link href="/tasks?view=overdue" className="text-sm text-primary hover:underline">
                  See all {overdue.length} overdue tasks
                </Link>
              ) : null}
            </Section>
          ) : null}

          {highPriority.length ? (
            <Section
              title="High priority, not on today's plan"
              action={
                <Link href="/tasks?view=priorities" className="text-sm text-primary hover:underline">
                  All priorities
                </Link>
              }
            >
              <TaskList tasks={highPriority} />
            </Section>
          ) : null}

          <Section
            title="Coming up this week"
            action={
              <Link href="/tasks?view=upcoming" className="text-sm text-primary hover:underline">
                Upcoming
              </Link>
            }
          >
            {deadlines.length ? (
              <TaskList tasks={deadlines} />
            ) : (
              <p className="rounded-xl border border-dashed px-4 py-6 text-center text-sm text-muted-foreground">
                No other deadlines in the next 7 days.
              </p>
            )}
          </Section>
        </div>

        <aside className="space-y-8" aria-label="Today at a glance">
          <Section title="Quick capture">
            <QuickCapture />
          </Section>

          <Section
            title="Habits today"
            action={
              <Link href="/habits" className="text-sm text-primary hover:underline">
                All habits
              </Link>
            }
          >
            <HabitsToday habits={habitsToday} />
          </Section>

          <Section title="Reminders">
            {reminders.length ? (
              <ul className="space-y-2">
                {reminders.map((r) => {
                  const day = dateOfInstant(r.remind_at, timezone);
                  return (
                    <li key={r.id} className="flex items-start gap-2.5 text-sm">
                      <AlarmClock className="mt-0.5 size-4 shrink-0 text-muted-foreground" aria-hidden />
                      <div className="min-w-0">
                        {r.task_id ? (
                          <Link href={`/dashboard?task=${r.task_id}`} className="block truncate hover:underline">
                            {r.title}
                          </Link>
                        ) : (
                          <p className="truncate">{r.title}</p>
                        )}
                        <p className="text-xs text-muted-foreground tabular">
                          {relativeDay(day, today)} at {timeOfInstant(r.remind_at, timezone)}
                        </p>
                      </div>
                    </li>
                  );
                })}
              </ul>
            ) : (
              <p className="flex items-center gap-2 text-sm text-muted-foreground">
                <CalendarClock className="size-4" aria-hidden /> No reminders in the next 36 hours.
              </p>
            )}
          </Section>

          <Section title="This week">
            <WeekOverview days={week} />
          </Section>
        </aside>
      </div>
    </div>
  );
}
