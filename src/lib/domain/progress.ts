import type { GoalRow, TaskRow } from "@/types/database";

type ProgressTask = Pick<TaskRow, "status">;

export interface Progress {
  done: number;
  total: number;
  percent: number;
}

/** Completed share of tasks, ignoring cancelled ones. */
export function taskProgress(tasks: ProgressTask[]): Progress {
  const relevant = tasks.filter((t) => t.status !== "cancelled");
  const done = relevant.filter((t) => t.status === "done").length;
  const total = relevant.length;
  return { done, total, percent: total === 0 ? 0 : Math.round((done / total) * 100) };
}

/** Goal progress: manual percentage, or the share of linked tasks completed. */
export function goalProgress(goal: Pick<GoalRow, "progress_mode" | "manual_progress" | "status">, linked: ProgressTask[]): Progress {
  if (goal.status === "completed") {
    const p = taskProgress(linked);
    return { ...p, percent: 100 };
  }
  if (goal.progress_mode === "manual") {
    const p = taskProgress(linked);
    return { ...p, percent: Math.max(0, Math.min(100, goal.manual_progress)) };
  }
  return taskProgress(linked);
}
