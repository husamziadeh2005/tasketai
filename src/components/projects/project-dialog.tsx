"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Controller, useForm, type Resolver } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { Loader2 } from "lucide-react";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Field, NativeSelect } from "@/components/shared/form-field";
import { ColorPicker, IconPicker } from "@/components/shared/pickers";
import { saveProject } from "@/app/actions/organize";
import { projectSchema } from "@/lib/validation/schemas";
import { toastResult } from "@/lib/toast";
import type { ColorToken, ProjectRow, ProjectStatus } from "@/types/database";

interface ProjectFormValues {
  name: string;
  description: string;
  color: ColorToken;
  icon: string;
  status: ProjectStatus;
  startDate: string;
  deadline: string;
  notes: string;
}

export function ProjectDialog({
  project,
  open,
  onOpenChange,
  navigateOnCreate = true,
}: {
  project?: ProjectRow;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  navigateOnCreate?: boolean;
}) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [formError, setFormError] = useState<string | null>(null);
  const form = useForm<ProjectFormValues>({
    resolver: zodResolver(projectSchema) as unknown as Resolver<ProjectFormValues>,
    defaultValues: {
      name: project?.name ?? "",
      description: project?.description ?? "",
      color: project?.color ?? "teal",
      icon: project?.icon ?? "folder",
      status: project?.status ?? "active",
      startDate: project?.start_date ?? "",
      deadline: project?.deadline ?? "",
      notes: project?.notes ?? "",
    },
  });
  const { register, handleSubmit, control, formState, setError, watch } = form;
  const errors = formState.errors;

  const onSubmit = handleSubmit((values) =>
    startTransition(async () => {
      setFormError(null);
      const r = await saveProject(project?.id ?? null, values);
      if (!r.ok) {
        setFormError(r.error);
        for (const [k, m] of Object.entries(r.fieldErrors ?? {})) setError(k as keyof ProjectFormValues, { message: m });
        return;
      }
      toastResult(r);
      onOpenChange(false);
      if (!project && navigateOnCreate && r.data) router.push(`/projects/${r.data.id}`);
    }),
  );

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[92dvh] overflow-y-auto sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>{project ? "Edit project" : "New project"}</DialogTitle>
          <DialogDescription>Projects group related tasks and notes, and track progress towards a deadline.</DialogDescription>
        </DialogHeader>
        <form onSubmit={onSubmit} className="grid gap-4" noValidate>
          {formError ? (
            <p role="alert" className="rounded-lg bg-destructive/10 px-3 py-2 text-sm text-destructive">
              {formError}
            </p>
          ) : null}
          <Field id="p-name" label="Name" error={errors.name?.message}>
            <Input id="p-name" autoFocus maxLength={80} aria-invalid={Boolean(errors.name)} {...register("name")} />
          </Field>
          <Field id="p-desc" label="Description" error={errors.description?.message}>
            <Textarea id="p-desc" rows={2} maxLength={2000} {...register("description")} />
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
          <div className="grid gap-4 sm:grid-cols-3">
            <Field id="p-status" label="Status">
              <NativeSelect id="p-status" {...register("status")}>
                <option value="active">Active</option>
                <option value="on_hold">On hold</option>
                <option value="completed">Completed</option>
                <option value="archived">Archived</option>
              </NativeSelect>
            </Field>
            <Field id="p-start" label="Start date" error={errors.startDate?.message}>
              <Input id="p-start" type="date" {...register("startDate")} />
            </Field>
            <Field id="p-deadline" label="Deadline" error={errors.deadline?.message}>
              <Input id="p-deadline" type="date" aria-invalid={Boolean(errors.deadline)} {...register("deadline")} />
            </Field>
          </div>
          <Field id="p-notes" label="Notes" error={errors.notes?.message}>
            <Textarea id="p-notes" rows={4} maxLength={20000} placeholder="Scope, links, decisions…" {...register("notes")} />
          </Field>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
              Cancel
            </Button>
            <Button type="submit" disabled={pending}>
              {pending ? <Loader2 className="animate-spin" aria-hidden /> : null}
              {project ? "Save project" : "Create project"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
