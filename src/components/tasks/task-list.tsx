"use client";

import { useMemo, useState, useTransition } from "react";
import { DndContext, KeyboardSensor, PointerSensor, closestCenter, useSensor, useSensors, type DragEndEvent } from "@dnd-kit/core";
import { SortableContext, arrayMove, sortableKeyboardCoordinates, useSortable, verticalListSortingStrategy } from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { CalendarDays, CheckCheck, FolderInput, Trash2, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { ConfirmDialog } from "@/components/shared/confirm-dialog";
import { ColorDot, PriorityGlyph } from "@/components/shared/visual";
import { useAppData } from "@/components/app-context";
import { DragHandle, TaskRow } from "./task-row";
import { bulkUpdateTasks, deleteTasks, reorderTasks } from "@/app/actions/tasks";
import { PRIORITIES } from "@/lib/domain/tasks";
import { addDays } from "@/lib/domain/dates";
import { toastResult } from "@/lib/toast";
import type { TaskItem } from "@/lib/data/queries";

interface TaskListProps {
  tasks: TaskItem[];
  sortable?: boolean;
  selectable?: boolean;
  hideProject?: boolean;
  empty?: React.ReactNode;
  renderAside?: (task: TaskItem) => React.ReactNode;
}

export function TaskList({ tasks, sortable, selectable, hideProject, empty, renderAside }: TaskListProps) {
  const [order, setOrder] = useState(tasks);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [, startTransition] = useTransition();

  // Follow server updates, and drop selections of tasks that disappeared.
  const [prevTasks, setPrevTasks] = useState(tasks);
  if (tasks !== prevTasks) {
    setPrevTasks(tasks);
    setOrder(tasks);
    const ids = new Set(tasks.map((t) => t.id));
    const kept = new Set([...selected].filter((id) => ids.has(id)));
    if (kept.size !== selected.size) setSelected(kept);
  }

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 4 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  );

  const onDragEnd = (e: DragEndEvent) => {
    if (!e.over || e.active.id === e.over.id) return;
    const from = order.findIndex((t) => t.id === e.active.id);
    const to = order.findIndex((t) => t.id === e.over!.id);
    const next = arrayMove(order, from, to);
    setOrder(next);
    startTransition(async () => {
      const r = await reorderTasks(next.map((t) => t.id));
      if (!r.ok) {
        toastResult(r);
        setOrder(tasks);
      }
    });
  };

  const toggle = (id: string, on: boolean) =>
    setSelected((prev) => {
      const next = new Set(prev);
      if (on) next.add(id);
      else next.delete(id);
      return next;
    });

  if (order.length === 0) return <>{empty}</>;

  const rows = order.map((task) =>
    sortable ? (
      <SortableRow
        key={task.id}
        task={task}
        hideProject={hideProject}
        selectable={selectable}
        selected={selected.has(task.id)}
        onSelectedChange={(v) => toggle(task.id, v)}
        aside={renderAside?.(task)}
      />
    ) : (
      <TaskRow
        key={task.id}
        task={task}
        hideProject={hideProject}
        selectable={selectable}
        selected={selected.has(task.id)}
        onSelectedChange={(v) => toggle(task.id, v)}
        aside={renderAside?.(task)}
      />
    ),
  );

  return (
    <div>
      {selectable ? (
        <BulkBar
          allIds={order.map((t) => t.id)}
          selected={selected}
          onSelectAll={(on) => setSelected(on ? new Set(order.map((t) => t.id)) : new Set())}
          onClear={() => setSelected(new Set())}
        />
      ) : null}
      <div className="overflow-hidden rounded-xl border bg-card">
        {sortable ? (
          <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={onDragEnd}>
            <SortableContext items={order.map((t) => t.id)} strategy={verticalListSortingStrategy}>
              {rows}
            </SortableContext>
          </DndContext>
        ) : (
          rows
        )}
      </div>
    </div>
  );
}

function SortableRow(props: React.ComponentProps<typeof TaskRow>) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({ id: props.task.id });
  return (
    <div
      ref={setNodeRef}
      style={{ transform: CSS.Transform.toString(transform), transition }}
      className={isDragging ? "relative z-10 shadow-lg" : undefined}
    >
      <TaskRow {...props} dragHandle={<DragHandle {...attributes} {...listeners} />} />
    </div>
  );
}

function BulkBar({
  allIds,
  selected,
  onSelectAll,
  onClear,
}: {
  allIds: string[];
  selected: Set<string>;
  onSelectAll: (on: boolean) => void;
  onClear: () => void;
}) {
  const app = useAppData();
  const [pending, startTransition] = useTransition();
  const [confirm, setConfirm] = useState(false);
  const ids = useMemo(() => [...selected], [selected]);
  const all = selected.size > 0 && selected.size === allIds.length;

  const run = (patch: Parameters<typeof bulkUpdateTasks>[1]) =>
    startTransition(async () => {
      const r = await bulkUpdateTasks(ids, patch);
      toastResult(r);
      if (r.ok) onClear();
    });

  return (
    <div className="mb-2 flex min-h-9 flex-wrap items-center gap-2 text-sm">
      <label className="flex items-center gap-2 text-muted-foreground">
        <Checkbox
          checked={all}
          indeterminate={selected.size > 0 && !all}
          onCheckedChange={(v) => onSelectAll(Boolean(v))}
          aria-label="Select all tasks"
        />
        {selected.size ? <span className="text-foreground tabular">{selected.size} selected</span> : <span>Select</span>}
      </label>
      {selected.size ? (
        <div className="flex flex-wrap items-center gap-1" role="toolbar" aria-label="Bulk actions">
          <Button size="sm" variant="outline" disabled={pending} onClick={() => run({ status: "done" })}>
            <CheckCheck /> Complete
          </Button>
          <DropdownMenu>
            <DropdownMenuTrigger render={<Button size="sm" variant="outline" disabled={pending} />}>
              <CalendarDays /> Reschedule
            </DropdownMenuTrigger>
            <DropdownMenuContent>
              <DropdownMenuItem onClick={() => run({ dueDate: app.today })}>Today</DropdownMenuItem>
              <DropdownMenuItem onClick={() => run({ dueDate: addDays(app.today, 1) })}>Tomorrow</DropdownMenuItem>
              <DropdownMenuItem onClick={() => run({ dueDate: addDays(app.today, 7) })}>In a week</DropdownMenuItem>
              <DropdownMenuSeparator />
              <DropdownMenuItem onClick={() => run({ dueDate: null })}>Remove due date</DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
          <DropdownMenu>
            <DropdownMenuTrigger render={<Button size="sm" variant="outline" disabled={pending} />}>
              <PriorityGlyph priority="high" /> Priority
            </DropdownMenuTrigger>
            <DropdownMenuContent>
              {PRIORITIES.map((p) => (
                <DropdownMenuItem key={p.value} onClick={() => run({ priority: p.value })}>
                  <PriorityGlyph priority={p.value} /> {p.label}
                </DropdownMenuItem>
              ))}
            </DropdownMenuContent>
          </DropdownMenu>
          <DropdownMenu>
            <DropdownMenuTrigger render={<Button size="sm" variant="outline" disabled={pending} />}>
              <FolderInput /> Move
            </DropdownMenuTrigger>
            <DropdownMenuContent className="max-h-72 overflow-y-auto">
              {app.projects
                .filter((p) => p.status !== "archived")
                .map((p) => (
                  <DropdownMenuItem key={p.id} onClick={() => run({ projectId: p.id })}>
                    <ColorDot color={p.color} /> {p.name}
                  </DropdownMenuItem>
                ))}
              <DropdownMenuSeparator />
              <DropdownMenuItem onClick={() => run({ projectId: null })}>No project</DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
          <Button size="sm" variant="outline" className="text-destructive" disabled={pending} onClick={() => setConfirm(true)}>
            <Trash2 /> Delete
          </Button>
          <Button size="icon-sm" variant="ghost" aria-label="Clear selection" onClick={onClear}>
            <X />
          </Button>
          <ConfirmDialog
            open={confirm}
            onOpenChange={setConfirm}
            title={`Delete ${selected.size} task${selected.size === 1 ? "" : "s"}?`}
            description="They will be permanently deleted with their subtasks and reminders."
            onConfirm={() => deleteTasks(ids)}
            onDone={onClear}
          />
        </div>
      ) : null}
    </div>
  );
}
