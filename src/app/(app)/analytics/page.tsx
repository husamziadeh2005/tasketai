import type { Metadata } from "next";
import { PageHeader } from "@/components/shared/page-header";
import { AnalyticsView, type AnalyticsData, type Bucket } from "@/components/analytics/analytics-view";
import { getAnalyticsTasks, getFocusSessions, getHabits, getLookups } from "@/lib/data/queries";
import { getUserContext } from "@/lib/data/session";
import { addDays, dateOfInstant, dateRange, dayOfWeek, formatMinutes } from "@/lib/domain/dates";
import {
  bucketSeries,
  buildInsights,
  completionStats,
  dailySeries,
  estimateAccuracy,
  overdueTrend,
  percentChange,
  weightedOpen,
  type DailyPoint,
} from "@/lib/domain/analytics";
import { isOpen, isOverdue } from "@/lib/domain/tasks";
import { isScheduled, WEEKDAY_SHORT } from "@/lib/domain/habits";
import type { Priority } from "@/types/database";

export const metadata: Metadata = { title: "Analytics" };

const RANGES = [7, 30, 90, 365];

export default async function AnalyticsPage({ searchParams }: { searchParams: Promise<{ range?: string }> }) {
  const sp = await searchParams;
  const range = RANGES.includes(Number(sp.range)) ? Number(sp.range) : 30;
  const ctx = await getUserContext();
  const { today, timezone } = ctx;
  const from = addDays(today, -(range - 1));
  const prevFrom = addDays(from, -range);
  const prevTo = addDays(from, -1);
  const span = Math.max(range * 2, 31);

  const [tasks, sessions, habitData, lookups] = await Promise.all([
    getAnalyticsTasks(span),
    getFocusSessions(addDays(today, -(span - 1))),
    getHabits(span),
    getLookups(),
  ]);

  const doneIn = (a: string, b: string) =>
    tasks.filter(
      (t) => t.status === "done" && t.completed_at && dateOfInstant(t.completed_at, timezone) >= a && dateOfInstant(t.completed_at, timezone) <= b,
    );
  const focusIn = (a: string, b: string) =>
    Math.round(
      sessions
        .filter((s) => s.kind === "focus" && dateOfInstant(s.started_at, timezone) >= a && dateOfInstant(s.started_at, timezone) <= b)
        .reduce((sum, s) => sum + s.duration_seconds, 0) / 60,
    );

  // ---- Series ----------------------------------------------------------------
  const daily = dailySeries(tasks, sessions, from, today, timezone);
  let bucket: Bucket = "day";
  let points: (DailyPoint & { label: string })[] = daily.map((p) => ({ ...p, label: p.date }));
  if (range === 90) {
    bucket = "week";
    points = bucketSeries(daily, 7);
  } else if (range === 365) {
    bucket = "month";
    const months = new Map<string, DailyPoint & { label: string }>();
    for (const p of daily) {
      const key = `${p.date.slice(0, 7)}-01`;
      const m = months.get(key) ?? { date: key, label: key, completed: 0, created: 0, focusMinutes: 0 };
      m.completed += p.completed;
      m.created += p.created;
      m.focusMinutes += p.focusMinutes;
      months.set(key, m);
    }
    points = [...months.values()];
  }

  // ---- KPIs ------------------------------------------------------------------
  const completedNow = doneIn(from, today).length;
  const completedPrev = doneIn(prevFrom, prevTo).length;
  const completion = completionStats(tasks, from, today, timezone);
  const completionPrev = completionStats(tasks, prevFrom, prevTo, timezone);
  const focusNow = focusIn(from, today);
  const focusPrev = focusIn(prevFrom, prevTo);

  const habitStats = (a: string, b: string) => {
    const done = new Set(habitData.completions.map((c) => `${c.habit_id}|${c.completed_on}`));
    return habitData.habits
      .filter((h) => !h.archived)
      .map((h) => {
        let scheduled = 0;
        let hits = 0;
        const start = h.created_at.slice(0, 10) > a ? h.created_at.slice(0, 10) : a;
        for (const d of start <= b ? dateRange(start, b) : []) {
          if (!isScheduled(h.days_of_week, d)) continue;
          const isDone = done.has(`${h.id}|${d}`);
          if (d === today && !isDone) continue; // today isn't missed yet
          scheduled++;
          if (isDone) hits++;
        }
        return { name: h.name, color: h.color, done: hits, scheduled, rate: scheduled ? hits / scheduled : 0 };
      });
  };
  const habitsNow = habitStats(from, today);
  const habitsPrev = habitStats(prevFrom, prevTo);
  const habitRate = (rows: typeof habitsNow) => {
    const s = rows.reduce((a, r) => a + r.scheduled, 0);
    return s ? rows.reduce((a, r) => a + r.done, 0) / s : null;
  };
  const hNow = habitRate(habitsNow);
  const hPrev = habitRate(habitsPrev);
  const openNow = tasks.filter(isOpen);
  const overdueNow = openNow.filter((t) => isOverdue(t, today, ctx.nowMinutes)).length;

  const rateNow = completion.rate;
  const ratePrev = completionPrev.rate;
  const kpis: AnalyticsData["kpis"] = [
    { label: "Tasks completed", value: String(completedNow), delta: percentChange(completedNow, completedPrev), upIsGood: true },
    {
      label: "Due tasks done",
      value: rateNow === null ? "–" : `${Math.round(rateNow * 100)}%`,
      delta: rateNow !== null && ratePrev !== null ? percentChange(rateNow, ratePrev) : null,
      upIsGood: true,
      hint: rateNow === null ? "Nothing was due" : undefined,
    },
    { label: "Focus time", value: formatMinutes(focusNow), delta: percentChange(focusNow, focusPrev), upIsGood: true },
    {
      label: "Habit consistency",
      value: hNow === null ? "–" : `${Math.round(hNow * 100)}%`,
      delta: hNow !== null && hPrev !== null ? percentChange(hNow, hPrev) : null,
      upIsGood: true,
      hint: hNow === null ? "No scheduled habits" : undefined,
    },
    {
      label: "Overdue now",
      value: String(overdueNow),
      delta: null,
      upIsGood: false,
      hint: overdueNow ? "Open tasks past their deadline" : "Nothing overdue",
    },
  ];

  // ---- Breakdowns --------------------------------------------------------------
  const doneNowTasks = doneIn(from, today);
  const priorities = (["urgent", "high", "medium", "low"] as Priority[]).map((priority) => ({
    priority,
    completed: doneNowTasks.filter((t) => t.priority === priority).length,
    open: openNow.filter((t) => t.priority === priority).length,
  }));
  const group = (key: "project_id" | "category_id", rows: { id: string; name: string; color: AnalyticsData["projects"][number]["color"] }[]) => {
    const out = new Map<string, { name: string; color: AnalyticsData["projects"][number]["color"]; completed: number; open: number }>();
    const nameOf = (id: string | null) => (id ? (rows.find((r) => r.id === id) ?? null) : null);
    for (const t of [...doneNowTasks, ...openNow]) {
      const ref = nameOf(t[key]);
      const k = ref?.id ?? "none";
      const entry = out.get(k) ?? {
        name: ref?.name ?? (key === "project_id" ? "No project" : "No category"),
        color: ref?.color ?? null,
        completed: 0,
        open: 0,
      };
      if (t.status === "done") entry.completed++;
      else entry.open++;
      out.set(k, entry);
    }
    return [...out.values()]
      .filter((e) => e.completed > 0 || e.open > 0)
      .sort((a, b) => b.completed - a.completed || b.open - a.open)
      .slice(0, 8);
  };

  const acc = estimateAccuracy(doneNowTasks);
  const samples = doneNowTasks.filter((t) => t.estimated_minutes && t.actual_minutes);
  const within = samples.filter((t) => Math.abs(t.actual_minutes! - t.estimated_minutes!) <= t.estimated_minutes! * 0.25).length;
  const overruns = samples
    .filter((t) => t.actual_minutes! > t.estimated_minutes!)
    .sort((a, b) => b.actual_minutes! - b.estimated_minutes! - (a.actual_minutes! - a.estimated_minutes!))
    .slice(0, 3)
    .map((t) => ({ title: t.title, estimated: t.estimated_minutes!, actual: t.actual_minutes! }));

  const weekdayTotals = Array.from({ length: 7 }, () => ({ done: 0, days: 0 }));
  for (const d of dateRange(from, today)) weekdayTotals[dayOfWeek(d)].days++;
  for (const t of doneNowTasks) weekdayTotals[dayOfWeek(dateOfInstant(t.completed_at!, timezone))].done++;
  const weekdayOrder = Array.from({ length: 7 }, (_, i) => (i + ctx.prefs.week_starts_on) % 7);

  const overdueDays = range > 90 ? dateRange(addDays(today, -89), today) : dateRange(from, today);
  const thisWeek = doneIn(addDays(today, -6), today).length;
  const lastWeek = doneIn(addDays(today, -13), addDays(today, -7)).length;
  const best = daily.reduce<{ date: string; completed: number } | null>(
    (b, p) => (p.completed > (b?.completed ?? 0) ? { date: p.date, completed: p.completed } : b),
    null,
  );

  const data: AnalyticsData = {
    range,
    bucket,
    kpis,
    throughput: points.map((p) => ({ label: p.label, completed: p.completed, created: p.created })),
    focus: points.map((p) => ({ label: p.label, value: p.focusMinutes })),
    overdue: overdueTrend(tasks, overdueDays, timezone).map((p) => ({ label: p.date, value: p.overdue })),
    weekday: weekdayOrder.map((d) => ({
      label: WEEKDAY_SHORT[d],
      value: weekdayTotals[d].days ? Math.round((weekdayTotals[d].done / weekdayTotals[d].days) * 10) / 10 : 0,
    })),
    priorities,
    projects: group("project_id", lookups.projects),
    categories: group("category_id", lookups.categories),
    estimate: { samples: acc.samples, estimated: acc.estimatedMinutes, actual: acc.actualMinutes, ratio: acc.ratio, within, overruns },
    habits: habitsNow.filter((h) => h.scheduled > 0),
    insights: buildInsights({
      thisWeek,
      lastWeek,
      completion: completionStats(tasks, addDays(today, -29), today, timezone),
      accuracy: acc,
      overdueNow,
      focusMinutesWeek: focusIn(addDays(today, -6), today),
      bestDay: best,
      weightedOpen: weightedOpen(openNow),
    }),
    completion: { due: completion.due, onTime: completion.completedOnTime, late: completion.completedLate },
  };

  return (
    <div>
      <PageHeader title="Analytics" description="Calculated from your own tasks, focus sessions and habits. Nothing here is estimated or sampled." />
      <AnalyticsView data={data} />
    </div>
  );
}
