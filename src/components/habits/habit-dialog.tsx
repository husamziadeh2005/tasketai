"use client";

import { useState, useTransition } from "react";
import { Controller, useForm, type Resolver } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { Loader2 } from "lucide-react";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Field } from "@/components/shared/form-field";
import { ColorPicker, IconPicker } from "@/components/shared/pickers";
import { saveHabit } from "@/app/actions/planning";
import { habitSchema } from "@/lib/validation/schemas";
import { WEEKDAY_SHORT } from "@/lib/domain/habits";
import { toastResult } from "@/lib/toast";
import { cn } from "@/lib/utils";
import type { ColorToken, HabitRow } from "@/types/database";

interface HabitFormValues {
  name: string;
  description: string;
  color: ColorToken;
  icon: string;
  daysOfWeek: number[];
  reminderTime: string;
}

export function DaysPicker({ value, onChange, weekStartsOn = 0 }: { value: number[]; onChange: (days: number[]) => void; weekStartsOn?: number }) {
  const order = Array.from({ length: 7 }, (_, i) => (i + weekStartsOn) % 7);
  return (
    <div role="group" aria-label="Days" className="flex flex-wrap gap-1">
      {order.map((d) => {
        const on = value.includes(d);
        return (
          <button
            key={d}
            type="button"
            aria-pressed={on}
            onClick={() => onChange(on ? value.filter((x) => x !== d) : [...value, d].sort())}
            className={cn(
              "h-8 w-11 rounded-md border text-xs font-medium focus-visible:ring-2 focus-visible:ring-ring/50 focus-visible:outline-none",
              on ? "border-primary bg-primary text-primary-foreground" : "bg-card text-muted-foreground hover:bg-muted",
            )}
          >
            {WEEKDAY_SHORT[d]}
          </button>
        );
      })}
    </div>
  );
}

export function HabitDialog({
  habit,
  open,
  onOpenChange,
  weekStartsOn,
}: {
  habit?: HabitRow;
  open: boolean;
  onOpenChange: (o: boolean) => void;
  weekStartsOn: number;
}) {
  const [pending, startTransition] = useTransition();
  const [formError, setFormError] = useState<string | null>(null);
  const { register, handleSubmit, control, formState, watch, setError } = useForm<HabitFormValues>({
    resolver: zodResolver(habitSchema) as unknown as Resolver<HabitFormValues>,
    defaultValues: {
      name: habit?.name ?? "",
      description: habit?.description ?? "",
      color: habit?.color ?? "green",
      icon: habit?.icon ?? "repeat",
      daysOfWeek: habit?.days_of_week ?? [0, 1, 2, 3, 4, 5, 6],
      reminderTime: habit?.reminder_time?.slice(0, 5) ?? "",
    },
  });
  const errors = formState.errors;

  const onSubmit = handleSubmit((values) =>
    startTransition(async () => {
      setFormError(null);
      const r = await saveHabit(habit?.id ?? null, values);
      if (!r.ok) {
        setFormError(r.error);
        for (const [k, m] of Object.entries(r.fieldErrors ?? {})) setError(k as keyof HabitFormValues, { message: m });
        return;
      }
      toastResult(r);
      onOpenChange(false);
    }),
  );

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[92dvh] overflow-y-auto sm:max-w-md">
        <DialogHeader>
          <DialogTitle>{habit ? "Edit habit" : "New habit"}</DialogTitle>
          <DialogDescription>Choose the days it applies to. Missing an unscheduled day never breaks a streak.</DialogDescription>
        </DialogHeader>
        <form onSubmit={onSubmit} className="grid gap-4" noValidate>
          {formError ? (
            <p role="alert" className="rounded-lg bg-destructive/10 px-3 py-2 text-sm text-destructive">
              {formError}
            </p>
          ) : null}
          <Field id="h-name" label="Habit" error={errors.name?.message}>
            <Input
              id="h-name"
              autoFocus
              maxLength={60}
              placeholder="e.g. Solve one LeetCode problem"
              aria-invalid={Boolean(errors.name)}
              {...register("name")}
            />
          </Field>
          <Field id="h-desc" label="Details (optional)" error={errors.description?.message}>
            <Input id="h-desc" maxLength={500} {...register("description")} />
          </Field>
          <div className="grid gap-1.5">
            <span className="text-sm font-medium">Days</span>
            <Controller
              control={control}
              name="daysOfWeek"
              render={({ field }) => <DaysPicker value={field.value} onChange={field.onChange} weekStartsOn={weekStartsOn} />}
            />
            {errors.daysOfWeek ? <p className="text-xs text-destructive">{errors.daysOfWeek.message}</p> : null}
          </div>
          <Field
            id="h-reminder"
            label="Reminder (optional)"
            hint="You'll get a notification at this time on scheduled days if it isn't done yet."
            error={errors.reminderTime?.message}
          >
            <Input id="h-reminder" type="time" className="w-36" {...register("reminderTime")} />
          </Field>
          <div className="grid gap-1.5">
            <span className="text-sm font-medium">Colour</span>
            <Controller control={control} name="color" render={({ field }) => <ColorPicker value={field.value} onChange={field.onChange} />} />
          </div>
          <div className="grid gap-1.5">
            <span className="text-sm font-medium">Icon</span>
            <Controller
              control={control}
              name="icon"
              render={({ field }) => <IconPicker value={field.value} onChange={field.onChange} color={watch("color")} />}
            />
          </div>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
              Cancel
            </Button>
            <Button type="submit" disabled={pending}>
              {pending ? <Loader2 className="animate-spin" aria-hidden /> : null}
              {habit ? "Save habit" : "Create habit"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
