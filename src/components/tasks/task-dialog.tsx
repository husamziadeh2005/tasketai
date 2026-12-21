"use client";

import { useEffect, useState, useTransition } from "react";
import { useFieldArray, useForm, type Resolver } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { BellPlus, Copy, Loader2, Plus, Trash2, X } from "lucide-react";
import { toast } from "sonner";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Checkbox } from "@/components/ui/checkbox";
import { Skeleton } from "@/components/ui/skeleton";
import { Field, NativeSelect } from "@/components/shared/form-field";
import { ConfirmDialog } from "@/components/shared/confirm-dialog";
import { ColorDot } from "@/components/shared/visual";
import { useAppData } from "@/components/app-context";
import { deleteTasks, duplicateTask, fetchTaskDetail, saveTask } from "@/app/actions/tasks";
import { taskSchema } from "@/lib/validation/schemas";
import { PRIORITIES, RECURRENCES, STATUSES, nextOccurrence } from "@/lib/domain/tasks";
import { addDays, dateOfInstant, formatDate, formatMinutes, minutesToHHMM, timeOfInstant } from "@/lib/domain/dates";
import { cn } from "@/lib/utils";
import type { Priority, Recurrence, TaskStatus } from "@/types/database";

type TaskDetail = NonNullable<Awaited<ReturnType<typeof fetchTaskDetail>>>;

export interface TaskDefaults {
  title?: string;
  dueDate?: string;
  projectId?: string;
  categoryId?: string;
  priority?: Priority;
  scheduledDate?: string;
  scheduledTime?: string;
  goalIds?: string[];
}

export interface TaskFormValues {
  title: string;
  description: string;
  notes: string;
  priority: Priority;
  status: TaskStatus;
  dueDate: string;
  dueTime: string;
  startDate: string;
  scheduledDate: string;
  scheduledTime: string;
  estimatedMinutes: string | number;
  actualMinutes: string | number;
  categoryId: string;
  projectId: string;
  recurrence: string;
  recurrenceInterval: string | number;
  recurrenceUntil: string;
  tagIds: string[];
  goalIds: string[];
  subtasks: { id?: string; title: string; done: boolean }[];
  reminders: { id?: string; date: string; time: string }[];
}

function initialValues(detail: TaskDetail | null, defaults: TaskDefaults, timezone: string): TaskFormValues {
  if (detail) {
    const t = detail.task;
    return {
      title: t.title,
      description: t.description ?? "",
      notes: t.notes ?? "",
      priority: t.priority,
      status: t.status,
      dueDate: t.due_date ?? "",
      dueTime: t.due_time?.slice(0, 5) ?? "",
      startDate: t.start_date ?? "",
      scheduledDate: t.scheduled_date ?? "",
      scheduledTime: t.scheduled_time ?? "",
      estimatedMinutes: t.estimated_minutes ?? "",
      actualMinutes: t.actual_minutes ?? "",
      categoryId: t.category_id ?? "",
      projectId: t.project_id ?? "",
      recurrence: t.recurrence ?? "",
      recurrenceInterval: t.recurrence_interval,
      recurrenceUntil: t.recurrence_until ?? "",
      tagIds: t.tag_ids,
      goalIds: t.goal_ids,
      subtasks: detail.subtasks.map((s) => ({ id: s.id, title: s.title, done: s.done })),
      reminders: detail.reminders
        .filter((r) => !r.sent_at)
        .map((r) => ({ id: r.id, date: dateOfInstant(r.remind_at, timezone), time: timeOfInstant(r.remind_at, timezone) })),
    };
  }
  return {
    title: defaults.title ?? "",
    description: "",
    notes: "",
    priority: defaults.priority ?? "medium",
    status: "todo",
    dueDate: defaults.dueDate ?? "",
    dueTime: "",
    startDate: "",
    scheduledDate: defaults.scheduledDate ?? "",
    scheduledTime: defaults.scheduledTime ?? "",
    estimatedMinutes: "",
    actualMinutes: "",
    categoryId: defaults.categoryId ?? "",
    projectId: defaults.projectId ?? "",
    recurrence: "",
    recurrenceInterval: 1,
    recurrenceUntil: "",
    tagIds: [],
    goalIds: defaults.goalIds ?? [],
    subtasks: [],
    reminders: [],
  };
}

export function TaskDialog({ taskId, defaults = {}, onClose }: { taskId: string | null; defaults?: TaskDefaults; onClose: () => void }) {
  const [detail, setDetail] = useState<TaskDetail | null | undefined>(taskId ? undefined : null);

  useEffect(() => {
    if (!taskId) return;
    let alive = true;
    fetchTaskDetail(taskId)
      .then((d) => alive && setDetail(d))
      .catch(() => alive && setDetail(null));
    return () => {
      alive = false;
    };
  }, [taskId]);

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-h-[92dvh] gap-0 overflow-hidden p-0 sm:max-w-4xl">
        {taskId && detail === undefined ? (
          <div className="space-y-4 p-6" aria-busy>
            <DialogTitle className="sr-only">Loading task</DialogTitle>
            <Skeleton className="h-8 w-2/3" />
            <Skeleton className="h-20 w-full" />
            <div className="grid grid-cols-2 gap-3">
              {Array.from({ length: 6 }, (_, i) => (
                <Skeleton key={i} className="h-9" />
              ))}
            </div>
          </div>
        ) : taskId && detail === null ? (
          <div className="space-y-2 p-6">
            <DialogTitle>Task not found</DialogTitle>
            <DialogDescription>It may have been deleted. Close this window to continue.</DialogDescription>
          </div>
        ) : (
          <TaskForm taskId={taskId} detail={detail ?? null} defaults={defaults} onClose={onClose} />
        )}
      </DialogContent>
    </Dialog>
  );
}

function TaskForm({
  taskId,
  detail,
  defaults,
  onClose,
}: {
  taskId: string | null;
  detail: TaskDetail | null;
  defaults: TaskDefaults;
  onClose: () => void;
}) {
  const app = useAppData();
  const [pending, startTransition] = useTransition();
  const form = useForm<TaskFormValues>({
    resolver: zodResolver(taskSchema) as unknown as Resolver<TaskFormValues>,
    defaultValues: initialValues(detail, defaults, app.timezone),
  });
  const { register, handleSubmit, watch, setValue, formState, setError, control } = form;
  const subtasks = useFieldArray({ control, name: "subtasks" });
  const reminders = useFieldArray({ control, name: "reminders" });
  const [newSubtask, setNewSubtask] = useState("");
  const errors = formState.errors;

  const recurrence = watch("recurrence") as Recurrence | "";
  const dueDate = watch("dueDate");
  const interval = Number(watch("recurrenceInterval")) || 1;
  const tagIds = watch("tagIds");
  const goalIds = watch("goalIds");

  const onSubmit = handleSubmit((values) => {
    startTransition(async () => {
      const result = await saveTask(taskId, values);
      if (result.ok) {
        toast.success(result.message);
        onClose();
      } else {
        toast.error(result.error);
        for (const [field, message] of Object.entries(result.fieldErrors ?? {})) {
          setError(field as keyof TaskFormValues, { message });
        }
      }
    });
  });

  const toggleIn = (field: "tagIds" | "goalIds", id: string) => {
    const current = field === "tagIds" ? tagIds : goalIds;
    setValue(field, current.includes(id) ? current.filter((x) => x !== id) : [...current, id], { shouldDirty: true });
  };

  const addSubtask = () => {
    const title = newSubtask.trim();
    if (!title) return;
    subtasks.append({ title, done: false }, { shouldFocus: false });
    setNewSubtask("");
  };

  const addReminder = () => {
    const date = dueDate || app.today;
    const time = date === app.today ? minutesToHHMM(Math.min(23 * 60 + 30, app.nowMinutes + 60)) : "09:00";
    reminders.append({ date, time });
  };

  const nextPreview = recurrence && dueDate ? nextOccurrence(dueDate, recurrence, interval, undefined, app.prefs.work_days) : null;
  const activeProjects = app.projects.filter((p) => p.status !== "archived" || p.id === watch("projectId"));
  const activeGoals = app.goals.filter((g) => g.status === "active" || goalIds.includes(g.id));
  const doneCount = watch("subtasks").filter((s) => s.done).length;

  return (
    <form
      onSubmit={onSubmit}
      onKeyDown={(e) => {
        if ((e.metaKey || e.ctrlKey) && e.key === "Enter") {
          e.preventDefault();
          void onSubmit();
        }
      }}
      className="flex max-h-[92dvh] flex-col"
      noValidate
    >
      <DialogHeader className="border-b px-5 pt-4 pb-3">
        <DialogTitle className="text-base">{taskId ? "Edit task" : "New task"}</DialogTitle>
        <DialogDescription className="sr-only">Task details. Press Ctrl+Enter to save.</DialogDescription>
      </DialogHeader>

      <div className="grid flex-1 overflow-y-auto md:grid-cols-[1fr_20rem]">
        {/* Main column */}
        <div className="space-y-5 p-5">
          <div className="space-y-1.5">
            <label htmlFor="task-title" className="sr-only">
              Title
            </label>
            <Input
              id="task-title"
              autoFocus={!taskId}
              placeholder="What needs to be done?"
              className="h-11 border-0 px-0 font-heading text-xl font-semibold shadow-none focus-visible:ring-0 dark:bg-transparent"
              aria-invalid={Boolean(errors.title)}
              {...register("title")}
            />
            {errors.title ? (
              <p role="alert" className="text-xs text-destructive">
                {errors.title.message}
              </p>
            ) : null}
            <Textarea
              aria-label="Description"
              placeholder="Add a description"
              rows={3}
              className="resize-none border-0 px-0 shadow-none focus-visible:ring-0 dark:bg-transparent"
              {...register("description")}
            />
          </div>

          <section aria-labelledby="subtasks-label" className="space-y-2">
            <div className="flex items-center justify-between">
              <h3 id="subtasks-label" className="font-sans text-sm font-medium">
                Subtasks
              </h3>
              {subtasks.fields.length ? (
                <span className="text-xs text-muted-foreground tabular">
                  {doneCount}/{subtasks.fields.length}
                </span>
              ) : null}
            </div>
            <ul className="space-y-1">
              {subtasks.fields.map((field, index) => (
                <li key={field.id} className="group flex items-center gap-2 rounded-md px-1 py-0.5 hover:bg-muted/60">
                  <Checkbox
                    checked={watch(`subtasks.${index}.done`)}
                    onCheckedChange={(v) => setValue(`subtasks.${index}.done`, Boolean(v), { shouldDirty: true })}
                    aria-label="Done"
                  />
                  <Input
                    aria-label={`Subtask ${index + 1}`}
                    className={cn(
                      "h-8 border-0 px-1 shadow-none focus-visible:ring-1 dark:bg-transparent",
                      watch(`subtasks.${index}.done`) && "text-muted-foreground line-through",
                    )}
                    {...register(`subtasks.${index}.title`)}
                  />
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon-xs"
                    aria-label="Remove subtask"
                    className="opacity-60 group-hover:opacity-100"
                    onClick={() => subtasks.remove(index)}
                  >
                    <X />
                  </Button>
                </li>
              ))}
            </ul>
            <div className="flex gap-2">
              <Input
                aria-label="New subtask"
                placeholder="Add a subtask and press Enter"
                value={newSubtask}
                onChange={(e) => setNewSubtask(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter") {
                    e.preventDefault();
                    addSubtask();
                  }
                }}
              />
              <Button type="button" variant="outline" size="icon" aria-label="Add subtask" onClick={addSubtask}>
                <Plus />
              </Button>
            </div>
            {errors.subtasks ? (
              <p role="alert" className="text-xs text-destructive">
                Each subtask needs a title.
              </p>
            ) : null}
          </section>

          <Field id="task-notes" label="Notes" error={errors.notes?.message}>
            <Textarea id="task-notes" rows={4} placeholder="Links, context, anything useful later" {...register("notes")} />
          </Field>

          {detail ? (
            <dl className="grid grid-cols-2 gap-x-4 gap-y-1 border-t pt-4 text-xs text-muted-foreground sm:grid-cols-4">
              <div>
                <dt>Created</dt>
                <dd className="text-foreground">{formatDate(dateOfInstant(detail.task.created_at, app.timezone), app.today)}</dd>
              </div>
              <div>
                <dt>Updated</dt>
                <dd className="text-foreground">{formatDate(dateOfInstant(detail.task.updated_at, app.timezone), app.today)}</dd>
              </div>
              <div>
                <dt>Focus time</dt>
                <dd className="text-foreground">{formatMinutes(Math.round(detail.focusSeconds / 60))}</dd>
              </div>
              {detail.task.completed_at ? (
                <div>
                  <dt>Completed</dt>
                  <dd className="text-foreground">{formatDate(dateOfInstant(detail.task.completed_at, app.timezone), app.today)}</dd>
                </div>
              ) : null}
              {detail.notes.length ? (
                <div className="col-span-full">
                  <dt>Linked notes</dt>
                  <dd className="text-foreground">{detail.notes.map((n) => n.title || n.content.slice(0, 40)).join(", ")}</dd>
                </div>
              ) : null}
            </dl>
          ) : null}
        </div>

        {/* Properties column */}
        <aside className="space-y-3 border-t bg-muted/30 p-5 md:border-t-0 md:border-l">
          <div className="grid grid-cols-2 gap-3 md:grid-cols-1">
            <Field id="task-status" label="Status">
              <NativeSelect id="task-status" {...register("status")}>
                {STATUSES.map((s) => (
                  <option key={s.value} value={s.value}>
                    {s.label}
                  </option>
                ))}
              </NativeSelect>
            </Field>
            <Field id="task-priority" label="Priority">
              <NativeSelect id="task-priority" {...register("priority")}>
                {PRIORITIES.map((p) => (
                  <option key={p.value} value={p.value}>
                    {p.label}
                  </option>
                ))}
              </NativeSelect>
            </Field>
          </div>

          <div className="grid grid-cols-[1fr_7.75rem] gap-2">
            <Field id="task-due" label="Due date" error={errors.dueDate?.message}>
              <Input id="task-due" type="date" {...register("dueDate")} />
            </Field>
            <Field id="task-due-time" label="Time" error={errors.dueTime?.message}>
              <Input id="task-due-time" type="time" {...register("dueTime")} />
            </Field>
          </div>
          <div className="flex flex-wrap gap-1">
            {[
              { label: "Today", date: app.today },
              { label: "Tomorrow", date: addDays(app.today, 1) },
              { label: "Next week", date: addDays(app.today, 7) },
            ].map((q) => (
              <Button key={q.label} type="button" variant="outline" size="xs" onClick={() => setValue("dueDate", q.date, { shouldDirty: true })}>
                {q.label}
              </Button>
            ))}
            {dueDate ? (
              <Button
                type="button"
                variant="ghost"
                size="xs"
                onClick={() => {
                  setValue("dueDate", "");
                  setValue("dueTime", "");
                  setValue("recurrence", "");
                }}
              >
                Clear
              </Button>
            ) : null}
          </div>

          <Field id="task-project" label="Project">
            <NativeSelect id="task-project" {...register("projectId")}>
              <option value="">No project</option>
              {activeProjects.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </NativeSelect>
          </Field>
          <Field id="task-category" label="Category">
            <NativeSelect id="task-category" {...register("categoryId")}>
              <option value="">No category</option>
              {app.categories.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </NativeSelect>
          </Field>

          <div className="grid grid-cols-2 gap-2">
            <Field id="task-est" label="Estimate (min)" error={errors.estimatedMinutes?.message}>
              <Input id="task-est" type="number" inputMode="numeric" min={1} max={1440} placeholder="30" {...register("estimatedMinutes")} />
            </Field>
            <Field id="task-actual" label="Actual (min)" error={errors.actualMinutes?.message}>
              <Input id="task-actual" type="number" inputMode="numeric" min={0} placeholder="—" {...register("actualMinutes")} />
            </Field>
          </div>

          <fieldset className="space-y-2">
            <legend className="text-sm font-medium">Time block</legend>
            <div className="grid grid-cols-[1fr_7.75rem] gap-2">
              <Input aria-label="Block date" type="date" {...register("scheduledDate")} aria-invalid={Boolean(errors.scheduledDate)} />
              <Input aria-label="Block start time" type="time" {...register("scheduledTime")} aria-invalid={Boolean(errors.scheduledTime)} />
            </div>
            {errors.scheduledDate || errors.scheduledTime ? (
              <p role="alert" className="text-xs text-destructive">
                {errors.scheduledDate?.message ?? errors.scheduledTime?.message}
              </p>
            ) : (
              <p className="text-xs text-muted-foreground">Shows on the calendar for the length of the estimate.</p>
            )}
          </fieldset>

          <Field id="task-start" label="Start date" error={errors.startDate?.message}>
            <Input id="task-start" type="date" {...register("startDate")} />
          </Field>

          <fieldset className="space-y-2">
            <legend className="text-sm font-medium">Repeat</legend>
            <NativeSelect aria-label="Repeat" {...register("recurrence")}>
              <option value="">Does not repeat</option>
              {RECURRENCES.map((r) => (
                <option key={r.value} value={r.value}>
                  {r.label}
                </option>
              ))}
            </NativeSelect>
            {recurrence ? (
              <>
                {recurrence !== "workdays" ? (
                  <div className="flex items-center gap-2 text-sm">
                    <span className="text-muted-foreground">Every</span>
                    <Input aria-label="Repeat interval" type="number" min={1} max={365} className="w-16" {...register("recurrenceInterval")} />
                    <span className="text-muted-foreground">{RECURRENCES.find((r) => r.value === recurrence)?.unit}(s)</span>
                  </div>
                ) : null}
                <Field id="task-until" label="Ends on (optional)" error={errors.recurrenceUntil?.message}>
                  <Input id="task-until" type="date" {...register("recurrenceUntil")} />
                </Field>
                <p className="text-xs text-muted-foreground">
                  {nextPreview
                    ? `When completed, the next one is created for ${formatDate(nextPreview, app.today)}.`
                    : "Set a due date to start the series."}
                </p>
              </>
            ) : null}
          </fieldset>

          <fieldset className="space-y-2">
            <legend className="text-sm font-medium">Reminders</legend>
            {reminders.fields.map((field, index) => (
              <div key={field.id} className="grid grid-cols-[1fr_5.75rem_auto] gap-1.5">
                <Input aria-label="Reminder date" type="date" {...register(`reminders.${index}.date`)} />
                <Input aria-label="Reminder time" type="time" {...register(`reminders.${index}.time`)} />
                <Button type="button" variant="ghost" size="icon-sm" aria-label="Remove reminder" onClick={() => reminders.remove(index)}>
                  <X />
                </Button>
              </div>
            ))}
            {reminders.fields.length < 5 ? (
              <Button type="button" variant="outline" size="sm" onClick={addReminder}>
                <BellPlus /> Add reminder
              </Button>
            ) : null}
            {errors.reminders ? (
              <p role="alert" className="text-xs text-destructive">
                Check the reminder dates and times.
              </p>
            ) : null}
          </fieldset>

          {app.tags.length ? (
            <fieldset className="space-y-2">
              <legend className="text-sm font-medium">Tags</legend>
              <div className="flex flex-wrap gap-1.5">
                {app.tags.map((tag) => {
                  const on = tagIds.includes(tag.id);
                  return (
                    <button
                      key={tag.id}
                      type="button"
                      aria-pressed={on}
                      onClick={() => toggleIn("tagIds", tag.id)}
                      className={cn(
                        "inline-flex items-center gap-1.5 rounded-full border px-2 py-0.5 text-xs transition-colors focus-visible:ring-2 focus-visible:ring-ring/50 focus-visible:outline-none",
                        on ? "border-primary bg-primary/10 text-foreground" : "text-muted-foreground hover:text-foreground",
                      )}
                    >
                      <ColorDot color={tag.color} className="size-1.5" />
                      {tag.name}
                    </button>
                  );
                })}
              </div>
            </fieldset>
          ) : null}

          {activeGoals.length ? (
            <fieldset className="space-y-2">
              <legend className="text-sm font-medium">Contributes to goals</legend>
              <div className="space-y-1">
                {activeGoals.map((g) => (
                  <label key={g.id} className="flex cursor-pointer items-center gap-2 text-sm">
                    <Checkbox checked={goalIds.includes(g.id)} onCheckedChange={() => toggleIn("goalIds", g.id)} />
                    <span className="truncate">{g.title}</span>
                  </label>
                ))}
              </div>
            </fieldset>
          ) : null}
        </aside>
      </div>

      <footer className="flex items-center gap-2 border-t bg-card px-5 py-3">
        {taskId ? (
          <>
            <ConfirmDialog
              title="Delete this task?"
              description="The task, its subtasks and reminders will be permanently deleted."
              onConfirm={() => deleteTasks([taskId])}
              onDone={onClose}
              trigger={(open) => (
                <Button type="button" variant="ghost" size="sm" className="text-destructive" onClick={open}>
                  <Trash2 /> <span className="max-sm:sr-only">Delete</span>
                </Button>
              )}
            />
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={() =>
                startTransition(async () => {
                  const r = await duplicateTask(taskId);
                  if (r.ok) {
                    toast.success(r.message);
                    onClose();
                  } else toast.error(r.error);
                })
              }
            >
              <Copy /> <span className="max-sm:sr-only">Duplicate</span>
            </Button>
          </>
        ) : null}
        <div className="ml-auto flex items-center gap-2">
          <span className="hidden text-xs text-muted-foreground lg:inline">Ctrl+Enter to save</span>
          <Button type="button" variant="outline" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" disabled={pending}>
            {pending ? <Loader2 className="animate-spin" /> : null}
            {taskId ? "Save task" : "Create task"}
          </Button>
        </div>
      </footer>
    </form>
  );
}
