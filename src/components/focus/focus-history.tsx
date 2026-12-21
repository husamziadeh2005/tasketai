"use client";

import { useTransition } from "react";
import { CheckCircle2, CircleDashed, Coffee, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { useAppData } from "@/components/app-context";
import { deleteFocusSession } from "@/app/actions/planning";
import { dateOfInstant, formatDate, formatMinutes, relativeDay, timeOfInstant } from "@/lib/domain/dates";
import { toastResult } from "@/lib/toast";
import { cn } from "@/lib/utils";
import type { FocusSessionRow } from "@/types/database";

export function FocusHistory({ sessions, taskTitles }: { sessions: FocusSessionRow[]; taskTitles: Record<string, string> }) {
  const app = useAppData();
  const [pending, startTransition] = useTransition();
  if (!sessions.length)
    return (
      <p className="rounded-xl border border-dashed px-4 py-6 text-center text-sm text-muted-foreground">
        No sessions yet. Your finished sessions appear here.
      </p>
    );
  return (
    <ul className="divide-y rounded-xl border bg-card">
      {sessions.map((s) => {
        const day = dateOfInstant(s.started_at, app.timezone);
        const Icon = s.kind !== "focus" ? Coffee : s.completed ? CheckCircle2 : CircleDashed;
        return (
          <li key={s.id} className="group flex items-center gap-3 px-3 py-2.5 text-sm">
            <Icon
              className={cn("size-4 shrink-0", s.kind !== "focus" ? "text-now" : s.completed ? "text-positive" : "text-muted-foreground")}
              aria-label={s.kind !== "focus" ? "Break" : s.completed ? "Completed" : "Stopped early"}
            />
            <div className="min-w-0 flex-1">
              <p className="truncate font-medium">
                {s.kind === "focus" ? (s.task_id && taskTitles[s.task_id]) || "Focus" : s.kind === "long_break" ? "Long break" : "Short break"}
              </p>
              <p className="text-xs text-muted-foreground tabular">
                {relativeDay(day, app.today)} · {timeOfInstant(s.started_at, app.timezone)}
                {s.kind === "focus" && !s.completed
                  ? ` · stopped at ${formatMinutes(Math.round(s.duration_seconds / 60))} of ${s.planned_minutes}m`
                  : ""}
              </p>
            </div>
            <span className="font-medium tabular">{formatMinutes(Math.max(1, Math.round(s.duration_seconds / 60)))}</span>
            <Button
              variant="ghost"
              size="icon-xs"
              aria-label="Delete session"
              disabled={pending}
              className="opacity-100 sm:opacity-0 sm:group-hover:opacity-100 sm:focus-visible:opacity-100"
              onClick={() => startTransition(async () => toastResult(await deleteFocusSession(s.id)))}
            >
              <Trash2 />
            </Button>
          </li>
        );
      })}
    </ul>
  );
}

/** Focus minutes per day, one series. */
export function FocusChart({ days }: { days: { date: string; minutes: number }[] }) {
  const app = useAppData();
  const max = Math.max(30, ...days.map((d) => d.minutes));
  const PLOT = 112;
  const ticks = [0, Math.round(max / 2), max];
  return (
    <div>
      <div className="flex gap-2">
        <div className="relative w-8 text-right text-[10px] text-muted-foreground tabular" style={{ height: PLOT }} aria-hidden>
          {ticks.map((t) => (
            <span key={t} className="absolute right-0 -translate-y-1/2" style={{ top: PLOT - (t / max) * PLOT }}>
              {t >= 60 ? `${Math.round((t / 60) * 10) / 10}h` : `${t}m`}
            </span>
          ))}
        </div>
        <div className="relative flex-1">
          {ticks.map((t) => (
            <span key={t} className="absolute inset-x-0 h-px bg-border" style={{ top: PLOT - (t / max) * PLOT }} aria-hidden />
          ))}
          <ul className="relative flex items-end gap-1" style={{ height: PLOT }} aria-label="Focus minutes per day">
            {days.map((d) => (
              <Tooltip key={d.date}>
                <TooltipTrigger
                  render={
                    <li
                      tabIndex={0}
                      aria-label={`${formatDate(d.date)}: ${formatMinutes(d.minutes)}`}
                      className="flex h-full flex-1 items-end justify-center rounded-sm outline-none hover:bg-muted/50 focus-visible:ring-2 focus-visible:ring-ring/50"
                    />
                  }
                >
                  {d.minutes ? (
                    <span
                      className={cn("block w-full max-w-5 rounded-t-[4px]", d.date === app.today ? "bg-primary" : "bg-chart-1/70")}
                      style={{ height: Math.max(3, (d.minutes / max) * PLOT) }}
                    />
                  ) : null}
                </TooltipTrigger>
                <TooltipContent>
                  {formatDate(d.date)}: {formatMinutes(d.minutes)}
                </TooltipContent>
              </Tooltip>
            ))}
          </ul>
        </div>
      </div>
      <div className="mt-1 flex gap-1 pl-10 text-[10px] text-muted-foreground" aria-hidden>
        {days.map((d, i) => (
          <span key={d.date} className="flex-1 text-center">
            {i % 2 === 0 || days.length <= 7 ? Number(d.date.slice(8, 10)) : ""}
          </span>
        ))}
      </div>
    </div>
  );
}
