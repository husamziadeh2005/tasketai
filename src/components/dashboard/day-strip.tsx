"use client";

import { useEffect, useMemo, useState } from "react";
import { CalendarPlus, Flag } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useAppData } from "@/components/app-context";
import { useTaskHost } from "@/components/tasks/task-host";
import { PRIORITY_BG } from "@/components/shared/visual";
import { formatMinutes, minutesOfDayIn, minutesToHHMM } from "@/lib/domain/dates";
import { cn } from "@/lib/utils";
import type { Priority } from "@/types/database";

export interface StripBlock {
  id: string;
  title: string;
  /** Minutes since local midnight. */
  start: number;
  end: number;
  priority: Priority;
  done: boolean;
}

export interface StripDeadline {
  id: string;
  title: string;
  at: number;
  done: boolean;
}

const LANE = 40;

/** Greedy lane assignment so overlapping blocks stack instead of colliding. */
function assignLanes(blocks: StripBlock[]) {
  const ends: number[] = [];
  return [...blocks]
    .sort((a, b) => a.start - b.start || b.end - a.end)
    .map((b) => {
      let lane = ends.findIndex((end) => end <= b.start);
      if (lane === -1) {
        lane = ends.length;
        ends.push(b.end);
      } else ends[lane] = b.end;
      return { ...b, lane };
    });
}

/**
 * Today as a horizontal timeline: time blocks, timed deadlines and a live
 * "now" marker across the user's working hours.
 */
export function DayStrip({
  blocks,
  deadlines,
  workStart,
  workEnd,
}: {
  blocks: StripBlock[];
  deadlines: StripDeadline[];
  workStart: number;
  workEnd: number;
}) {
  const app = useAppData();
  const { openTask, newTask } = useTaskHost();
  const [now, setNow] = useState(app.nowMinutes);

  useEffect(() => {
    const tick = () => setNow(minutesOfDayIn(app.timezone));
    tick();
    const id = setInterval(tick, 60_000);
    return () => clearInterval(id);
  }, [app.timezone]);

  const laid = useMemo(() => assignLanes(blocks), [blocks]);
  const lanes = Math.max(1, ...laid.map((b) => b.lane + 1));

  // Visible range: working hours, widened to fit every block, deadline and now.
  const points = [workStart, workEnd, ...blocks.flatMap((b) => [b.start, b.end]), ...deadlines.map((d) => d.at)];
  const from = Math.max(0, Math.floor(Math.min(...points) / 60) * 60);
  const to = Math.min(24 * 60, Math.max(from + 4 * 60, Math.ceil(Math.max(...points) / 60) * 60));
  const span = to - from;
  const pct = (m: number) => `${((Math.min(Math.max(m, from), to) - from) / span) * 100}%`;
  const hours = Array.from({ length: span / 60 + 1 }, (_, i) => from / 60 + i);
  const nowVisible = now >= from && now <= to;
  const workLeft = Math.max(0, workEnd - Math.max(now, workStart));
  const blockedLeft = blocks.filter((b) => !b.done && b.end > now).reduce((s, b) => s + (b.end - Math.max(b.start, now)), 0);

  return (
    <section aria-labelledby="day-strip-title" className="rounded-xl border bg-card">
      <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 px-4 pt-3.5">
        <h2 id="day-strip-title" className="text-[15px] font-semibold tracking-tight">
          Today&apos;s schedule
        </h2>
        <p className="text-xs text-muted-foreground">
          {workLeft > 0 ? (
            <>
              {formatMinutes(workLeft)} of work hours left
              {blockedLeft > 0 ? <> · {formatMinutes(blockedLeft)} blocked</> : null}
            </>
          ) : (
            "Outside your work hours"
          )}
        </p>
      </div>

      <div className="overflow-x-auto px-4 pb-4">
        <div className="relative min-w-[620px] pt-3">
          {/* Hour axis */}
          <div className="relative h-5 text-[11px] text-muted-foreground tabular" aria-hidden>
            {hours.map((h, i) => (
              <span
                key={h}
                className={cn("absolute top-0 -translate-x-1/2", i === 0 && "translate-x-0", i === hours.length - 1 && "-translate-x-full")}
                style={{ left: pct(h * 60) }}
              >
                {String(h).padStart(2, "0")}
              </span>
            ))}
          </div>

          <div className="relative" style={{ height: lanes * LANE + (deadlines.length ? 30 : 0) + 8 }}>
            {/* Grid and working-hours band */}
            <div
              className="absolute inset-y-0 rounded-md bg-primary/[0.04]"
              style={{
                left: pct(workStart),
                width: `calc(${pct(workEnd)} - ${pct(workStart)})`,
              }}
              aria-hidden
            />
            {hours.map((h) => (
              <span key={h} className="absolute inset-y-0 w-px bg-border" style={{ left: pct(h * 60) }} aria-hidden />
            ))}

            {/* Timed deadlines */}
            {deadlines.length ? (
              <ul className="absolute inset-x-0 top-1 h-6" aria-label="Deadlines today">
                {deadlines.map((d) => {
                  // Centred on its time, but kept inside the strip near either edge.
                  const at = (Math.min(Math.max(d.at, from), to) - from) / span;
                  return (
                    <li
                      key={d.id}
                      className={cn("absolute top-0 max-w-44", at < 0.1 ? "translate-x-0" : at > 0.9 ? "-translate-x-full" : "-translate-x-1/2")}
                      style={{ left: pct(d.at) }}
                    >
                      <button
                        type="button"
                        onClick={() => openTask(d.id)}
                        className={cn(
                          "flex h-6 max-w-full items-center gap-1 rounded-full border bg-card px-2 text-[11px] font-medium shadow-xs hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring/50 focus-visible:outline-none",
                          d.done ? "text-muted-foreground line-through" : d.at < now ? "border-destructive/40 text-destructive" : "",
                        )}
                      >
                        <Flag className="size-3 shrink-0" aria-hidden />
                        <span className="truncate">{d.title}</span>
                        <span className="sr-only">, due {minutesToHHMM(d.at)}</span>
                      </button>
                    </li>
                  );
                })}
              </ul>
            ) : null}

            {/* Time blocks */}
            <ul aria-label="Time blocks">
              {laid.map((b) => (
                <li
                  key={b.id}
                  className="absolute"
                  style={{
                    left: pct(b.start),
                    width: `max(2.25rem, calc(${pct(b.end)} - ${pct(b.start)} - 2px))`,
                    top: (deadlines.length ? 32 : 4) + b.lane * LANE,
                  }}
                >
                  <button
                    type="button"
                    onClick={() => openTask(b.id)}
                    title={`${b.title} · ${minutesToHHMM(b.start)}–${minutesToHHMM(b.end)}`}
                    className={cn(
                      "flex h-9 w-full items-center gap-2 overflow-hidden rounded-md bg-muted pr-2 text-left text-xs hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring/50 focus-visible:outline-none",
                      b.done && "opacity-55",
                    )}
                  >
                    <span className={cn("h-full w-1 shrink-0", PRIORITY_BG[b.priority])} aria-hidden />
                    <span className="min-w-0">
                      <span className={cn("block truncate font-medium", b.done && "line-through")}>{b.title}</span>
                      <span className="block truncate text-[10px] text-muted-foreground tabular">
                        {minutesToHHMM(b.start)}–{minutesToHHMM(b.end)}
                      </span>
                    </span>
                  </button>
                </li>
              ))}
            </ul>

            {/* Now */}
            {nowVisible ? (
              <div
                className="pointer-events-none absolute -top-2 bottom-0 z-10 w-0.5 -translate-x-1/2 rounded-full bg-now"
                style={{ left: pct(now) }}
                aria-hidden
              >
                <span className="absolute -top-1 left-1/2 size-2.5 -translate-x-1/2 rounded-full bg-now ring-2 ring-card" />
              </div>
            ) : null}
          </div>

          {blocks.length === 0 && deadlines.length === 0 ? (
            <div className="mt-3 flex flex-wrap items-center justify-between gap-3 rounded-lg bg-muted/60 px-3 py-2.5 text-sm">
              <p className="text-muted-foreground">Nothing is time-blocked today. Blocks show you whether your plan fits the hours you have.</p>
              <Button
                size="sm"
                variant="outline"
                onClick={() =>
                  newTask({
                    scheduledDate: app.today,
                    scheduledTime: minutesToHHMM((Math.ceil(Math.max(now, workStart) / 30) * 30) % (24 * 60)),
                  })
                }
              >
                <CalendarPlus /> Block time
              </Button>
            </div>
          ) : null}
        </div>
      </div>
    </section>
  );
}
