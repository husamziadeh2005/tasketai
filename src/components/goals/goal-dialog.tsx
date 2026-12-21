"use client";

import { useMemo, useState, useTransition } from "react";
import { Controller, useForm, type Resolver } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { Loader2, Search } from "lucide-react";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Checkbox } from "@/components/ui/checkbox";
import { Field, NativeSelect } from "@/components/shared/form-field";
import { saveGoal } from "@/app/actions/planning";
import { goalSchema } from "@/lib/validation/schemas";
import { toastResult } from "@/lib/toast";
import { formatDate } from "@/lib/domain/dates";
import type { GoalHorizon, GoalProgressMode, GoalRow, GoalStatus } from "@/types/database";

export interface GoalTaskOption {
  id: string;
  title: string;
  status: string;
  due_date: string | null;
}

interface GoalFormValues {
  title: string;
  description: string;
  horizon: GoalHorizon;
  targetDate: string;
  status: GoalStatus;
  progressMode: GoalProgressMode;
  manualProgress: number;
  taskIds: string[];
}

export const HORIZONS: { value: GoalHorizon; label: string; hint: string }[] = [
  { value: "daily", label: "Daily", hint: "Something to finish today" },
  { value: "weekly", label: "Weekly", hint: "An outcome for this week" },
  { value: "monthly", label: "Monthly", hint: "A milestone for this month" },
  { value: "long_term", label: "Long-term", hint: "A bigger ambition" },
];

export function GoalDialog({
  goal,
  linkedIds = [],
  taskOptions,
  open,
  onOpenChange,
  defaultHorizon = "weekly",
}: {
  goal?: GoalRow;
  linkedIds?: string[];
  taskOptions: GoalTaskOption[];
  open: boolean;
  onOpenChange: (open: boolean) => void;
  defaultHorizon?: GoalHorizon;
}) {
  const [pending, startTransition] = useTransition();
  const [formError, setFormError] = useState<string | null>(null);
  const [q, setQ] = useState("");
  const form = useForm<GoalFormValues>({
    resolver: zodResolver(goalSchema) as unknown as Resolver<GoalFormValues>,
    defaultValues: {
      title: goal?.title ?? "",
      description: goal?.description ?? "",
      horizon: goal?.horizon ?? defaultHorizon,
      targetDate: goal?.target_date ?? "",
      status: goal?.status ?? "active",
      progressMode: goal?.progress_mode ?? "tasks",
      manualProgress: goal?.manual_progress ?? 0,
      taskIds: linkedIds,
    },
  });
  const { register, handleSubmit, control, formState, watch, setError } = form;
  const errors = formState.errors;
  const mode = watch("progressMode");
  const selected = watch("taskIds");

  const options = useMemo(() => {
    const needle = q.trim().toLowerCase();
    const list = needle ? taskOptions.filter((t) => t.title.toLowerCase().includes(needle)) : taskOptions;
    // Linked tasks first, then the rest.
    return [...list].sort((a, b) => Number(selected.includes(b.id)) - Number(selected.includes(a.id))).slice(0, 80);
  }, [q, taskOptions, selected]);

  const onSubmit = handleSubmit((values) =>
    startTransition(async () => {
      setFormError(null);
      const r = await saveGoal(goal?.id ?? null, { ...values, manualProgress: Number(values.manualProgress) });
      if (!r.ok) {
        setFormError(r.error);
        for (const [k, m] of Object.entries(r.fieldErrors ?? {})) setError(k as keyof GoalFormValues, { message: m });
        return;
      }
      toastResult(r);
      onOpenChange(false);
    }),
  );

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[92dvh] overflow-y-auto sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>{goal ? "Edit goal" : "New goal"}</DialogTitle>
          <DialogDescription>Link tasks to measure progress automatically, or track it yourself.</DialogDescription>
        </DialogHeader>
        <form onSubmit={onSubmit} className="grid gap-4" noValidate>
          {formError ? (
            <p role="alert" className="rounded-lg bg-destructive/10 px-3 py-2 text-sm text-destructive">
              {formError}
            </p>
          ) : null}
          <Field id="g-title" label="Goal" error={errors.title?.message}>
            <Input
              id="g-title"
              autoFocus
              maxLength={120}
              placeholder="e.g. Pass the AWS Cloud Practitioner exam"
              aria-invalid={Boolean(errors.title)}
              {...register("title")}
            />
          </Field>
          <Field id="g-desc" label="Why it matters" error={errors.description?.message}>
            <Textarea id="g-desc" rows={2} maxLength={2000} {...register("description")} />
          </Field>
          <div className="grid gap-4 sm:grid-cols-3">
            <Field id="g-horizon" label="Horizon">
              <NativeSelect id="g-horizon" {...register("horizon")}>
                {HORIZONS.map((h) => (
                  <option key={h.value} value={h.value}>
                    {h.label}
                  </option>
                ))}
              </NativeSelect>
            </Field>
            <Field id="g-target" label="Target date" error={errors.targetDate?.message}>
              <Input id="g-target" type="date" {...register("targetDate")} />
            </Field>
            <Field id="g-status" label="Status">
              <NativeSelect id="g-status" {...register("status")}>
                <option value="active">Active</option>
                <option value="completed">Achieved</option>
                <option value="abandoned">Dropped</option>
              </NativeSelect>
            </Field>
          </div>
          <fieldset className="grid gap-2">
            <legend className="mb-1.5 text-sm font-medium">Progress</legend>
            <label className="flex items-center gap-2 text-sm">
              <input type="radio" value="tasks" {...register("progressMode")} className="accent-[var(--primary)]" /> From linked tasks
            </label>
            <label className="flex items-center gap-2 text-sm">
              <input type="radio" value="manual" {...register("progressMode")} className="accent-[var(--primary)]" /> I&apos;ll set it myself
            </label>
            {mode === "manual" ? (
              <div className="flex items-center gap-3 pt-1">
                <input
                  type="range"
                  min={0}
                  max={100}
                  step={5}
                  aria-label="Progress percent"
                  className="flex-1 accent-[var(--primary)]"
                  {...register("manualProgress", { valueAsNumber: true })}
                />
                <span className="w-10 text-right text-sm font-medium tabular">{watch("manualProgress")}%</span>
              </div>
            ) : null}
          </fieldset>

          <div className="grid gap-2">
            <p className="text-sm font-medium">
              Linked tasks <span className="font-normal text-muted-foreground tabular">{selected.length}</span>
            </p>
            <div className="relative">
              <Search className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden />
              <Input
                value={q}
                onChange={(e) => setQ(e.target.value)}
                placeholder="Find a task"
                aria-label="Find a task to link"
                className="h-8 pl-8"
              />
            </div>
            <Controller
              control={control}
              name="taskIds"
              render={({ field }) => (
                <ul className="max-h-52 overflow-y-auto rounded-lg border">
                  {options.length === 0 ? <li className="px-3 py-4 text-center text-sm text-muted-foreground">No matching tasks</li> : null}
                  {options.map((t) => {
                    const checked = field.value.includes(t.id);
                    return (
                      <li key={t.id} className="border-b last:border-b-0">
                        <label className="flex cursor-pointer items-center gap-2.5 px-3 py-2 text-sm hover:bg-muted/50">
                          <Checkbox
                            checked={checked}
                            onCheckedChange={(v) => field.onChange(v ? [...field.value, t.id] : field.value.filter((x) => x !== t.id))}
                          />
                          <span
                            className={t.status === "done" ? "min-w-0 flex-1 truncate text-muted-foreground line-through" : "min-w-0 flex-1 truncate"}
                          >
                            {t.title}
                          </span>
                          {t.due_date ? <span className="shrink-0 text-xs text-muted-foreground">{formatDate(t.due_date)}</span> : null}
                        </label>
                      </li>
                    );
                  })}
                </ul>
              )}
            />
          </div>

          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
              Cancel
            </Button>
            <Button type="submit" disabled={pending}>
              {pending ? <Loader2 className="animate-spin" aria-hidden /> : null}
              {goal ? "Save goal" : "Create goal"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
