import { describe, expect, it } from "vitest";
import { scoreTask } from "./tasks";

const base = { priority: "medium", status: "todo", due_time: null, estimated_minutes: 30, scheduled_at: null } as const;

describe("plan reasons when planning tomorrow", () => {
  const tomorrowCtx = { today: "2026-12-23", nowMinutes: 9 * 60, labelToday: "2026-12-22" };

  it("words deadlines relative to the real today", () => {
    expect(scoreTask({ ...base, due_date: "2026-12-23", due_time: "11:00:00" }, tomorrowCtx).reasons).toContain("Due tomorrow at 11:00");
    expect(scoreTask({ ...base, due_date: "2026-12-22" }, tomorrowCtx).reasons).toContain("Due today");
    expect(scoreTask({ ...base, due_date: "2026-12-20" }, tomorrowCtx).reasons).toContain("Overdue by 2 days");
  });

  it("still scores against the planned day", () => {
    const dueTomorrow = scoreTask({ ...base, due_date: "2026-12-23" }, tomorrowCtx).score;
    const dueLater = scoreTask({ ...base, due_date: "2026-12-26" }, tomorrowCtx).score;
    expect(dueTomorrow).toBeGreaterThan(dueLater);
  });

  it("keeps today's wording when no label day is given", () => {
    expect(scoreTask({ ...base, due_date: "2026-12-22", due_time: "16:00:00" }, { today: "2026-12-22", nowMinutes: 600 }).reasons).toContain(
      "Due today at 16:00",
    );
  });
});
