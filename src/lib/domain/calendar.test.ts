import { describe, expect, it } from "vitest";
import { buildEntries, layoutBlocks } from "./calendar";

const WEEKDAYS = [0, 1, 2, 3, 4];
type T = Parameters<typeof buildEntries>[0][number];

function task(over: Partial<T>): T {
  return {
    id: "t1",
    title: "Task",
    due_date: null,
    due_time: null,
    estimated_minutes: null,
    priority: "medium",
    status: "todo",
    project_id: null,
    recurrence: null,
    recurrence_interval: 1,
    recurrence_until: null,
    scheduled_date: null,
    scheduled_time: null,
    ...over,
  };
}

describe("buildEntries", () => {
  it("shows a task blocked on its due date once, as the block", () => {
    const out = buildEntries(
      [task({ due_date: "2026-12-22", scheduled_date: "2026-12-22", scheduled_time: "09:30", estimated_minutes: 60 })],
      "2026-12-21",
      "2026-12-27",
      WEEKDAYS,
    );
    expect(out).toHaveLength(1);
    expect(out[0]).toMatchObject({ kind: "block", start: 570, minutes: 60, key: "b:t1" });
  });

  it("shows block and deadline separately when they fall on different days", () => {
    const out = buildEntries(
      [task({ due_date: "2026-12-24", due_time: "17:00:00", scheduled_date: "2026-12-22", scheduled_time: "10:00" })],
      "2026-12-21",
      "2026-12-27",
      WEEKDAYS,
    );
    expect(out.map((e) => [e.kind, e.date, e.time])).toEqual([
      ["block", "2026-12-22", "10:00"],
      ["deadline", "2026-12-24", "17:00"],
    ]);
  });

  it("leaves out entries outside the range", () => {
    const out = buildEntries([task({ due_date: "2027-01-05" })], "2026-12-21", "2026-12-27", WEEKDAYS);
    expect(out).toEqual([]);
  });

  it("projects future occurrences of open recurring tasks as read-only repeats", () => {
    const out = buildEntries([task({ due_date: "2026-12-21", recurrence: "daily" })], "2026-12-21", "2026-12-24", WEEKDAYS);
    expect(out.map((e) => `${e.kind}:${e.date}`)).toEqual(["deadline:2026-12-21", "repeat:2026-12-22", "repeat:2026-12-23", "repeat:2026-12-24"]);
    expect(out.filter((e) => e.kind === "repeat").every((e) => !e.done)).toBe(true);
  });

  it("stops repeats at recurrence_until and skips them for completed tasks", () => {
    const until = buildEntries(
      [task({ due_date: "2026-12-21", recurrence: "daily", recurrence_until: "2026-12-22" })],
      "2026-12-21",
      "2026-12-31",
      WEEKDAYS,
    );
    expect(until.filter((e) => e.kind === "repeat").map((e) => e.date)).toEqual(["2026-12-22"]);

    const done = buildEntries([task({ due_date: "2026-12-21", recurrence: "daily", status: "done" })], "2026-12-21", "2026-12-31", WEEKDAYS);
    expect(done.filter((e) => e.kind === "repeat")).toEqual([]);
  });

  it("projects weekly repeats into a later window", () => {
    const out = buildEntries([task({ due_date: "2026-12-01", recurrence: "weekly" })], "2026-12-20", "2026-12-31", WEEKDAYS);
    expect(out.map((e) => e.date)).toEqual(["2026-12-22", "2026-12-29"]);
  });

  it("sorts by date, open before done, then by time", () => {
    const out = buildEntries(
      [
        task({ id: "a", title: "Late", due_date: "2026-12-22", due_time: "18:00:00" }),
        task({ id: "b", title: "Done", due_date: "2026-12-22", status: "done" }),
        task({ id: "c", title: "Early", due_date: "2026-12-22", due_time: "08:00:00" }),
      ],
      "2026-12-22",
      "2026-12-22",
      WEEKDAYS,
    );
    expect(out.map((e) => e.title)).toEqual(["Early", "Late", "Done"]);
  });
});

describe("layoutBlocks", () => {
  it("gives non-overlapping blocks a full-width column each", () => {
    const out = layoutBlocks([
      { id: 1, start: 540, minutes: 60 },
      { id: 2, start: 600, minutes: 30 },
    ]);
    expect(out.map((b) => [b.id, b.col, b.cols])).toEqual([
      [1, 0, 1],
      [2, 0, 1],
    ]);
  });

  it("places overlapping blocks side by side and reuses freed columns", () => {
    const out = layoutBlocks([
      { id: 1, start: 540, minutes: 120 }, // 9:00-11:00
      { id: 2, start: 570, minutes: 30 }, // 9:30-10:00
      { id: 3, start: 600, minutes: 30 }, // 10:00-10:30, reuses column 1
    ]);
    expect(out.map((b) => [b.id, b.col, b.cols])).toEqual([
      [1, 0, 2],
      [2, 1, 2],
      [3, 1, 2],
    ]);
  });

  it("treats very short blocks as at least 15 minutes", () => {
    const out = layoutBlocks([
      { id: 1, start: 540, minutes: 5 },
      { id: 2, start: 550, minutes: 30 },
    ]);
    expect(out.every((b) => b.cols === 2)).toBe(true);
  });
});
