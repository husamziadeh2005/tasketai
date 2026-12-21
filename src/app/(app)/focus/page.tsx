import type { Metadata } from "next";
import { PageHeader, Section } from "@/components/shared/page-header";
import { FocusTimerClient } from "@/components/focus/focus-timer-client";
import { FocusChart, FocusHistory } from "@/components/focus/focus-history";
import { getFocusSessions, getOpenTasks } from "@/lib/data/queries";
import { getUserContext } from "@/lib/data/session";
import { addDays, dateOfInstant, dateRange, formatMinutes, startOfWeek } from "@/lib/domain/dates";
import { scoreTask } from "@/lib/domain/tasks";

export const metadata: Metadata = { title: "Focus" };

export default async function FocusPage({ searchParams }: { searchParams: Promise<{ task?: string }> }) {
  const { task } = await searchParams;
  const ctx = await getUserContext();
  const { today, timezone, prefs } = ctx;
  const since = addDays(today, -29);
  const [sessions, open] = await Promise.all([getFocusSessions(since), getOpenTasks()]);

  const scoreCtx = { today, nowMinutes: ctx.nowMinutes };
  const taskOptions = open
    .map((t) => ({ t, s: scoreTask(t, scoreCtx).score }))
    .sort((a, b) => b.s - a.s)
    .slice(0, 200)
    .map(({ t }) => ({ id: t.id, title: t.title }));
  const titles: Record<string, string> = Object.fromEntries(open.map((t) => [t.id, t.title]));
  // Sessions can belong to tasks that are already done.
  const missing = [
    ...new Set(
      sessions
        .slice(0, 30)
        .map((s) => s.task_id)
        .filter((id): id is string => Boolean(id) && !titles[id!]),
    ),
  ];
  if (missing.length) {
    const { data } = await ctx.supabase.from("tk_tasks").select("id, title").eq("user_id", ctx.userId).in("id", missing);
    for (const t of data ?? []) titles[t.id] = t.title;
  }

  const focus = sessions.filter((s) => s.kind === "focus" && dateOfInstant(s.started_at, timezone) >= since);
  const minutesOn = (pred: (d: string) => boolean) =>
    Math.round(focus.filter((s) => pred(dateOfInstant(s.started_at, timezone))).reduce((sum, s) => sum + s.duration_seconds, 0) / 60);
  const weekStart = startOfWeek(today, prefs.week_starts_on);
  const todayMin = minutesOn((d) => d === today);
  const weekMin = minutesOn((d) => d >= weekStart);
  const monthMin = minutesOn(() => true);
  const completed = focus.filter((s) => s.completed).length;
  const avg = focus.length ? Math.round(focus.reduce((s, f) => s + f.duration_seconds, 0) / focus.length / 60) : 0;

  const chartDays = dateRange(addDays(today, -13), today).map((date) => ({ date, minutes: minutesOn((d) => d === date) }));

  return (
    <div>
      <PageHeader title="Focus" description="Pomodoro sessions are saved to your history, and focus time counts towards the linked task." />
      <div className="grid gap-8 lg:grid-cols-[minmax(0,1fr)_340px]">
        <FocusTimerClient tasks={taskOptions} initialTaskId={task && taskOptions.some((t) => t.id === task) ? task : undefined} />
        <div className="space-y-8">
          <Section title="Your focus">
            <dl className="grid grid-cols-2 gap-x-4 gap-y-4 rounded-xl border bg-card p-4 text-sm">
              <div>
                <dt className="text-xs text-muted-foreground">Today</dt>
                <dd className="text-xl font-semibold">{formatMinutes(todayMin)}</dd>
              </div>
              <div>
                <dt className="text-xs text-muted-foreground">This week</dt>
                <dd className="text-xl font-semibold">{formatMinutes(weekMin)}</dd>
              </div>
              <div>
                <dt className="text-xs text-muted-foreground">Last 30 days</dt>
                <dd className="font-semibold">{formatMinutes(monthMin)}</dd>
              </div>
              <div>
                <dt className="text-xs text-muted-foreground">Sessions</dt>
                <dd className="font-semibold tabular">
                  {focus.length}{" "}
                  <span className="font-normal text-muted-foreground">
                    ({completed} full{focus.length ? `, avg ${formatMinutes(avg)}` : ""})
                  </span>
                </dd>
              </div>
            </dl>
          </Section>
          <Section title="Last 14 days">
            <FocusChart days={chartDays} />
          </Section>
        </div>
      </div>
      <Section title="History" className="mt-8">
        <FocusHistory sessions={sessions.slice(0, 30)} taskTitles={titles} />
      </Section>
    </div>
  );
}
