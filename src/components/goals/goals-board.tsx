"use client";

import { useState, useTransition } from "react";
import { CheckCircle2, Circle, MoreHorizontal, Pencil, Plus, RotateCcw, Target, Trash2, XCircle } from "lucide-react";
import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { ConfirmDialog } from "@/components/shared/confirm-dialog";
import { EmptyState } from "@/components/shared/empty-state";
import { useAppData } from "@/components/app-context";
import { useTaskHost } from "@/components/tasks/task-host";
import { deleteGoal, setGoalStatus } from "@/app/actions/planning";
import { toastResult } from "@/lib/toast";
import { diffDays, formatDate } from "@/lib/domain/dates";
import { goalProgress } from "@/lib/domain/progress";
import { cn } from "@/lib/utils";
import type { GoalHorizon, GoalRow, TaskStatus } from "@/types/database";
import { GoalDialog, HORIZONS, type GoalTaskOption } from "./goal-dialog";

export interface GoalLink {
  goal_id: string;
  task: { id: string; title: string; status: TaskStatus; due_date: string | null };
}

function GoalCard({ goal, links, taskOptions }: { goal: GoalRow; links: GoalLink[]; taskOptions: GoalTaskOption[] }) {
  const app = useAppData();
  const { openTask } = useTaskHost();
  const [editing, setEditing] = useState(false);
  const [confirm, setConfirm] = useState(false);
  const [pending, startTransition] = useTransition();
  const tasks = links.map((l) => l.task);
  const progress = goalProgress(goal, tasks);
  const daysLeft = goal.target_date ? diffDays(app.today, goal.target_date) : null;
  const status = (s: GoalRow["status"]) => startTransition(async () => toastResult(await setGoalStatus(goal.id, s)));
  const openTasks = tasks.filter((t) => t.status !== "done" && t.status !== "cancelled");

  return (
    <li className={cn("flex flex-col rounded-xl border bg-card p-4", goal.status !== "active" && "bg-muted/30")}>
      <div className="flex items-start gap-3">
        <span
          className={cn(
            "mt-0.5",
            goal.status === "completed" ? "text-positive" : goal.status === "abandoned" ? "text-muted-foreground" : "text-primary",
          )}
        >
          {goal.status === "completed" ? (
            <CheckCircle2 className="size-5" aria-label="Achieved" />
          ) : goal.status === "abandoned" ? (
            <XCircle className="size-5" aria-label="Dropped" />
          ) : (
            <Target className="size-5" aria-hidden />
          )}
        </span>
        <div className="min-w-0 flex-1">
          <h3 className={cn("text-[15px] font-semibold", goal.status === "abandoned" && "text-muted-foreground line-through")}>{goal.title}</h3>
          <p className="text-xs text-muted-foreground">
            {goal.target_date ? (
              daysLeft !== null && daysLeft < 0 && goal.status === "active" ? (
                <span className="text-destructive">Target was {formatDate(goal.target_date, app.today)}</span>
              ) : (
                `Target ${formatDate(goal.target_date, app.today)}${daysLeft !== null && daysLeft >= 0 && goal.status === "active" ? ` · ${daysLeft === 0 ? "today" : `${daysLeft}d left`}` : ""}`
              )
            ) : (
              "No target date"
            )}
            {goal.progress_mode === "manual" ? " · tracked manually" : ""}
          </p>
        </div>
        <DropdownMenu>
          <DropdownMenuTrigger render={<Button variant="ghost" size="icon-sm" aria-label={`Actions for ${goal.title}`} disabled={pending} />}>
            <MoreHorizontal />
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end">
            <DropdownMenuItem onClick={() => setEditing(true)}>
              <Pencil /> Edit goal
            </DropdownMenuItem>
            {goal.status === "active" ? (
              <>
                <DropdownMenuItem onClick={() => status("completed")}>
                  <CheckCircle2 /> Mark achieved
                </DropdownMenuItem>
                <DropdownMenuItem onClick={() => status("abandoned")}>
                  <XCircle /> Drop goal
                </DropdownMenuItem>
              </>
            ) : (
              <DropdownMenuItem onClick={() => status("active")}>
                <RotateCcw /> Reopen
              </DropdownMenuItem>
            )}
            <DropdownMenuSeparator />
            <DropdownMenuItem variant="destructive" onClick={() => setConfirm(true)}>
              <Trash2 /> Delete goal
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </div>
      {goal.description ? <p className="mt-2 line-clamp-2 text-sm text-muted-foreground">{goal.description}</p> : null}

      <div className="mt-3">
        <div className="mb-1 flex items-baseline justify-between text-xs">
          <span className="font-medium tabular">{progress.percent}%</span>
          <span className="text-muted-foreground tabular">
            {progress.total ? `${progress.done} of ${progress.total} tasks` : goal.progress_mode === "tasks" ? "No linked tasks" : ""}
          </span>
        </div>
        <div
          className="h-1.5 overflow-hidden rounded-full bg-muted"
          role="progressbar"
          aria-valuenow={progress.percent}
          aria-valuemin={0}
          aria-valuemax={100}
          aria-label={`${goal.title} progress`}
        >
          <div
            className={cn("h-full rounded-full", goal.status === "completed" ? "bg-positive" : "bg-primary")}
            style={{ width: `${progress.percent}%` }}
          />
        </div>
      </div>

      {openTasks.length ? (
        <ul className="mt-3 space-y-1 border-t pt-3">
          {openTasks.slice(0, 4).map((t) => (
            <li key={t.id}>
              <button type="button" onClick={() => openTask(t.id)} className="flex w-full items-center gap-2 text-left text-sm hover:underline">
                <Circle className="size-3.5 shrink-0 text-muted-foreground" aria-hidden />
                <span className="min-w-0 flex-1 truncate">{t.title}</span>
                {t.due_date ? <span className="shrink-0 text-xs text-muted-foreground">{formatDate(t.due_date, app.today)}</span> : null}
              </button>
            </li>
          ))}
          {openTasks.length > 4 ? <li className="pl-5 text-xs text-muted-foreground">and {openTasks.length - 4} more</li> : null}
        </ul>
      ) : null}

      {editing ? (
        <GoalDialog
          goal={goal}
          linkedIds={tasks.map((t) => t.id)}
          taskOptions={mergeOptions(taskOptions, tasks)}
          open={editing}
          onOpenChange={setEditing}
        />
      ) : null}
      <ConfirmDialog
        open={confirm}
        onOpenChange={setConfirm}
        title={`Delete “${goal.title}”?`}
        description="The goal is deleted. Linked tasks are kept."
        confirmLabel="Delete goal"
        onConfirm={() => deleteGoal(goal.id)}
      />
    </li>
  );
}

function mergeOptions(options: GoalTaskOption[], linked: GoalTaskOption[]) {
  const ids = new Set(options.map((o) => o.id));
  return [...options, ...linked.filter((t) => !ids.has(t.id))];
}

export function GoalsBoard({ goals, links, taskOptions }: { goals: GoalRow[]; links: GoalLink[]; taskOptions: GoalTaskOption[] }) {
  const [creating, setCreating] = useState<GoalHorizon | null>(null);
  const [showClosed, setShowClosed] = useState(false);
  const byGoal = new Map<string, GoalLink[]>();
  for (const l of links) {
    if (!byGoal.has(l.goal_id)) byGoal.set(l.goal_id, []);
    byGoal.get(l.goal_id)!.push(l);
  }
  const active = goals.filter((g) => g.status === "active");
  const closed = goals.filter((g) => g.status !== "active");

  return (
    <div className="space-y-8">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-sm text-muted-foreground">
          <span className="font-medium text-foreground tabular">{active.length}</span> active ·{" "}
          {closed.filter((g) => g.status === "completed").length} achieved
        </p>
        <Button onClick={() => setCreating("weekly")}>
          <Plus /> New goal
        </Button>
      </div>

      {goals.length === 0 ? (
        <EmptyState
          icon={Target}
          title="Set your first goal"
          description="Daily, weekly, monthly or long-term. Link tasks to a goal and its progress updates as you complete them."
          action={<Button onClick={() => setCreating("weekly")}>Create a goal</Button>}
          className="rounded-xl border border-dashed"
        />
      ) : (
        HORIZONS.map((h) => {
          const items = active.filter((g) => g.horizon === h.value);
          return (
            <section key={h.value} aria-labelledby={`h-${h.value}`} className="space-y-2.5">
              <div className="flex items-center justify-between">
                <h2 id={`h-${h.value}`} className="text-[15px] font-semibold tracking-tight">
                  {h.label} <span className="ml-1 text-sm font-normal text-muted-foreground tabular">{items.length}</span>
                </h2>
                <Button variant="ghost" size="sm" onClick={() => setCreating(h.value)}>
                  <Plus /> Add
                </Button>
              </div>
              {items.length ? (
                <ul className="grid gap-3 md:grid-cols-2">
                  {items.map((g) => (
                    <GoalCard key={g.id} goal={g} links={byGoal.get(g.id) ?? []} taskOptions={taskOptions} />
                  ))}
                </ul>
              ) : (
                <p className="rounded-xl border border-dashed px-4 py-4 text-sm text-muted-foreground">{h.hint}. None yet.</p>
              )}
            </section>
          );
        })
      )}

      {closed.length ? (
        <section className="space-y-2.5">
          <Button variant="ghost" size="sm" onClick={() => setShowClosed((v) => !v)} aria-expanded={showClosed}>
            {showClosed ? "Hide" : "Show"} achieved and dropped goals ({closed.length})
          </Button>
          {showClosed ? (
            <ul className="grid gap-3 md:grid-cols-2">
              {closed.map((g) => (
                <GoalCard key={g.id} goal={g} links={byGoal.get(g.id) ?? []} taskOptions={taskOptions} />
              ))}
            </ul>
          ) : null}
        </section>
      ) : null}

      {creating ? <GoalDialog open onOpenChange={(o) => !o && setCreating(null)} taskOptions={taskOptions} defaultHorizon={creating} /> : null}
    </div>
  );
}
