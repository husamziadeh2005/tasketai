"use client";

import { useEffect, useMemo, useRef, useState, useTransition } from "react";
import Link from "next/link";
import {
  DndContext,
  DragOverlay,
  pointerWithin,
  rectIntersection,
  type CollisionDetection,
  KeyboardSensor,
  PointerSensor,
  useDraggable,
  useDroppable,
  useSensor,
  useSensors,
  type DragEndEvent,
  type DragStartEvent,
} from "@dnd-kit/core";
import { ChevronLeft, ChevronRight, Flag, Inbox, Plus, Repeat } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useAppData, useLookup } from "@/components/app-context";
import { useTaskHost } from "@/components/tasks/task-host";
import { ColorDot, PRIORITY_BG } from "@/components/shared/visual";
import { updateTask } from "@/app/actions/tasks";
import { toastResult } from "@/lib/toast";
import { layoutBlocks, type CalendarEntry, type CalendarView } from "@/lib/domain/calendar";
import { addDays, addMonths, formatDate, formatMinutes, formatMonth, minutesOfDayIn, minutesToHHMM, zonedToISO } from "@/lib/domain/dates";
import { WEEKDAY_SHORT } from "@/lib/domain/habits";
import { cn } from "@/lib/utils";
import type { Priority } from "@/types/database";

export interface DayLoadInfo {
  minutes: number;
  capacity: number;
  level: "free" | "light" | "balanced" | "busy" | "overloaded";
}

export interface UnscheduledTask {
  id: string;
  title: string;
  priority: Priority;
  estimated_minutes: number | null;
  project_id: string | null;
}

interface BoardProps {
  view: CalendarView;
  date: string;
  days: string[];
  /** For month view: the month being shown (other days are dimmed). */
  month?: string;
  entries: CalendarEntry[];
  loads: Record<string, DayLoadInfo>;
  unscheduled: UnscheduledTask[];
}

type DragData = { kind: "entry"; entry: CalendarEntry } | { kind: "unscheduled"; task: UnscheduledTask };

const HOUR_PX = 48;

/** Drop on the slot under the pointer; keyboard drags (no pointer) fall back to overlap. */
const dropTarget: CollisionDetection = (args) => {
  const hits = pointerWithin(args);
  return hits.length ? hits : rectIntersection(args);
};

export function CalendarBoard({ view, date, days, month, entries, loads, unscheduled }: BoardProps) {
  const app = useAppData();
  const { openTask } = useTaskHost();
  const [, startTransition] = useTransition();
  const [active, setActive] = useState<DragData | null>(null);
  const [overrides, setOverrides] = useState<Record<string, { date: string; time: string | null; kind?: CalendarEntry["kind"] }>>({});
  const [hidden, setHidden] = useState<Set<string>>(new Set());
  const [trayOpen, setTrayOpen] = useState(false);

  // New server data replaces optimistic moves.
  const [prevData, setPrevData] = useState({ entries, unscheduled });
  if (prevData.entries !== entries || prevData.unscheduled !== unscheduled) {
    setPrevData({ entries, unscheduled });
    setOverrides({});
    setHidden(new Set());
  }

  const shown = useMemo(
    () =>
      entries.map((e) => {
        const o = overrides[e.key];
        if (!o) return e;
        const time = o.time;
        return { ...e, date: o.date, time, start: time ? Number(time.slice(0, 2)) * 60 + Number(time.slice(3, 5)) : null, kind: o.kind ?? e.kind };
      }),
    [entries, overrides],
  );
  const byDay = useMemo(() => {
    const map = new Map<string, CalendarEntry[]>();
    for (const e of shown) {
      if (!map.has(e.date)) map.set(e.date, []);
      map.get(e.date)!.push(e);
    }
    return map;
  }, [shown]);
  const tray = unscheduled.filter((t) => !hidden.has(t.id));

  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 5 } }), useSensor(KeyboardSensor));

  const onDragStart = (e: DragStartEvent) => setActive((e.active.data.current as DragData) ?? null);

  const onDragEnd = (e: DragEndEvent) => {
    setActive(null);
    const data = e.active.data.current as DragData | undefined;
    const target = e.over?.id ? String(e.over.id) : null;
    if (!data || !target) return;
    const [zone, targetDate, targetTime] = target.split("|");
    const taskId = data.kind === "entry" ? data.entry.taskId : data.task.id;
    if (data.kind === "entry" && data.entry.kind === "repeat") return;

    let patch: Parameters<typeof updateTask>[1];
    let override: { date: string; time: string | null; kind?: CalendarEntry["kind"] } | null = null;

    if (zone === "slot") {
      patch = { scheduledAt: zonedToISO(targetDate, targetTime, app.timezone) };
      override = { date: targetDate, time: targetTime, kind: "block" };
    } else if (data.kind === "unscheduled") {
      patch = { dueDate: targetDate };
    } else if (data.entry.kind === "block" && zone === "day") {
      // Month view: move the block to another day at the same time.
      if (data.entry.date === targetDate) return;
      patch = { scheduledAt: zonedToISO(targetDate, data.entry.time ?? "09:00", app.timezone) };
      override = { date: targetDate, time: data.entry.time };
    } else if (data.entry.kind === "block") {
      // Week/day all-day row: drop the time block, keep it as a deadline on that day.
      patch = { dueDate: targetDate, scheduledAt: null };
      override = { date: targetDate, time: null, kind: "deadline" };
    } else {
      if (data.entry.date === targetDate) return;
      patch = { dueDate: targetDate };
      override = { date: targetDate, time: data.entry.time };
    }

    if (data.kind === "entry" && override) setOverrides((o) => ({ ...o, [data.entry.key]: override! }));
    if (data.kind === "unscheduled") setHidden((h) => new Set(h).add(taskId));

    startTransition(async () => {
      const r = await updateTask(taskId, patch);
      if (!r.ok) {
        toastResult(r);
        setOverrides({});
        setHidden(new Set());
      } else {
        toastResult({
          ok: true,
          message: zone === "slot" ? `Time-blocked ${formatDate(targetDate)} at ${targetTime}` : `Moved to ${formatDate(targetDate)}`,
        });
      }
    });
  };

  // ---- Toolbar ------------------------------------------------------------
  const step = (dir: -1 | 1) => (view === "month" ? addMonths(date, dir) : addDays(date, dir * (view === "week" ? 7 : 1)));
  const href = (v: CalendarView, d: string) => `/calendar?view=${v}&date=${d}`;
  const title =
    view === "month"
      ? formatMonth(month ?? date)
      : view === "week"
        ? `${formatDate(days[0])} – ${formatDate(days[days.length - 1])}`
        : formatDate(date);

  return (
    <DndContext
      sensors={sensors}
      collisionDetection={dropTarget}
      onDragStart={onDragStart}
      onDragEnd={onDragEnd}
      onDragCancel={() => setActive(null)}
    >
      <div className="mb-4 flex flex-wrap items-center gap-2">
        <div className="flex items-center gap-1">
          <Button variant="outline" size="icon-sm" nativeButton={false} render={<Link href={href(view, step(-1))} aria-label="Previous" />}>
            <ChevronLeft />
          </Button>
          <Button variant="outline" size="sm" nativeButton={false} render={<Link href={href(view, app.today)} />}>
            Today
          </Button>
          <Button variant="outline" size="icon-sm" nativeButton={false} render={<Link href={href(view, step(1))} aria-label="Next" />}>
            <ChevronRight />
          </Button>
        </div>
        <h2
          className="order-first w-full truncate text-lg font-semibold tracking-tight sm:order-none sm:w-auto sm:min-w-0 sm:flex-1"
          aria-live="polite"
        >
          {title}
        </h2>
        <Button variant="outline" size="sm" className="xl:hidden" onClick={() => setTrayOpen((v) => !v)} aria-expanded={trayOpen}>
          <Inbox /> Unscheduled <span className="text-muted-foreground tabular">{tray.length}</span>
        </Button>
        <nav aria-label="Calendar view" className="ml-auto flex rounded-lg border bg-card p-0.5 sm:ml-0">
          {(["month", "week", "day"] as const).map((v) => (
            <Link
              key={v}
              href={href(v, date)}
              aria-current={v === view ? "page" : undefined}
              className={cn(
                "rounded-md px-3 py-1 text-sm capitalize focus-visible:ring-2 focus-visible:ring-ring/50 focus-visible:outline-none",
                v === view ? "bg-foreground text-background" : "text-muted-foreground hover:text-foreground",
              )}
            >
              {v}
            </Link>
          ))}
        </nav>
      </div>

      <div className="flex gap-4">
        <div className="min-w-0 flex-1">
          {trayOpen ? (
            <div className="mb-4 xl:hidden">
              <Tray tasks={tray} />
            </div>
          ) : null}
          {view === "month" ? (
            <MonthGrid days={days} month={month ?? date} byDay={byDay} loads={loads} onOpen={openTask} />
          ) : (
            <TimeGrid days={days} byDay={byDay} loads={loads} onOpen={openTask} />
          )}
          <p className="mt-3 text-xs text-muted-foreground">
            Drag a task to another day to change its due date, or onto a time slot to block time for it. Dashed items preview future repeats.
          </p>
        </div>
        <aside className="hidden w-64 shrink-0 xl:block" aria-label="Unscheduled tasks">
          <Tray tasks={tray} />
        </aside>
      </div>

      <DragOverlay dropAnimation={null}>
        {active ? (
          <div className="w-48 rotate-1 rounded-md border bg-card px-2 py-1.5 text-xs font-medium shadow-lg">
            {active.kind === "entry" ? active.entry.title : active.task.title}
          </div>
        ) : null}
      </DragOverlay>
    </DndContext>
  );
}

// ---------------------------------------------------------------------------
// Pieces
// ---------------------------------------------------------------------------

function LoadBadge({ load }: { load?: DayLoadInfo }) {
  if (!load || (load.level !== "busy" && load.level !== "overloaded")) return null;
  const over = load.level === "overloaded";
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1 rounded-full px-1.5 text-[10px] font-medium tabular",
        over ? "bg-destructive/10 text-destructive" : "bg-warning/15 text-foreground",
      )}
      title={`${formatMinutes(load.minutes)} planned of ${formatMinutes(load.capacity)}`}
    >
      <span className={cn("size-1.5 rounded-full", over ? "bg-destructive" : "bg-warning")} aria-hidden />
      {over ? "Overloaded" : "Busy"}
      <span className="sr-only">
        : {formatMinutes(load.minutes)} planned of {formatMinutes(load.capacity)}
      </span>
    </span>
  );
}

function EntryChip({ entry, onOpen, className }: { entry: CalendarEntry; onOpen: (id: string) => void; className?: string }) {
  const lookup = useLookup();
  const project = lookup.project(entry.projectId);
  const draggable = entry.kind !== "repeat";
  const { attributes, listeners, setNodeRef, isDragging } = useDraggable({
    id: `e|${entry.key}`,
    data: { kind: "entry", entry } satisfies DragData,
    disabled: !draggable,
  });

  return (
    <button
      ref={setNodeRef}
      type="button"
      {...(draggable ? attributes : {})}
      {...(draggable ? listeners : {})}
      onClick={(e) => {
        e.stopPropagation();
        onOpen(entry.taskId);
      }}
      title={`${entry.title}${entry.time ? ` · ${entry.time}` : ""}${entry.kind === "repeat" ? " · upcoming repeat" : ""}`}
      aria-label={`${entry.title}${entry.time ? `, ${entry.time}` : ""}${entry.kind === "repeat" ? ", upcoming repeat" : entry.kind === "block" ? ", time block" : ", due"}`}
      className={cn(
        "flex w-full min-w-0 items-center gap-1.5 overflow-hidden rounded-[5px] px-1.5 py-[3px] text-left text-[11px] leading-tight focus-visible:ring-2 focus-visible:ring-ring/60 focus-visible:outline-none",
        entry.kind === "block" && "bg-primary/10 hover:bg-primary/15",
        entry.kind === "deadline" && "bg-muted hover:bg-accent",
        entry.kind === "repeat" && "border border-dashed text-muted-foreground hover:bg-muted",
        entry.done && "opacity-55",
        isDragging && "opacity-30",
        draggable && "cursor-grab active:cursor-grabbing",
        className,
      )}
    >
      {entry.kind === "repeat" ? (
        <Repeat className="size-3 shrink-0" aria-hidden />
      ) : (
        <span className={cn("h-3 w-[3px] shrink-0 rounded-full", PRIORITY_BG[entry.priority])} aria-hidden />
      )}
      {entry.time ? <span className="shrink-0 text-muted-foreground tabular">{entry.time}</span> : null}
      <span className={cn("truncate font-medium", entry.done && "line-through")}>{entry.title}</span>
      {project && entry.kind !== "repeat" ? <ColorDot color={project.color} className="ml-auto size-1.5 shrink-0" /> : null}
    </button>
  );
}

function MonthCell({
  day,
  inMonth,
  entries,
  load,
  onOpen,
}: {
  day: string;
  inMonth: boolean;
  entries: CalendarEntry[];
  load?: DayLoadInfo;
  onOpen: (id: string) => void;
}) {
  const app = useAppData();
  const { newTask } = useTaskHost();
  const { setNodeRef, isOver } = useDroppable({ id: `day|${day}` });
  const isToday = day === app.today;
  const visible = entries.slice(0, 3);
  const more = entries.length - visible.length;

  return (
    <div
      ref={setNodeRef}
      role="gridcell"
      aria-label={`${formatDate(day)}, ${entries.length} item${entries.length === 1 ? "" : "s"}`}
      onClick={() => newTask({ dueDate: day })}
      className={cn(
        "group relative flex min-h-20 cursor-pointer flex-col gap-1 border-r border-b p-1 transition-colors sm:min-h-28 sm:p-1.5 [&:nth-child(7n)]:border-r-0",
        !inMonth && "bg-muted/35",
        isOver && "bg-primary/8 ring-2 ring-primary/40 ring-inset",
        day < app.today && "text-muted-foreground",
      )}
    >
      <div className="flex items-center justify-between gap-1">
        <Link
          href={`/calendar?view=day&date=${day}`}
          onClick={(e) => e.stopPropagation()}
          className={cn(
            "flex size-6 items-center justify-center rounded-full text-xs tabular hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring/50 focus-visible:outline-none",
            isToday && "bg-now font-semibold text-now-foreground hover:bg-now",
            !inMonth && "text-muted-foreground",
          )}
          aria-label={`Open ${formatDate(day)}`}
        >
          {Number(day.slice(8, 10))}
        </Link>
        <span className="hidden sm:inline">
          <LoadBadge load={load} />
        </span>
        <Plus className="size-3.5 text-muted-foreground opacity-0 group-hover:opacity-100" aria-hidden />
      </div>
      <div className="hidden min-w-0 flex-col gap-0.5 sm:flex">
        {visible.map((e) => (
          <EntryChip key={e.key} entry={e} onOpen={onOpen} />
        ))}
        {more > 0 ? (
          <Link
            href={`/calendar?view=day&date=${day}`}
            onClick={(e) => e.stopPropagation()}
            className="px-1.5 text-[11px] text-muted-foreground hover:text-foreground hover:underline"
          >
            {more} more
          </Link>
        ) : null}
      </div>
      {entries.length ? (
        <div className="flex flex-wrap gap-0.5 sm:hidden" aria-hidden>
          {entries.slice(0, 6).map((e) => (
            <span
              key={e.key}
              className={cn("size-1.5 rounded-full", e.kind === "repeat" ? "border border-muted-foreground" : PRIORITY_BG[e.priority])}
            />
          ))}
        </div>
      ) : null}
      {load?.level === "overloaded" ? (
        <span className="absolute top-1.5 right-1.5 size-1.5 rounded-full bg-destructive sm:hidden" aria-hidden />
      ) : null}
    </div>
  );
}

function MonthGrid({
  days,
  month,
  byDay,
  loads,
  onOpen,
}: {
  days: string[];
  month: string;
  byDay: Map<string, CalendarEntry[]>;
  loads: Record<string, DayLoadInfo>;
  onOpen: (id: string) => void;
}) {
  const monthKey = month.slice(0, 7);
  return (
    <div role="grid" aria-label={formatMonth(month)} className="overflow-hidden rounded-xl border bg-card">
      <div role="row" className="grid grid-cols-7 border-b bg-muted/40">
        {days.slice(0, 7).map((d) => (
          <div key={d} role="columnheader" className="px-2 py-1.5 text-xs font-medium text-muted-foreground">
            {WEEKDAY_SHORT[new Date(`${d}T00:00:00Z`).getUTCDay()]}
          </div>
        ))}
      </div>
      <div className="grid grid-cols-7">
        {days.map((d) => (
          <MonthCell key={d} day={d} inMonth={d.slice(0, 7) === monthKey} entries={byDay.get(d) ?? []} load={loads[d]} onOpen={onOpen} />
        ))}
      </div>
    </div>
  );
}

function AllDayCell({ day, entries, onOpen }: { day: string; entries: CalendarEntry[]; onOpen: (id: string) => void }) {
  const { setNodeRef, isOver } = useDroppable({ id: `allday|${day}` });
  return (
    <div
      ref={setNodeRef}
      className={cn("flex min-h-10 min-w-0 flex-col gap-0.5 border-l p-1", isOver && "bg-primary/8 ring-2 ring-primary/40 ring-inset")}
    >
      {entries.map((e) => (
        <EntryChip key={e.key} entry={e} onOpen={onOpen} />
      ))}
    </div>
  );
}

function Slot({ day, minute }: { day: string; minute: number }) {
  const { newTask } = useTaskHost();
  const time = minutesToHHMM(minute);
  const { setNodeRef, isOver } = useDroppable({ id: `slot|${day}|${time}` });
  return (
    <button
      ref={setNodeRef}
      type="button"
      tabIndex={-1}
      aria-label={`Block time ${formatDate(day)} at ${time}`}
      onClick={() => newTask({ scheduledDate: day, scheduledTime: time })}
      className={cn("block w-full border-t border-transparent hover:bg-muted/50", minute % 60 === 0 && "border-border/70", isOver && "bg-primary/15")}
      style={{ height: HOUR_PX / 2 }}
    />
  );
}

function TimeGrid({
  days,
  byDay,
  loads,
  onOpen,
}: {
  days: string[];
  byDay: Map<string, CalendarEntry[]>;
  loads: Record<string, DayLoadInfo>;
  onOpen: (id: string) => void;
}) {
  const app = useAppData();
  const scrollRef = useRef<HTMLDivElement>(null);
  const [now, setNow] = useState(app.nowMinutes);
  const blocksAll = days.flatMap((d) => (byDay.get(d) ?? []).filter((e) => e.kind === "block"));
  const earliest = Math.min(6 * 60, ...blocksAll.map((b) => b.start ?? 6 * 60));
  const startHour = Math.floor(earliest / 60);
  const hours = Array.from({ length: 24 - startHour }, (_, i) => startHour + i);
  const workStart = Number(app.prefs.work_start.slice(0, 2));

  useEffect(() => {
    scrollRef.current?.scrollTo({ top: Math.max(0, (workStart - startHour - 1) * HOUR_PX) });
  }, [workStart, startHour]);
  useEffect(() => {
    const id = setInterval(() => setNow(minutesOfDayIn(app.timezone)), 60_000);
    return () => clearInterval(id);
  }, [app.timezone]);

  const cols = `3.25rem repeat(${days.length}, minmax(0, 1fr))`;

  return (
    <div className="overflow-x-auto rounded-xl border bg-card">
      <div className={cn(days.length > 1 && "min-w-[760px]")}>
        {/* Day headers */}
        <div className="grid border-b" style={{ gridTemplateColumns: cols }}>
          <div />
          {days.map((d) => (
            <div key={d} className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-0.5 border-l px-2 py-2">
              <Link href={`/calendar?view=day&date=${d}`} className={cn("text-sm font-medium hover:underline", d === app.today && "text-primary")}>
                {WEEKDAY_SHORT[new Date(`${d}T00:00:00Z`).getUTCDay()]}{" "}
                <span className={cn("tabular", d === app.today && "rounded-full bg-now px-1.5 text-now-foreground")}>{Number(d.slice(8, 10))}</span>
              </Link>
              <LoadBadge load={loads[d]} />
            </div>
          ))}
        </div>
        {/* All-day row: deadlines and repeats */}
        <div className="grid border-b bg-muted/25" style={{ gridTemplateColumns: cols }}>
          <div className="flex items-start justify-end px-1.5 pt-1.5 text-[10px] text-muted-foreground">
            <Flag className="size-3" aria-label="Due" />
          </div>
          {days.map((d) => (
            <AllDayCell key={d} day={d} entries={(byDay.get(d) ?? []).filter((e) => e.kind !== "block")} onOpen={onOpen} />
          ))}
        </div>
        {/* Time grid */}
        <div ref={scrollRef} className="max-h-[min(68dvh,720px)] overflow-y-auto">
          <div className="grid" style={{ gridTemplateColumns: cols }}>
            <div className="relative">
              {hours.map((h) => (
                <div key={h} className="relative text-right text-[10px] text-muted-foreground tabular" style={{ height: HOUR_PX }}>
                  <span className="absolute -top-1.5 right-1.5">{h === startHour ? "" : `${String(h).padStart(2, "0")}:00`}</span>
                </div>
              ))}
            </div>
            {days.map((d) => {
              const blocks = layoutBlocks((byDay.get(d) ?? []).filter((e) => e.kind === "block"));
              return (
                <div key={d} className={cn("relative border-l", d === app.today && "bg-primary/[0.025]")}>
                  {hours
                    .flatMap((h) => [h * 60, h * 60 + 30])
                    .map((m) => (
                      <Slot key={m} day={d} minute={m} />
                    ))}
                  {blocks.map((b) => {
                    const top = (((b.start ?? 0) - startHour * 60) / 60) * HOUR_PX;
                    const height = Math.max(22, (b.minutes / 60) * HOUR_PX - 2);
                    return (
                      <div
                        key={b.key}
                        className="absolute px-0.5"
                        style={{ top, height, left: `${(b.col / b.cols) * 100}%`, width: `${100 / b.cols}%` }}
                      >
                        <BlockCard entry={b} onOpen={onOpen} />
                      </div>
                    );
                  })}
                  {d === app.today && now >= startHour * 60 ? (
                    <div
                      className="pointer-events-none absolute inset-x-0 z-10 h-0.5 bg-now"
                      style={{ top: ((now - startHour * 60) / 60) * HOUR_PX }}
                      aria-hidden
                    >
                      <span className="absolute -top-1 -left-1 size-2.5 rounded-full bg-now" />
                    </div>
                  ) : null}
                </div>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
}

function BlockCard({ entry, onOpen }: { entry: CalendarEntry; onOpen: (id: string) => void }) {
  const { attributes, listeners, setNodeRef, isDragging } = useDraggable({ id: `e|${entry.key}`, data: { kind: "entry", entry } satisfies DragData });
  const end = (entry.start ?? 0) + entry.minutes;
  return (
    <button
      ref={setNodeRef}
      type="button"
      {...attributes}
      {...listeners}
      onClick={() => onOpen(entry.taskId)}
      aria-label={`${entry.title}, ${entry.time} to ${minutesToHHMM(end)}`}
      className={cn(
        "flex h-full w-full cursor-grab flex-col overflow-hidden rounded-md border-l-[3px] bg-primary/12 px-1.5 py-1 text-left text-[11px] leading-tight hover:bg-primary/18 focus-visible:ring-2 focus-visible:ring-ring/60 focus-visible:outline-none active:cursor-grabbing",
        entry.priority === "urgent" ? "border-p-urgent" : entry.priority === "high" ? "border-p-high" : "border-primary",
        entry.done && "opacity-55",
        isDragging && "opacity-30",
      )}
    >
      <span className={cn("truncate font-medium", entry.done && "line-through")}>{entry.title}</span>
      <span className="truncate text-muted-foreground tabular">
        {entry.time}–{minutesToHHMM(end)}
      </span>
    </button>
  );
}

function TrayItem({ task }: { task: UnscheduledTask }) {
  const { openTask } = useTaskHost();
  const lookup = useLookup();
  const project = lookup.project(task.project_id);
  const { attributes, listeners, setNodeRef, isDragging } = useDraggable({
    id: `u|${task.id}`,
    data: { kind: "unscheduled", task } satisfies DragData,
  });
  return (
    <li>
      <button
        ref={setNodeRef}
        type="button"
        {...attributes}
        {...listeners}
        onClick={() => openTask(task.id)}
        className={cn(
          "flex w-full cursor-grab items-center gap-2 rounded-md border bg-card px-2 py-1.5 text-left text-xs hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring/60 focus-visible:outline-none active:cursor-grabbing",
          isDragging && "opacity-30",
        )}
      >
        <span className={cn("h-3.5 w-[3px] shrink-0 rounded-full", PRIORITY_BG[task.priority])} aria-hidden />
        <span className="min-w-0 flex-1 truncate font-medium">{task.title}</span>
        {task.estimated_minutes ? <span className="shrink-0 text-muted-foreground tabular">{formatMinutes(task.estimated_minutes)}</span> : null}
        {project ? <ColorDot color={project.color} className="shrink-0" /> : null}
      </button>
    </li>
  );
}

function Tray({ tasks }: { tasks: UnscheduledTask[] }) {
  return (
    <div className="rounded-xl border bg-muted/30 p-3">
      <p className="text-sm font-medium">Unscheduled</p>
      <p className="mb-2.5 text-xs text-muted-foreground">Open tasks with no date. Drag one onto a day or a time slot.</p>
      {tasks.length ? (
        <ul className="max-h-[60dvh] space-y-1 overflow-y-auto">
          {tasks.map((t) => (
            <TrayItem key={t.id} task={t} />
          ))}
        </ul>
      ) : (
        <p className="py-4 text-center text-xs text-muted-foreground">Every open task has a date.</p>
      )}
    </div>
  );
}
