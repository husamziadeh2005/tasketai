"use client";

import { useOptimistic, useState, useTransition } from "react";
import { Archive, ArchiveRestore, Bell, Check, MoreHorizontal, Pencil, Plus, Repeat, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { ConfirmDialog } from "@/components/shared/confirm-dialog";
import { EmptyState } from "@/components/shared/empty-state";
import { COLOR_CLASSES, EntityIcon } from "@/components/shared/visual";
import { useAppData } from "@/components/app-context";
import { deleteHabit, saveHabit, setHabitArchived, setHabitDone } from "@/app/actions/planning";
import { toastResult } from "@/lib/toast";
import { addDays, dateRange, formatDate, formatTime, startOfWeek } from "@/lib/domain/dates";
import { WEEKDAY_SHORT, describeDays, isScheduled } from "@/lib/domain/habits";
import { cn } from "@/lib/utils";
import type { HabitRow } from "@/types/database";
import { HabitDialog } from "./habit-dialog";

export interface HabitView {
  habit: HabitRow;
  done: string[];
  streak: number;
  longest: number;
  rate30: number;
}

const TEMPLATES = [
  { name: "Read for 20 minutes", icon: "book-open", color: "indigo", days: [0, 1, 2, 3, 4, 5, 6] },
  { name: "Exercise", icon: "dumbbell", color: "green", days: [0, 2, 4] },
  { name: "Practise coding", icon: "code", color: "teal", days: [0, 1, 2, 3, 4] },
  { name: "Review study notes", icon: "graduation-cap", color: "amber", days: [0, 1, 2, 3, 4] },
  { name: "Plan tomorrow", icon: "sun", color: "orange", days: [0, 1, 2, 3, 4, 5, 6] },
] as const;

function DayToggle({ habit, date, done, today }: { habit: HabitRow; date: string; done: boolean; today: string }) {
  const [, startTransition] = useTransition();
  const [on, setOn] = useOptimistic(done);
  const scheduled = isScheduled(habit.days_of_week, date);
  const c = COLOR_CLASSES[habit.color];
  const future = date > today;
  return (
    <button
      type="button"
      role="checkbox"
      aria-checked={on}
      disabled={future}
      aria-label={`${habit.name}, ${formatDate(date)}${scheduled ? "" : " (not scheduled)"}`}
      onClick={() =>
        startTransition(async () => {
          setOn(!on);
          const r = await setHabitDone(habit.id, date, !on);
          if (!r.ok) toastResult(r);
        })
      }
      className={cn(
        "mx-auto flex size-8 items-center justify-center rounded-full border-[1.5px] transition-colors focus-visible:ring-2 focus-visible:ring-ring/50 focus-visible:outline-none disabled:cursor-not-allowed disabled:opacity-40",
        on
          ? cn("border-transparent text-white", c.dot)
          : scheduled
            ? "border-muted-foreground/35 hover:bg-muted"
            : "border-dashed border-muted-foreground/20 hover:bg-muted",
      )}
    >
      {on ? <Check className="size-4" aria-hidden /> : null}
    </button>
  );
}

/** 12 weeks of history: filled = done, tinted = scheduled but missed, outline = not scheduled. */
function Heatmap({ habit, done, today, weekStartsOn }: { habit: HabitRow; done: Set<string>; today: string; weekStartsOn: number }) {
  const start = startOfWeek(addDays(today, -7 * 11), weekStartsOn);
  const days = dateRange(start, addDays(startOfWeek(today, weekStartsOn), 6));
  const weeks = Array.from({ length: days.length / 7 }, (_, i) => days.slice(i * 7, i * 7 + 7));
  const c = COLOR_CLASSES[habit.color];
  return (
    <div
      className="flex gap-[3px]"
      role="img"
      aria-label={`${habit.name}: ${[...done].filter((d) => d >= start).length} completions in the last 12 weeks`}
    >
      {weeks.map((w) => (
        <div key={w[0]} className="flex flex-col gap-[3px]">
          {w.map((d) => (
            <span
              key={d}
              title={`${formatDate(d)}${done.has(d) ? " · done" : ""}`}
              className={cn(
                "size-2.5 rounded-[2px]",
                d > today
                  ? "bg-transparent"
                  : done.has(d)
                    ? c.dot
                    : isScheduled(habit.days_of_week, d)
                      ? "bg-muted-foreground/15"
                      : "border border-muted-foreground/15",
              )}
            />
          ))}
        </div>
      ))}
    </div>
  );
}

function HabitActions({ habit, weekStartsOn }: { habit: HabitRow; weekStartsOn: number }) {
  const [editing, setEditing] = useState(false);
  const [confirm, setConfirm] = useState(false);
  const [pending, startTransition] = useTransition();
  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger render={<Button variant="ghost" size="icon-sm" aria-label={`Actions for ${habit.name}`} disabled={pending} />}>
          <MoreHorizontal />
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end">
          <DropdownMenuItem onClick={() => setEditing(true)}>
            <Pencil /> Edit habit
          </DropdownMenuItem>
          <DropdownMenuItem onClick={() => startTransition(async () => toastResult(await setHabitArchived(habit.id, !habit.archived)))}>
            {habit.archived ? <ArchiveRestore /> : <Archive />} {habit.archived ? "Restore" : "Archive"}
          </DropdownMenuItem>
          <DropdownMenuSeparator />
          <DropdownMenuItem variant="destructive" onClick={() => setConfirm(true)}>
            <Trash2 /> Delete habit
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
      {editing ? <HabitDialog habit={habit} open={editing} onOpenChange={setEditing} weekStartsOn={weekStartsOn} /> : null}
      <ConfirmDialog
        open={confirm}
        onOpenChange={setConfirm}
        title={`Delete “${habit.name}”?`}
        description="Its whole history is deleted too. Archive it instead to keep the history."
        confirmLabel="Delete habit"
        onConfirm={() => deleteHabit(habit.id)}
      />
    </>
  );
}

export function HabitsBoard({ habits }: { habits: HabitView[] }) {
  const app = useAppData();
  const [creating, setCreating] = useState(false);
  const [pending, startTransition] = useTransition();
  const days = dateRange(addDays(app.today, -6), app.today);
  const active = habits.filter((h) => !h.habit.archived);
  const archived = habits.filter((h) => h.habit.archived);
  const weekStartsOn = app.prefs.week_starts_on;

  const addTemplate = (t: (typeof TEMPLATES)[number]) =>
    startTransition(async () =>
      toastResult(await saveHabit(null, { name: t.name, description: "", color: t.color, icon: t.icon, daysOfWeek: [...t.days], reminderTime: "" })),
    );

  return (
    <div className="space-y-8">
      <div className="flex justify-end">
        <Button onClick={() => setCreating(true)}>
          <Plus /> New habit
        </Button>
      </div>

      {active.length === 0 ? (
        <div className="rounded-xl border border-dashed bg-card">
          <EmptyState
            icon={Repeat}
            title="Build a habit"
            description="Track small things you want to do regularly. Start from one of these or create your own."
            className="pb-4"
          />
          <div className="flex flex-wrap justify-center gap-2 px-6 pb-8">
            {TEMPLATES.map((t) => (
              <Button key={t.name} variant="outline" size="sm" disabled={pending} onClick={() => addTemplate(t)}>
                <EntityIcon icon={t.icon} className="size-3.5" /> {t.name}
              </Button>
            ))}
          </div>
        </div>
      ) : (
        <>
          {/* Last 7 days */}
          <section aria-labelledby="habits-week" className="overflow-x-auto rounded-xl border bg-card">
            <h2 id="habits-week" className="sr-only">
              Last 7 days
            </h2>
            <table className="w-full min-w-[640px] text-sm">
              <thead>
                <tr className="border-b text-xs text-muted-foreground">
                  <th scope="col" className="px-4 py-2.5 text-left font-medium">
                    Habit
                  </th>
                  {days.map((d) => (
                    <th key={d} scope="col" className={cn("w-12 py-2.5 text-center font-medium", d === app.today && "text-foreground")}>
                      {WEEKDAY_SHORT[new Date(`${d}T00:00:00Z`).getUTCDay()]}
                      <span className="block tabular">{Number(d.slice(8, 10))}</span>
                    </th>
                  ))}
                  <th scope="col" className="w-20 px-2 py-2.5 text-right font-medium">
                    Streak
                  </th>
                  <th scope="col" className="w-10" />
                </tr>
              </thead>
              <tbody>
                {active.map(({ habit, done, streak }) => {
                  const set = new Set(done);
                  const c = COLOR_CLASSES[habit.color];
                  return (
                    <tr key={habit.id} className="border-b last:border-b-0">
                      <th scope="row" className="px-4 py-2.5 text-left font-normal">
                        <div className="flex items-center gap-2.5">
                          <span className={cn("flex size-8 shrink-0 items-center justify-center rounded-lg", c.soft, c.text)}>
                            <EntityIcon icon={habit.icon} className="size-4" />
                          </span>
                          <span className="min-w-0">
                            <span className="block truncate font-medium">{habit.name}</span>
                            <span className="flex items-center gap-1 text-xs text-muted-foreground">
                              {describeDays(habit.days_of_week)}
                              {habit.reminder_time ? (
                                <>
                                  {" · "}
                                  <Bell className="size-3" aria-label="Reminder" /> {formatTime(habit.reminder_time)}
                                </>
                              ) : null}
                            </span>
                          </span>
                        </div>
                      </th>
                      {days.map((d) => (
                        <td key={d} className="py-2.5">
                          <DayToggle habit={habit} date={d} done={set.has(d)} today={app.today} />
                        </td>
                      ))}
                      <td className="px-2 py-2.5 text-right font-semibold tabular">
                        {streak}
                        <span className="ml-0.5 text-xs font-normal text-muted-foreground">d</span>
                      </td>
                      <td className="pr-2">
                        <HabitActions habit={habit} weekStartsOn={weekStartsOn} />
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </section>

          {/* History */}
          <section aria-labelledby="habits-history" className="space-y-3">
            <div>
              <h2 id="habits-history" className="text-[15px] font-semibold tracking-tight">
                History
              </h2>
              <p className="text-xs text-muted-foreground">Last 12 weeks. Filled: done · shaded: scheduled but missed · outlined: not scheduled.</p>
            </div>
            <ul className="grid gap-3 md:grid-cols-2">
              {active.map(({ habit, done, streak, longest, rate30 }) => (
                <li key={habit.id} className="rounded-xl border bg-card p-4">
                  <div className="mb-3 flex items-center gap-2">
                    <span className={cn("size-2 rounded-full", COLOR_CLASSES[habit.color].dot)} aria-hidden />
                    <h3 className="min-w-0 flex-1 truncate text-sm font-medium">{habit.name}</h3>
                  </div>
                  <div className="overflow-x-auto pb-1">
                    <Heatmap habit={habit} done={new Set(done)} today={app.today} weekStartsOn={weekStartsOn} />
                  </div>
                  <dl className="mt-3 grid grid-cols-3 gap-2 text-sm">
                    <div>
                      <dt className="text-xs text-muted-foreground">Current streak</dt>
                      <dd className="font-semibold tabular">{streak} d</dd>
                    </div>
                    <div>
                      <dt className="text-xs text-muted-foreground">Best streak</dt>
                      <dd className="font-semibold tabular">{longest} d</dd>
                    </div>
                    <div>
                      <dt className="text-xs text-muted-foreground">Last 30 days</dt>
                      <dd className="font-semibold tabular">{Math.round(rate30 * 100)}%</dd>
                    </div>
                  </dl>
                </li>
              ))}
            </ul>
          </section>
        </>
      )}

      {archived.length ? (
        <details>
          <summary className="cursor-pointer text-sm text-muted-foreground hover:text-foreground">Archived habits ({archived.length})</summary>
          <ul className="mt-3 divide-y rounded-xl border bg-card">
            {archived.map(({ habit }) => (
              <li key={habit.id} className="flex items-center gap-3 px-4 py-2.5 text-sm">
                <EntityIcon icon={habit.icon} className="size-4 text-muted-foreground" />
                <span className="min-w-0 flex-1 truncate text-muted-foreground">{habit.name}</span>
                <HabitActions habit={habit} weekStartsOn={weekStartsOn} />
              </li>
            ))}
          </ul>
        </details>
      ) : null}

      {creating ? <HabitDialog open={creating} onOpenChange={setCreating} weekStartsOn={weekStartsOn} /> : null}
    </div>
  );
}
