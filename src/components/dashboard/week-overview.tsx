"use client";

import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { formatDate, formatMinutes } from "@/lib/domain/dates";
import { cn } from "@/lib/utils";

export interface WeekDay {
  date: string;
  label: string;
  completed: number;
  plannedMinutes: number;
  capacity: number;
  level: "free" | "light" | "balanced" | "busy" | "overloaded";
  isToday: boolean;
  isPast: boolean;
}

const LEVEL_LABEL: Record<WeekDay["level"], string> = {
  free: "Free",
  light: "Light",
  balanced: "Balanced",
  busy: "Busy",
  overloaded: "Overloaded",
};

/**
 * This week at a glance: tasks completed per day (columns) and, for today and
 * the days ahead, the planned load against capacity (row below).
 */
export function WeekOverview({ days }: { days: WeekDay[] }) {
  const max = Math.max(1, ...days.map((d) => d.completed));
  const total = days.reduce((s, d) => s + d.completed, 0);
  const PLOT = 72;

  return (
    <div>
      <p className="mb-3 text-xs text-muted-foreground">
        <span className="font-medium text-foreground tabular">{total}</span> task{total === 1 ? "" : "s"} completed this week
      </p>
      <div className="grid grid-cols-7 gap-1" role="list" aria-label="Completed tasks and planned load per day">
        {days.map((d) => {
          const h = d.completed ? Math.max(4, Math.round((d.completed / max) * PLOT)) : 0;
          const showLoad = !d.isPast;
          const summary = `${formatDate(d.date)}: ${d.completed} completed${showLoad ? `, ${formatMinutes(d.plannedMinutes)} planned of ${formatMinutes(d.capacity)} (${LEVEL_LABEL[d.level].toLowerCase()})` : ""}`;
          return (
            <Tooltip key={d.date}>
              <TooltipTrigger
                render={
                  <div
                    role="listitem"
                    tabIndex={0}
                    aria-label={summary}
                    className="group flex flex-col items-center rounded-md px-0.5 pt-1 pb-1.5 outline-none hover:bg-muted/60 focus-visible:ring-2 focus-visible:ring-ring/50"
                  />
                }
              >
                <div className="relative flex w-full items-end justify-center border-b border-border" style={{ height: PLOT }}>
                  {h ? (
                    <span className={cn("block w-full max-w-5 rounded-t-[4px]", d.isToday ? "bg-primary" : "bg-chart-1/70")} style={{ height: h }} />
                  ) : null}
                </div>
                <span className={cn("mt-1.5 text-[11px]", d.isToday ? "font-semibold text-foreground" : "text-muted-foreground")}>{d.label}</span>
                <span className="mt-0.5 flex h-4 items-center gap-1 text-[10px] text-muted-foreground tabular">
                  {showLoad && d.plannedMinutes > 0 ? (
                    <>
                      {d.level === "overloaded" || d.level === "busy" ? (
                        <span className={cn("size-1.5 rounded-full", d.level === "overloaded" ? "bg-destructive" : "bg-warning")} aria-hidden />
                      ) : null}
                      {Math.round((d.plannedMinutes / 60) * 10) / 10}h
                    </>
                  ) : showLoad ? (
                    "–"
                  ) : null}
                </span>
              </TooltipTrigger>
              <TooltipContent>
                <span className="flex flex-col gap-0.5">
                  <span className="font-medium">{formatDate(d.date)}</span>
                  <span>{d.completed} completed</span>
                  {showLoad ? (
                    <span>
                      {formatMinutes(d.plannedMinutes)} planned of {formatMinutes(d.capacity)} · {LEVEL_LABEL[d.level]}
                    </span>
                  ) : null}
                </span>
              </TooltipContent>
            </Tooltip>
          );
        })}
      </div>
      <p className="mt-2 text-[11px] text-muted-foreground">
        Columns show completed tasks. Hours below are planned work for today and the days ahead.
      </p>
    </div>
  );
}
