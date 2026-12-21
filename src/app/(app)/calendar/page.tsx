import type { Metadata } from "next";
import { PageHeader } from "@/components/shared/page-header";
import { CalendarBoard, type DayLoadInfo } from "@/components/calendar/calendar-board";
import { getCalendarTasks, getOpenTasks } from "@/lib/data/queries";
import { getUserContext } from "@/lib/data/session";
import { buildEntries, type CalendarView } from "@/lib/domain/calendar";
import { addDays, dateRange, isISODate, monthGrid, startOfWeek } from "@/lib/domain/dates";
import { scoreTask, workloadByDay } from "@/lib/domain/tasks";

export const metadata: Metadata = { title: "Calendar" };

export default async function CalendarPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const sp = await searchParams;
  const ctx = await getUserContext();
  const { prefs, today } = ctx;

  const rawView = typeof sp.view === "string" ? sp.view : "";
  const view: CalendarView = rawView === "week" || rawView === "day" ? rawView : "month";
  const date = typeof sp.date === "string" && isISODate(sp.date) ? sp.date : today;

  const days =
    view === "month"
      ? monthGrid(date, prefs.week_starts_on)
      : view === "week"
        ? dateRange(startOfWeek(date, prefs.week_starts_on), addDays(startOfWeek(date, prefs.week_starts_on), 6))
        : [date];
  const from = days[0];
  const to = days[days.length - 1];

  const [tasks, open] = await Promise.all([getCalendarTasks(from, to), getOpenTasks()]);
  const entries = buildEntries(tasks, from, to, prefs.work_days);

  const loads: Record<string, DayLoadInfo> = {};
  for (const l of workloadByDay(open, days, prefs.daily_capacity_minutes, prefs.work_days)) {
    loads[l.date] = { minutes: l.minutes, capacity: l.capacity, level: l.level };
  }

  const scoreCtx = { today, nowMinutes: ctx.nowMinutes };
  const unscheduled = open
    .filter((t) => !t.due_date && !t.scheduled_at)
    .map((t) => ({ t, s: scoreTask(t, scoreCtx).score }))
    .sort((a, b) => b.s - a.s)
    .slice(0, 60)
    .map(({ t }) => ({ id: t.id, title: t.title, priority: t.priority, estimated_minutes: t.estimated_minutes, project_id: t.project_id }));

  return (
    <div>
      <PageHeader title="Calendar" description="Deadlines, time blocks and repeats. Days over your capacity are flagged." />
      <CalendarBoard
        view={view}
        date={date}
        month={view === "month" ? date : undefined}
        days={days}
        entries={entries}
        loads={loads}
        unscheduled={unscheduled}
      />
    </div>
  );
}
