"use client";

import { useOptimistic, useState, useTransition } from "react";
import {
  CalendarClock,
  CalendarDays,
  CheckSquare,
  Clock3,
  Copy,
  GripVertical,
  ListChecks,
  MoreHorizontal,
  Pencil,
  Repeat,
  Trash2,
} from "lucide-react";
import { toast } from "sonner";
import { Checkbox } from "@/components/ui/checkbox";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuSub,
  DropdownMenuSubContent,
  DropdownMenuSubTrigger,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { ColorDot, PriorityGlyph } from "@/components/shared/visual";
import { ConfirmDialog } from "@/components/shared/confirm-dialog";
import { useAppData, useLookup } from "@/components/app-context";
import { useTaskHost } from "./task-host";
import { deleteTasks, duplicateTask, setTaskStatus, updateTask } from "@/app/actions/tasks";
import { PRIORITIES, STATUSES, isOverdue, recurrenceLabel } from "@/lib/domain/tasks";
import { addDays, formatMinutes, formatTime, relativeDay } from "@/lib/domain/dates";
import { toastResult } from "@/lib/toast";
import { cn } from "@/lib/utils";
import type { TaskItem } from "@/lib/data/queries";

export interface TaskRowProps {
  task: TaskItem;
  /** Hide the project chip (e.g. inside a project page). */
  hideProject?: boolean;
  selectable?: boolean;
  selected?: boolean;
  onSelectedChange?: (selected: boolean) => void;
  dragHandle?: React.ReactNode;
  /** Optional trailing content (e.g. score reasons). */
  aside?: React.ReactNode;
  compact?: boolean;
}

export function TaskRow({ task, hideProject, selectable, selected, onSelectedChange, dragHandle, aside, compact }: TaskRowProps) {
  const app = useAppData();
  const lookup = useLookup();
  const { openTask } = useTaskHost();
  const [, startTransition] = useTransition();
  const [optimisticDone, setOptimisticDone] = useOptimistic(task.status === "done");
  const [confirmDelete, setConfirmDelete] = useState(false);

  const project = hideProject ? undefined : lookup.project(task.project_id);
  const category = lookup.category(task.category_id);
  const overdue = isOverdue(task, app.today, app.nowMinutes);
  const dueToday = task.due_date === app.today;
  const recurrence = recurrenceLabel(task.recurrence, task.recurrence_interval);

  const toggleDone = (done: boolean) =>
    startTransition(async () => {
      setOptimisticDone(done);
      toastResult(await setTaskStatus(task.id, done ? "done" : "todo"));
    });

  const patch = (data: Parameters<typeof updateTask>[1], message?: string) =>
    startTransition(async () => {
      const r = await updateTask(task.id, data);
      if (r.ok && message) toast.success(message);
      else if (!r.ok) toast.error(r.error);
    });

  return (
    <div
      className={cn(
        "group relative flex items-start gap-3 border-b px-3 py-2.5 transition-colors last:border-b-0 hover:bg-muted/40",
        selected && "bg-accent/60 hover:bg-accent/70",
        compact && "py-2",
      )}
    >
      {dragHandle}
      {selectable ? (
        <Checkbox
          className="mt-0.5"
          checked={selected}
          onCheckedChange={(v) => onSelectedChange?.(Boolean(v))}
          aria-label={`Select “${task.title}”`}
        />
      ) : null}

      <button
        type="button"
        role="checkbox"
        aria-checked={optimisticDone}
        aria-label={optimisticDone ? `Mark “${task.title}” as not done` : `Complete “${task.title}”`}
        onClick={() => toggleDone(!optimisticDone)}
        className={cn(
          "mt-0.5 flex size-[18px] shrink-0 items-center justify-center rounded-full border-[1.5px] transition-colors focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none",
          optimisticDone
            ? "border-primary bg-primary text-primary-foreground"
            : task.priority === "urgent"
              ? "border-p-urgent hover:bg-p-urgent/10"
              : task.priority === "high"
                ? "border-p-high hover:bg-p-high/10"
                : "border-muted-foreground/45 hover:border-primary hover:bg-primary/5",
        )}
      >
        {optimisticDone ? (
          <svg viewBox="0 0 12 12" className="size-2.5" aria-hidden>
            <path d="M2.5 6.2 5 8.5l4.5-5" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
        ) : null}
      </button>

      <div className="min-w-0 flex-1">
        <button
          type="button"
          onClick={() => openTask(task.id)}
          className={cn(
            "block max-w-full truncate text-left text-sm font-medium focus-visible:underline focus-visible:outline-none",
            optimisticDone && "text-muted-foreground line-through decoration-muted-foreground/60",
          )}
        >
          {task.title}
        </button>
        <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground">
          {task.due_date ? (
            <span
              className={cn(
                "inline-flex items-center gap-1",
                overdue && "font-medium text-destructive",
                dueToday && !overdue && "font-medium text-now-foreground dark:text-now",
              )}
            >
              <CalendarDays className="size-3" aria-hidden />
              {relativeDay(task.due_date, app.today)}
              {task.due_time ? ` ${formatTime(task.due_time)}` : ""}
            </span>
          ) : null}
          {task.scheduled_time && task.scheduled_date ? (
            <span className="inline-flex items-center gap-1" title="Time block">
              <CalendarClock className="size-3" aria-hidden />
              {task.scheduled_date !== task.due_date ? `${relativeDay(task.scheduled_date, app.today)} ` : ""}
              {task.scheduled_time}
            </span>
          ) : null}
          {task.estimated_minutes ? (
            <span className="inline-flex items-center gap-1">
              <Clock3 className="size-3" aria-hidden />
              {formatMinutes(task.estimated_minutes)}
            </span>
          ) : null}
          {task.subtask_total ? (
            <span className="inline-flex items-center gap-1 tabular">
              <ListChecks className="size-3" aria-hidden />
              {task.subtask_done}/{task.subtask_total}
            </span>
          ) : null}
          {recurrence ? (
            <span className="inline-flex items-center gap-1" title={recurrence}>
              <Repeat className="size-3" aria-hidden />
              <span className="sr-only">{recurrence}</span>
            </span>
          ) : null}
          {project ? (
            <span className="inline-flex min-w-0 max-w-48 items-center gap-1.5" title={project.name}>
              <ColorDot color={project.color} />
              <span className="truncate">{project.name}</span>
            </span>
          ) : null}
          {category ? <span className="truncate">{category.name}</span> : null}
          {task.tag_ids.map((id) => {
            const tag = lookup.tag(id);
            return tag ? (
              <span key={id} className="inline-flex items-center gap-1">
                <ColorDot color={tag.color} className="size-1.5" />
                {tag.name}
              </span>
            ) : null;
          })}
          {task.status === "in_progress" ? <span className="font-medium text-primary">In progress</span> : null}
          {task.status === "blocked" ? <span className="font-medium text-warning">Blocked</span> : null}
        </div>
        {aside}
      </div>

      <PriorityGlyph priority={task.priority} className="mt-1 shrink-0" />

      <DropdownMenu>
        <DropdownMenuTrigger
          render={
            <Button
              variant="ghost"
              size="icon-sm"
              aria-label={`Actions for “${task.title}”`}
              className="-my-0.5 opacity-100 sm:opacity-0 sm:group-focus-within:opacity-100 sm:group-hover:opacity-100 data-[popup-open]:opacity-100"
            />
          }
        >
          <MoreHorizontal />
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="w-52">
          <DropdownMenuItem onClick={() => openTask(task.id)}>
            <Pencil /> Edit details
          </DropdownMenuItem>
          <DropdownMenuItem onClick={() => patch({ dueDate: app.today }, "Moved to today")}>
            <CalendarDays /> Due today
          </DropdownMenuItem>
          <DropdownMenuItem onClick={() => patch({ dueDate: addDays(app.today, 1) }, "Moved to tomorrow")}>
            <CalendarClock /> Due tomorrow
          </DropdownMenuItem>
          <DropdownMenuSub>
            <DropdownMenuSubTrigger>
              <PriorityGlyph priority={task.priority} /> Priority
            </DropdownMenuSubTrigger>
            <DropdownMenuSubContent>
              {PRIORITIES.map((p) => (
                <DropdownMenuItem key={p.value} onClick={() => patch({ priority: p.value }, `Priority set to ${p.label.toLowerCase()}`)}>
                  <PriorityGlyph priority={p.value} /> {p.label}
                </DropdownMenuItem>
              ))}
            </DropdownMenuSubContent>
          </DropdownMenuSub>
          <DropdownMenuSub>
            <DropdownMenuSubTrigger>
              <CheckSquare /> Status
            </DropdownMenuSubTrigger>
            <DropdownMenuSubContent>
              {STATUSES.map((s) => (
                <DropdownMenuItem key={s.value} onClick={() => startTransition(async () => toastResult(await setTaskStatus(task.id, s.value)))}>
                  {s.label}
                </DropdownMenuItem>
              ))}
            </DropdownMenuSubContent>
          </DropdownMenuSub>
          <DropdownMenuItem onClick={() => startTransition(async () => toastResult(await duplicateTask(task.id)))}>
            <Copy /> Duplicate
          </DropdownMenuItem>
          <DropdownMenuSeparator />
          <DropdownMenuItem variant="destructive" onClick={() => setConfirmDelete(true)}>
            <Trash2 /> Delete
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
      <ConfirmDialog
        open={confirmDelete}
        onOpenChange={setConfirmDelete}
        title="Delete this task?"
        description={`“${task.title}” and its subtasks will be permanently deleted.`}
        onConfirm={() => deleteTasks([task.id])}
      />
    </div>
  );
}

export function DragHandle(props: React.ComponentProps<"button">) {
  return (
    <button
      type="button"
      aria-label="Drag to reorder"
      className="mt-0.5 -ml-1 cursor-grab touch-none rounded text-muted-foreground/50 hover:text-muted-foreground focus-visible:ring-2 focus-visible:ring-ring/50 focus-visible:outline-none active:cursor-grabbing"
      {...props}
    >
      <GripVertical className="size-4" />
    </button>
  );
}
