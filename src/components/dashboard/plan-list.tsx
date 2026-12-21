"use client";

import { useState, useTransition } from "react";
import { ArrowRight, ChevronDown, Sparkles } from "lucide-react";
import { Button } from "@/components/ui/button";
import { TaskRow } from "@/components/tasks/task-row";
import { EmptyState } from "@/components/shared/empty-state";
import { useAppData } from "@/components/app-context";
import { useTaskHost } from "@/components/tasks/task-host";
import { bulkUpdateTasks } from "@/app/actions/tasks";
import { addDays, formatMinutes } from "@/lib/domain/dates";
import { toastResult } from "@/lib/toast";
import { cn } from "@/lib/utils";
import type { TaskItem } from "@/lib/data/queries";

export interface PlanEntry {
  task: TaskItem;
  reasons: string[];
  minutes: number;
  fits: boolean;
}

const FOCUS_COUNT = 3;

function Reasons({ reasons }: { reasons: string[] }) {
  if (!reasons.length) return null;
  return (
    <p className="mt-1.5 flex items-start gap-1.5 text-xs text-muted-foreground">
      <Sparkles className="mt-0.5 size-3 shrink-0 text-primary" aria-hidden />
      <span>
        <span className="sr-only">Why: </span>
        {reasons.slice(0, 3).join(" · ")}
      </span>
    </p>
  );
}

/**
 * Today's suggested order. The top three are "Today's focus"; the rest follow,
 * with a capacity line where the plan stops fitting. Moving overflow is always
 * the user's choice: nothing is rescheduled without a click.
 */
export function PlanList({ entries, capacity, planned }: { entries: PlanEntry[]; capacity: number; planned: number }) {
  const app = useAppData();
  const { newTask } = useTaskHost();
  const [showAll, setShowAll] = useState(false);
  const [pending, startTransition] = useTransition();

  if (entries.length === 0) {
    return (
      <EmptyState
        icon={Sparkles}
        title="Nothing planned for today"
        description="Tasks due today, overdue, in progress or time-blocked for today appear here in a suggested order."
        action={
          <Button size="sm" onClick={() => newTask({ dueDate: app.today })}>
            Add a task for today
          </Button>
        }
        className="rounded-xl border border-dashed bg-card py-10"
      />
    );
  }

  const focus = entries.slice(0, FOCUS_COUNT);
  const rest = entries.slice(FOCUS_COUNT);
  const overflow = entries.filter((e) => !e.fits);
  const tomorrow = addDays(app.today, 1);
  // Only tasks whose work belongs to today can be moved: due today or earlier, or time-blocked today.
  const movable = overflow.filter((e) => (e.task.due_date !== null && e.task.due_date <= app.today) || e.task.scheduled_date === app.today);
  const visibleRest = showAll ? rest : rest.slice(0, 4);
  const firstOverflowIndex = entries.findIndex((e) => !e.fits);

  const moveOverflow = () =>
    startTransition(async () => {
      const due = movable.filter((e) => e.task.due_date !== null && e.task.due_date <= app.today).map((e) => e.task.id);
      const blockedOnly = movable.filter((e) => !(e.task.due_date !== null && e.task.due_date <= app.today)).map((e) => e.task.id);
      if (due.length) {
        const r = await bulkUpdateTasks(due, { dueDate: tomorrow, scheduledAt: null });
        if (!r.ok) return toastResult(r);
      }
      if (blockedOnly.length) {
        const r = await bulkUpdateTasks(blockedOnly, { scheduledAt: null });
        if (!r.ok) return toastResult(r);
      }
      toastResult({ ok: true, message: `Moved ${movable.length} task${movable.length === 1 ? "" : "s"} off today` });
    });

  return (
    <div className="space-y-3">
      <ol className="overflow-hidden rounded-xl border bg-card" aria-label="Today's focus">
        {focus.map((e, i) => (
          <li key={e.task.id} className="relative border-b last:border-b-0">
            <span className="absolute top-3 left-0 w-1 rounded-r-full bg-primary" style={{ height: 20 }} aria-hidden />
            <div className="flex">
              <span className="w-8 shrink-0 pt-3 pl-3 font-heading text-sm font-semibold text-primary tabular" aria-hidden>
                {i + 1}
              </span>
              <div className="min-w-0 flex-1 [&>div]:border-b-0 [&>div]:pl-1">
                <TaskRow task={e.task} aside={<Reasons reasons={e.reasons} />} />
              </div>
            </div>
          </li>
        ))}
      </ol>

      {rest.length ? (
        <div>
          <p className="mb-1.5 text-xs text-muted-foreground">Then, in this order</p>
          <ol className="overflow-hidden rounded-xl border bg-card">
            {visibleRest.map((e, idx) => {
              const index = idx + FOCUS_COUNT;
              return (
                <li key={e.task.id} className={cn(index === firstOverflowIndex && "border-t-2 border-dashed border-t-destructive/40")}>
                  {index === firstOverflowIndex ? (
                    <p className="px-3 pt-2 text-[11px] font-medium text-destructive">Past your capacity for today</p>
                  ) : null}
                  <div className={cn(!e.fits && "opacity-75")}>
                    <TaskRow task={e.task} compact />
                  </div>
                </li>
              );
            })}
          </ol>
          {rest.length > 4 ? (
            <Button variant="ghost" size="sm" className="mt-1" onClick={() => setShowAll((v) => !v)} aria-expanded={showAll}>
              <ChevronDown className={cn("transition-transform", showAll && "rotate-180")} />
              {showAll ? "Show less" : `Show ${rest.length - 4} more`}
            </Button>
          ) : null}
        </div>
      ) : null}

      {overflow.length ? (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-destructive/25 bg-destructive/5 px-4 py-3 text-sm">
          <p>
            <span className="font-medium">Today is over capacity by {formatMinutes(planned - capacity)}.</span>{" "}
            <span className="text-muted-foreground">
              {formatMinutes(planned)} planned against {formatMinutes(capacity)} available.
              {movable.length
                ? ` Moving the ${movable.length} lowest-ranked task${movable.length === 1 ? "" : "s"} to tomorrow would make it fit.`
                : ""}
            </span>
          </p>
          {movable.length ? (
            <Button size="sm" variant="outline" disabled={pending} onClick={moveOverflow}>
              Move {movable.length} to tomorrow <ArrowRight />
            </Button>
          ) : null}
        </div>
      ) : (
        <p className="text-xs text-muted-foreground">
          {formatMinutes(planned)} planned of {formatMinutes(capacity)} available today. Tasks without an estimate count as 30 minutes.
        </p>
      )}
    </div>
  );
}
