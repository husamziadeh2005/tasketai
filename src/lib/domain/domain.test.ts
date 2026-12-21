import { describe, expect, it } from "vitest";
import {
  addDays,
  addMonths,
  dayOfWeek,
  formatMinutes,
  isISODate,
  monthGrid,
  startOfWeek,
  todayIn,
  zonedToISO,
  timeOfInstant,
  minutesOfDayIn,
  relativeDay,
} from "./dates";
import { isOverdue, nextOccurrence, planDay, scoreTask, workloadByDay, recurrenceLabel } from "./tasks";
import { parseQuickAdd } from "./quick-add";
import { completionRate, currentStreak, longestStreak } from "./habits";
import { byPriority, completionStats, dailySeries, estimateAccuracy, overdueTrend, percentChange } from "./analytics";
import { goalProgress, taskProgress } from "./progress";
import type { TaskRow } from "@/types/database";

const TZ = "Asia/Amman";

function task(overrides: Partial<TaskRow> = {}): TaskRow {
  return {
    id: overrides.id ?? Math.random().toString(36).slice(2),
    user_id: "u",
    title: "t",
    description: null,
    notes: null,
    priority: "medium",
    status: "todo",
    due_date: null,
    due_time: null,
    start_date: null,
    scheduled_at: null,
    estimated_minutes: null,
    actual_minutes: null,
    category_id: null,
    project_id: null,
    recurrence: null,
    recurrence_interval: 1,
    recurrence_until: null,
    series_id: null,
    position: 0,
    completed_at: null,
    created_at: "2026-12-01T08:00:00Z",
    updated_at: "2026-12-01T08:00:00Z",
    ...overrides,
  };
}

describe("dates", () => {
  it("validates ISO dates including leap years", () => {
    expect(isISODate("2028-02-29")).toBe(true);
    expect(isISODate("2026-02-29")).toBe(false);
    expect(isISODate("2026-13-01")).toBe(false);
    expect(isISODate("hello")).toBe(false);
  });

  it("does calendar arithmetic independent of the host time zone", () => {
    expect(addDays("2026-12-31", 1)).toBe("2027-01-01");
    expect(addDays("2026-03-01", -1)).toBe("2026-02-28");
    expect(addMonths("2026-01-31", 1)).toBe("2026-02-28");
    expect(dayOfWeek("2026-12-22")).toBe(2); // Tuesday
  });

  it("computes week starts and a 42-day month grid", () => {
    expect(startOfWeek("2026-12-22", 0)).toBe("2026-12-20");
    expect(startOfWeek("2026-12-22", 1)).toBe("2026-12-21");
    const grid = monthGrid("2026-12-15", 0);
    expect(grid).toHaveLength(42);
    expect(grid[0]).toBe("2026-11-29");
    expect(grid).toContain("2026-12-31");
  });

  it("resolves today and local times in the user's zone (Amman is UTC+3)", () => {
    const lateUtc = new Date("2026-12-22T22:30:00Z"); // 01:30 on the 23rd in Amman
    expect(todayIn(TZ, lateUtc)).toBe("2026-12-23");
    expect(minutesOfDayIn(TZ, lateUtc)).toBe(90);
    const iso = zonedToISO("2026-12-23", "09:15", TZ);
    expect(iso).toBe("2026-12-23T06:15:00.000Z");
    expect(timeOfInstant(iso, TZ)).toBe("09:15");
  });

  it("formats durations and relative days", () => {
    expect(formatMinutes(90)).toBe("1h 30m");
    expect(formatMinutes(45)).toBe("45m");
    expect(formatMinutes(120)).toBe("2h");
    expect(formatMinutes(0)).toBe("0m");
    expect(relativeDay("2026-12-22", "2026-12-22")).toBe("Today");
    expect(relativeDay("2026-12-23", "2026-12-22")).toBe("Tomorrow");
    expect(relativeDay("2026-12-21", "2026-12-22")).toBe("Yesterday");
  });
});

describe("tasks", () => {
  const ctx = { today: "2026-12-22", nowMinutes: 10 * 60 };

  it("detects overdue tasks, honouring due times", () => {
    expect(isOverdue(task({ due_date: "2026-12-21" }), ctx.today, ctx.nowMinutes)).toBe(true);
    expect(isOverdue(task({ due_date: "2026-12-22" }), ctx.today, ctx.nowMinutes)).toBe(false);
    expect(isOverdue(task({ due_date: "2026-12-22", due_time: "09:00:00" }), ctx.today, ctx.nowMinutes)).toBe(true);
    expect(isOverdue(task({ due_date: "2026-12-21", status: "done" }), ctx.today, ctx.nowMinutes)).toBe(false);
  });

  it("scores overdue urgent work above low priority work due later", () => {
    const a = scoreTask(task({ priority: "urgent", due_date: "2026-12-20" }), ctx);
    const b = scoreTask(task({ priority: "low", due_date: "2027-01-20" }), ctx);
    expect(a.score).toBeGreaterThan(b.score);
    expect(a.reasons[0]).toMatch(/Overdue by 2 days/);
    expect(scoreTask(task({ status: "done" }), ctx).score).toBe(0);
  });

  it("explains blocked tasks and keeps scores within 0-100", () => {
    const s = scoreTask(task({ status: "blocked", priority: "low" }), ctx);
    expect(s.reasons).toContain("Blocked");
    expect(s.score).toBeGreaterThanOrEqual(0);
    const max = scoreTask(task({ priority: "urgent", due_date: "2026-12-01", status: "in_progress", estimated_minutes: 10 }), ctx);
    expect(max.score).toBeLessThanOrEqual(100);
  });

  it("plans the day by score and flags overflow beyond capacity", () => {
    const plan = planDay(
      [
        task({ id: "low", priority: "low", due_date: "2026-12-22", estimated_minutes: 60 }),
        task({ id: "urgent", priority: "urgent", due_date: "2026-12-22", estimated_minutes: 90 }),
        task({ id: "done", status: "done", due_date: "2026-12-22" }),
        task({ id: "noest", priority: "high", due_date: "2026-12-22" }),
      ],
      ctx,
      120,
    );
    expect(plan.items.map((i) => i.task.id)).toEqual(["urgent", "noest", "low"]);
    expect(plan.plannedMinutes).toBe(180);
    expect(plan.overflowMinutes).toBe(60);
    expect(plan.items.map((i) => i.fits)).toEqual([true, true, false]);
  });

  it("computes recurrence like the database function", () => {
    expect(nextOccurrence("2026-12-22", "daily")).toBe("2026-12-23");
    expect(nextOccurrence("2026-12-22", "weekly", 2)).toBe("2027-01-05");
    expect(nextOccurrence("2026-01-31", "monthly", 1, 31)).toBe("2026-02-28");
    expect(nextOccurrence("2026-02-28", "monthly", 1, 31)).toBe("2026-03-31");
    expect(nextOccurrence("2028-02-29", "yearly")).toBe("2029-02-28");
    // Thursday 2026-12-24 → next Jordanian work day is Sunday 2026-12-27.
    expect(nextOccurrence("2026-12-24", "workdays", 1, undefined, [0, 1, 2, 3, 4])).toBe("2026-12-27");
    expect(recurrenceLabel("weekly", 2)).toBe("Every 2 weeks");
    expect(recurrenceLabel(null)).toBeNull();
  });

  it("measures workload per day against capacity", () => {
    const loads = workloadByDay(
      [
        task({ due_date: "2026-12-22", estimated_minutes: 300 }),
        task({ due_date: "2026-12-22", estimated_minutes: 120 }),
        task({ due_date: "2026-12-23", estimated_minutes: 60 }),
        task({ due_date: "2026-12-23", status: "done", estimated_minutes: 600 }),
      ],
      ["2026-12-22", "2026-12-23", "2026-12-24"],
      360,
      [0, 1, 2, 3, 4],
    );
    expect(loads[0]).toMatchObject({ minutes: 420, taskCount: 2, level: "overloaded" });
    expect(loads[1]).toMatchObject({ minutes: 60, level: "light" });
    expect(loads[2]).toMatchObject({ minutes: 0, level: "free" });
  });
});

describe("quick add", () => {
  const ctx = {
    today: "2026-12-22", // Tuesday
    projects: [
      { id: "p1", name: "Workly Startup" },
      { id: "p2", name: "University" },
    ],
    categories: [{ id: "c1", name: "Programming" }],
    tags: [{ id: "t1", name: "exam" }],
  };

  it("extracts priority, project, category, tags, estimate, date and time", () => {
    const r = parseQuickAdd("Submit lab report tomorrow 5pm !high #univ @prog +exam +new-tag ~1h30m", ctx);
    expect(r.title).toBe("Submit lab report");
    expect(r.priority).toBe("high");
    expect(r.projectId).toBe("p2");
    expect(r.categoryId).toBe("c1");
    expect(r.tagIds).toEqual(["t1"]);
    expect(r.newTags).toEqual(["new tag"]);
    expect(r.estimatedMinutes).toBe(90);
    expect(r.dueDate).toBe("2026-12-23");
    expect(r.dueTime).toBe("17:00");
  });

  it("parses weekdays, explicit dates and relative offsets", () => {
    expect(parseQuickAdd("Call bank thursday", ctx).dueDate).toBe("2026-12-24");
    expect(parseQuickAdd("Pay rent 1 jan", ctx).dueDate).toBe("2027-01-01");
    expect(parseQuickAdd("Pay rent jan 5", ctx).dueDate).toBe("2027-01-05");
    expect(parseQuickAdd("Exam 30/12", ctx).dueDate).toBe("2026-12-30");
    expect(parseQuickAdd("Review in 3 days", ctx).dueDate).toBe("2026-12-25");
    expect(parseQuickAdd("Plan sprint next week", ctx).dueDate).toBe("2026-12-27");
    expect(parseQuickAdd("Deploy 2027-02-01", ctx).dueDate).toBe("2027-02-01");
  });

  it("parses recurrence and defaults the date to today", () => {
    const r = parseQuickAdd("Gym every 2 days at 7am", ctx);
    expect(r).toMatchObject({ title: "Gym", recurrence: "daily", recurrenceInterval: 2, dueDate: "2026-12-22", dueTime: "07:00" });
    expect(parseQuickAdd("Standup every workday", ctx).recurrence).toBe("workdays");
    expect(parseQuickAdd("Weekly review every friday", ctx)).toMatchObject({ recurrence: "weekly", dueDate: "2026-12-25" });
  });

  it("leaves unknown sigils and plain words in the title", () => {
    const r = parseQuickAdd("Email #nobody about !maybe", ctx);
    expect(r.title).toBe("Email #nobody about !maybe");
    expect(r.projectId).toBeUndefined();
    expect(r.priority).toBeUndefined();
  });
});

describe("habits", () => {
  const every = [0, 1, 2, 3, 4, 5, 6];

  it("counts the current streak without breaking on an unfinished today", () => {
    const done = new Set(["2026-12-19", "2026-12-20", "2026-12-21"]);
    expect(currentStreak(every, done, "2026-12-22")).toBe(3);
    done.add("2026-12-22");
    expect(currentStreak(every, done, "2026-12-22")).toBe(4);
    expect(currentStreak(every, new Set(["2026-12-20"]), "2026-12-22")).toBe(0);
  });

  it("skips unscheduled days when counting streaks", () => {
    const workweek = [0, 1, 2, 3, 4]; // Sun–Thu
    // Wed 16, Thu 17, (Fri 18, Sat 19 off), Sun 20, Mon 21; today Tue 22 unfinished.
    const done = new Set(["2026-12-16", "2026-12-17", "2026-12-20", "2026-12-21"]);
    expect(currentStreak(workweek, done, "2026-12-22")).toBe(4);
    expect(longestStreak(workweek, done, "2026-12-14", "2026-12-22")).toBe(4);
    // Missing a scheduled Sunday breaks the streak.
    expect(currentStreak(workweek, new Set(["2026-12-17", "2026-12-21"]), "2026-12-22")).toBe(1);
  });

  it("computes completion rate over scheduled days", () => {
    const done = new Set(["2026-12-21", "2026-12-22"]);
    expect(completionRate(every, done, "2026-12-19", "2026-12-22")).toBe(0.5);
    expect(completionRate([], done, "2026-12-19", "2026-12-22")).toBe(0);
  });
});

describe("analytics", () => {
  const tasks = [
    task({
      status: "done",
      due_date: "2026-12-20",
      completed_at: "2026-12-20T10:00:00Z",
      created_at: "2026-12-19T08:00:00Z",
      priority: "high",
      estimated_minutes: 60,
      actual_minutes: 90,
    }),
    task({
      status: "done",
      due_date: "2026-12-20",
      completed_at: "2026-12-21T10:00:00Z",
      created_at: "2026-12-19T08:00:00Z",
      estimated_minutes: 30,
      actual_minutes: 30,
    }),
    task({ status: "todo", due_date: "2026-12-21", created_at: "2026-12-20T08:00:00Z", priority: "urgent" }),
    task({ status: "cancelled", due_date: "2026-12-21", created_at: "2026-12-20T08:00:00Z" }),
  ];

  it("builds a daily series in the user's zone", () => {
    const series = dailySeries(
      tasks,
      [{ kind: "focus", duration_seconds: 1500, started_at: "2026-12-21T21:30:00Z", task_id: null }],
      "2026-12-19",
      "2026-12-22",
      TZ,
    );
    expect(series.map((p) => p.completed)).toEqual([0, 1, 1, 0]);
    expect(series.map((p) => p.created)).toEqual([2, 2, 0, 0]);
    // 21:30Z on the 21st is 00:30 on the 22nd in Amman.
    expect(series[3].focusMinutes).toBe(25);
  });

  it("computes completion rate with on-time and late completions", () => {
    const stats = completionStats(tasks, "2026-12-19", "2026-12-22", TZ);
    expect(stats).toEqual({ due: 3, completedOnTime: 1, completedLate: 1, rate: 2 / 3 });
    expect(completionStats([], "2026-12-19", "2026-12-22", TZ).rate).toBeNull();
  });

  it("breaks down by priority and measures estimate accuracy", () => {
    const urgent = byPriority(tasks).find((p) => p.priority === "urgent");
    expect(urgent).toEqual({ priority: "urgent", open: 1, completed: 0 });
    expect(estimateAccuracy(tasks)).toMatchObject({ samples: 2, estimatedMinutes: 90, actualMinutes: 120 });
  });

  it("tracks overdue tasks at the end of each day", () => {
    const trend = overdueTrend(tasks, ["2026-12-20", "2026-12-21", "2026-12-22"], TZ);
    // 21st: task 2 (due 20th) not yet done by end of 20th? It was completed on the 21st.
    expect(trend.map((t) => t.overdue)).toEqual([0, 0, 1]);
  });

  it("handles percent change edge cases", () => {
    expect(percentChange(10, 5)).toBe(100);
    expect(percentChange(0, 0)).toBe(0);
    expect(percentChange(3, 0)).toBeNull();
  });
});

describe("progress", () => {
  it("ignores cancelled tasks and supports manual goals", () => {
    const ts = [task({ status: "done" }), task({ status: "todo" }), task({ status: "cancelled" })];
    expect(taskProgress(ts)).toEqual({ done: 1, total: 2, percent: 50 });
    expect(goalProgress({ progress_mode: "manual", manual_progress: 70, status: "active" }, ts).percent).toBe(70);
    expect(goalProgress({ progress_mode: "tasks", manual_progress: 0, status: "completed" }, ts).percent).toBe(100);
    expect(taskProgress([]).percent).toBe(0);
  });
});
