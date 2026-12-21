"use client";

import { useState, useSyncExternalStore, useTransition } from "react";
import { useTheme } from "next-themes";
import { Controller, useForm, type Resolver } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { Check, Loader2, Monitor, Moon, Pencil, Plus, Sun, Trash2, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { Field, NativeSelect } from "@/components/shared/form-field";
import { ConfirmDialog } from "@/components/shared/confirm-dialog";
import { COLOR_CLASSES, COLOR_OPTIONS, ColorDot, EntityIcon, ICON_OPTIONS } from "@/components/shared/visual";
import { DaysPicker } from "@/components/habits/habit-dialog";
import { useAppData } from "@/components/app-context";
import { changePassword, updatePreferences, updateProfile } from "@/app/actions/account";
import { deleteCategory, deleteTag, saveCategory, saveTag } from "@/app/actions/organize";
import { prefsToForm, type PreferencesForm } from "@/lib/domain/preferences";
import { newPasswordSchema, preferencesSchema } from "@/lib/validation/schemas";
import { WEEKDAY_SHORT } from "@/lib/domain/habits";
import { toastResult } from "@/lib/toast";
import { cn } from "@/lib/utils";
import type { ColorToken } from "@/types/database";

const noopSubscribe = () => () => {};
let zoneCache: string[] | null = null;
function browserZones() {
  if (!zoneCache) {
    try {
      zoneCache = Intl.supportedValuesOf("timeZone");
    } catch {
      zoneCache = [];
    }
  }
  return zoneCache;
}

function Card({ id, title, description, children }: { id: string; title: string; description?: string; children: React.ReactNode }) {
  return (
    <section id={id} aria-labelledby={`${id}-title`} className="scroll-mt-20 rounded-xl border bg-card">
      <div className="border-b px-5 py-4">
        <h2 id={`${id}-title`} className="text-[15px] font-semibold">
          {title}
        </h2>
        {description ? <p className="text-sm text-muted-foreground">{description}</p> : null}
      </div>
      <div className="px-5 py-5">{children}</div>
    </section>
  );
}

function SaveButton({ pending, dirty = true, label = "Save" }: { pending: boolean; dirty?: boolean; label?: string }) {
  return (
    <Button type="submit" disabled={pending || !dirty}>
      {pending ? <Loader2 className="animate-spin" aria-hidden /> : null}
      {label}
    </Button>
  );
}

// ---------------------------------------------------------------------------
// Profile
// ---------------------------------------------------------------------------

export function ProfileForm({ fullName, timezone, email }: { fullName: string; timezone: string; email: string }) {
  const [name, setName] = useState(fullName);
  const [tz, setTz] = useState(timezone);
  const [pending, startTransition] = useTransition();
  // Browser-only values: the server renders just the current zone, avoiding a hydration mismatch.
  const zones = useSyncExternalStore(noopSubscribe, browserZones, () => null) ?? [timezone];
  const browserTz = useSyncExternalStore(
    noopSubscribe,
    () => Intl.DateTimeFormat().resolvedOptions().timeZone,
    () => null,
  );

  return (
    <Card id="profile" title="Profile" description="Your name and the time zone used for dates, deadlines and reminders.">
      <form
        className="grid gap-4 sm:max-w-lg"
        onSubmit={(e) => {
          e.preventDefault();
          startTransition(async () => toastResult(await updateProfile({ fullName: name, timezone: tz })));
        }}
      >
        <Field id="s-email" label="Email">
          <Input id="s-email" value={email} disabled readOnly />
        </Field>
        <Field id="s-name" label="Name">
          <Input id="s-name" value={name} onChange={(e) => setName(e.target.value)} maxLength={100} autoComplete="name" />
        </Field>
        <Field id="s-tz" label="Time zone" hint={browserTz && browserTz !== tz ? `Your device is set to ${browserTz}.` : undefined}>
          <NativeSelect id="s-tz" value={tz} onChange={(e) => setTz(e.target.value)}>
            {!zones.includes(tz) ? <option value={tz}>{tz}</option> : null}
            {zones.map((z) => (
              <option key={z} value={z}>
                {z.replace(/_/g, " ")}
              </option>
            ))}
          </NativeSelect>
        </Field>
        <div>
          <SaveButton pending={pending} dirty={name !== fullName || tz !== timezone} label="Save profile" />
        </div>
      </form>
    </Card>
  );
}

// ---------------------------------------------------------------------------
// Preferences (planning, focus, notifications)
// ---------------------------------------------------------------------------

export function PreferencesForms() {
  const app = useAppData();
  const defaults = prefsToForm(app.prefs);
  const [pending, startTransition] = useTransition();
  const form = useForm<PreferencesForm>({
    resolver: zodResolver(preferencesSchema) as unknown as Resolver<PreferencesForm>,
    defaultValues: defaults,
  });
  const { register, control, handleSubmit, formState, setError, watch, reset } = form;
  const errors = formState.errors;

  const onSubmit = handleSubmit((values) =>
    startTransition(async () => {
      const r = await updatePreferences(values);
      toastResult(r);
      if (!r.ok) for (const [k, m] of Object.entries(r.fieldErrors ?? {})) setError(k as keyof PreferencesForm, { message: m });
      else reset(values);
    }),
  );

  const toggle = (name: keyof PreferencesForm, label: string, hint: string) => (
    <div className="flex items-start justify-between gap-4 py-3">
      <div>
        <p className="text-sm font-medium" id={`lbl-${name}`}>
          {label}
        </p>
        <p className="text-xs text-muted-foreground">{hint}</p>
      </div>
      <Controller
        control={control}
        name={name}
        render={({ field }) => <Switch checked={Boolean(field.value)} onCheckedChange={(v) => field.onChange(v)} aria-labelledby={`lbl-${name}`} />}
      />
    </div>
  );

  return (
    <form onSubmit={onSubmit} className="space-y-6" noValidate>
      <Card id="planning" title="Planning" description="Used to build your daily plan and flag overloaded days.">
        <div className="grid gap-4 sm:grid-cols-2">
          <Field id="workStart" label="Work starts" error={errors.workStart?.message}>
            <Input id="workStart" type="time" {...register("workStart")} />
          </Field>
          <Field id="workEnd" label="Work ends" error={errors.workEnd?.message}>
            <Input id="workEnd" type="time" aria-invalid={Boolean(errors.workEnd)} {...register("workEnd")} />
          </Field>
          <Field
            id="capacity"
            label="Hours of focused work per day"
            hint="Realistic hours, not the length of your workday."
            error={errors.dailyCapacityMinutes?.message}
          >
            <Controller
              control={control}
              name="dailyCapacityMinutes"
              render={({ field }) => (
                <Input
                  id="capacity"
                  type="number"
                  min={0.5}
                  max={24}
                  step={0.5}
                  value={field.value / 60}
                  onChange={(e) => field.onChange(Math.round(Number(e.target.value) * 60))}
                />
              )}
            />
          </Field>
          <Field id="weekStart" label="Week starts on">
            <NativeSelect id="weekStart" {...register("weekStartsOn", { valueAsNumber: true })}>
              {WEEKDAY_SHORT.map((d, i) => (
                <option key={d} value={i}>
                  {["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"][i]}
                </option>
              ))}
            </NativeSelect>
          </Field>
          <div className="grid gap-1.5 sm:col-span-2">
            <span className="text-sm font-medium">Work days</span>
            <Controller
              control={control}
              name="workDays"
              render={({ field }) => <DaysPicker value={field.value} onChange={field.onChange} weekStartsOn={watch("weekStartsOn")} />}
            />
            <p className="text-xs text-muted-foreground">Other days count as a third of your daily capacity.</p>
            {errors.workDays ? <p className="text-xs text-destructive">{errors.workDays.message}</p> : null}
          </div>
        </div>
      </Card>

      <Card id="focus" title="Focus sessions" description="Default Pomodoro lengths.">
        <div className="grid gap-4 sm:grid-cols-4">
          <Field id="focusMinutes" label="Focus (min)" error={errors.focusMinutes?.message}>
            <Input id="focusMinutes" type="number" min={5} max={180} {...register("focusMinutes", { valueAsNumber: true })} />
          </Field>
          <Field id="shortBreak" label="Short break" error={errors.shortBreakMinutes?.message}>
            <Input id="shortBreak" type="number" min={1} max={60} {...register("shortBreakMinutes", { valueAsNumber: true })} />
          </Field>
          <Field id="longBreak" label="Long break" error={errors.longBreakMinutes?.message}>
            <Input id="longBreak" type="number" min={1} max={120} {...register("longBreakMinutes", { valueAsNumber: true })} />
          </Field>
          <Field id="every" label="Long break every" error={errors.longBreakEvery?.message}>
            <Input id="every" type="number" min={2} max={12} {...register("longBreakEvery", { valueAsNumber: true })} />
          </Field>
        </div>
      </Card>

      <Card
        id="notifications"
        title="Notifications"
        description="Created on the server every few minutes, so they're waiting for you even if Tasketai wasn't open. They appear under the bell."
      >
        <div className="divide-y">
          {toggle("notifyDeadlines", "Upcoming deadlines", "When a task's deadline is getting close.")}
          {watch("notifyDeadlines") ? (
            <div className="pb-3">
              <Field id="lead" label="How far ahead (hours)" error={errors.deadlineLeadHours?.message} className="max-w-48">
                <Input id="lead" type="number" min={1} max={168} {...register("deadlineLeadHours", { valueAsNumber: true })} />
              </Field>
            </div>
          ) : null}
          {toggle("notifyOverdue", "Overdue tasks", "Once, when a task passes its deadline.")}
          {toggle("notifyDailyPlanning", "Daily plan", "A morning summary of what's due and overdue.")}
          {watch("notifyDailyPlanning") ? (
            <div className="pb-3">
              <Field id="planTime" label="Send at" className="max-w-40">
                <Input id="planTime" type="time" {...register("dailyPlanningTime")} />
              </Field>
            </div>
          ) : null}
          {toggle("notifyDailyReview", "End-of-day review", "A prompt to review your day and plan tomorrow.")}
          {watch("notifyDailyReview") ? (
            <div className="pb-3">
              <Field id="reviewTime" label="Send at" className="max-w-40">
                <Input id="reviewTime" type="time" {...register("dailyReviewTime")} />
              </Field>
            </div>
          ) : null}
          {toggle("notifyHabits", "Habit reminders", "At each habit's reminder time, if it isn't done yet.")}
        </div>
        <p className="mt-3 text-xs text-muted-foreground">Task reminders you set on individual tasks are always delivered.</p>
      </Card>

      <div className="sticky bottom-3 z-10 flex justify-end">
        <div className="flex items-center gap-3 rounded-xl border bg-card/95 px-3 py-2 shadow-sm backdrop-blur">
          <span className="text-xs text-muted-foreground">{formState.isDirty ? "Unsaved changes" : "All changes saved"}</span>
          <SaveButton pending={pending} dirty={formState.isDirty} label="Save preferences" />
        </div>
      </div>
    </form>
  );
}

// ---------------------------------------------------------------------------
// Categories & tags
// ---------------------------------------------------------------------------

function ColorSelect({ value, onChange }: { value: ColorToken; onChange: (c: ColorToken) => void }) {
  return (
    <NativeSelect aria-label="Colour" value={value} onChange={(e) => onChange(e.target.value as ColorToken)} className="h-8 w-28">
      {COLOR_OPTIONS.map((c) => (
        <option key={c} value={c}>
          {c}
        </option>
      ))}
    </NativeSelect>
  );
}

function EditableRow({ kind, item }: { kind: "category" | "tag"; item: { id: string; name: string; color: ColorToken; icon?: string } }) {
  const [editing, setEditing] = useState(false);
  const [name, setName] = useState(item.name);
  const [color, setColor] = useState(item.color);
  const [icon, setIcon] = useState(item.icon ?? "folder");
  const [confirm, setConfirm] = useState(false);
  const [pending, startTransition] = useTransition();

  const save = () =>
    startTransition(async () => {
      const r = kind === "category" ? await saveCategory(item.id, { name, color, icon }) : await saveTag(item.id, { name, color });
      toastResult(r);
      if (r.ok) setEditing(false);
    });

  return (
    <li className="flex flex-wrap items-center gap-2 py-2">
      {editing ? (
        <>
          <Input
            value={name}
            onChange={(e) => setName(e.target.value)}
            maxLength={kind === "category" ? 40 : 32}
            aria-label="Name"
            className="h-8 w-44"
            autoFocus
          />
          <ColorSelect value={color} onChange={setColor} />
          {kind === "category" ? (
            <NativeSelect aria-label="Icon" value={icon} onChange={(e) => setIcon(e.target.value)} className="h-8 w-36">
              {ICON_OPTIONS.map((i) => (
                <option key={i} value={i}>
                  {i.replace(/-/g, " ")}
                </option>
              ))}
            </NativeSelect>
          ) : null}
          <Button size="icon-sm" onClick={save} disabled={pending || !name.trim()} aria-label="Save">
            <Check />
          </Button>
          <Button size="icon-sm" variant="ghost" onClick={() => setEditing(false)} aria-label="Cancel">
            <X />
          </Button>
        </>
      ) : (
        <>
          {kind === "category" ? (
            <span
              className={cn("flex size-7 items-center justify-center rounded-md", COLOR_CLASSES[item.color].soft, COLOR_CLASSES[item.color].text)}
            >
              <EntityIcon icon={item.icon ?? "folder"} className="size-3.5" />
            </span>
          ) : (
            <ColorDot color={item.color} className="mx-2" />
          )}
          <span className="min-w-0 flex-1 truncate text-sm">{item.name}</span>
          <Button size="icon-sm" variant="ghost" onClick={() => setEditing(true)} aria-label={`Edit ${item.name}`}>
            <Pencil />
          </Button>
          <Button size="icon-sm" variant="ghost" onClick={() => setConfirm(true)} aria-label={`Delete ${item.name}`}>
            <Trash2 />
          </Button>
        </>
      )}
      <ConfirmDialog
        open={confirm}
        onOpenChange={setConfirm}
        title={`Delete “${item.name}”?`}
        description={
          kind === "category" ? "Tasks and notes in this category are kept and become uncategorised." : "The tag is removed from every task and note."
        }
        confirmLabel={`Delete ${kind}`}
        onConfirm={() => (kind === "category" ? deleteCategory(item.id) : deleteTag(item.id))}
      />
    </li>
  );
}

function AddRow({ kind }: { kind: "category" | "tag" }) {
  const [name, setName] = useState("");
  const [color, setColor] = useState<ColorToken>(kind === "category" ? "teal" : "slate");
  const [pending, startTransition] = useTransition();
  return (
    <form
      className="flex flex-wrap items-center gap-2 pt-3"
      onSubmit={(e) => {
        e.preventDefault();
        startTransition(async () => {
          const r = kind === "category" ? await saveCategory(null, { name, color, icon: "folder" }) : await saveTag(null, { name, color });
          toastResult(r);
          if (r.ok) setName("");
        });
      }}
    >
      <Input
        value={name}
        onChange={(e) => setName(e.target.value)}
        placeholder={kind === "category" ? "New category" : "New tag"}
        aria-label={kind === "category" ? "New category name" : "New tag name"}
        maxLength={kind === "category" ? 40 : 32}
        className="h-8 w-44"
      />
      <ColorSelect value={color} onChange={setColor} />
      <Button size="sm" type="submit" variant="outline" disabled={pending || !name.trim()}>
        <Plus /> Add
      </Button>
    </form>
  );
}

export function OrganiseSettings() {
  const app = useAppData();
  return (
    <Card
      id="organise"
      title="Categories and tags"
      description="Categories describe the kind of work; tags are free-form labels. In quick add, use @category and +tag."
    >
      <div className="grid gap-8 md:grid-cols-2">
        <div>
          <h3 className="mb-1 text-sm font-medium">Categories</h3>
          <ul className="divide-y">
            {app.categories.map((c) => (
              <EditableRow key={c.id} kind="category" item={c} />
            ))}
          </ul>
          <AddRow kind="category" />
        </div>
        <div>
          <h3 className="mb-1 text-sm font-medium">Tags</h3>
          {app.tags.length ? (
            <ul className="divide-y">
              {app.tags.map((t) => (
                <EditableRow key={t.id} kind="tag" item={t} />
              ))}
            </ul>
          ) : (
            <p className="py-2 text-sm text-muted-foreground">No tags yet.</p>
          )}
          <AddRow kind="tag" />
        </div>
      </div>
    </Card>
  );
}

// ---------------------------------------------------------------------------
// Appearance & security
// ---------------------------------------------------------------------------

export function AppearanceSettings() {
  const { theme, setTheme } = useTheme();
  // The stored theme is only known in the browser; render the choice after hydration.
  const mounted = useSyncExternalStore(
    noopSubscribe,
    () => true,
    () => false,
  );
  const options = [
    { value: "light", label: "Light", icon: Sun },
    { value: "dark", label: "Dark", icon: Moon },
    { value: "system", label: "System", icon: Monitor },
  ];
  const current = mounted ? (theme ?? "system") : null;
  const move = (from: number, step: number) => {
    const next = options[(from + step + options.length) % options.length];
    setTheme(next.value);
    document.getElementById(`theme-${next.value}`)?.focus();
  };
  return (
    <Card id="appearance" title="Appearance">
      <div role="radiogroup" aria-label="Theme" className="flex flex-wrap gap-2">
        {options.map((o, i) => {
          const checked = current === o.value;
          return (
            <button
              key={o.value}
              id={`theme-${o.value}`}
              type="button"
              role="radio"
              aria-checked={checked}
              tabIndex={checked || (current === null && i === 0) ? 0 : -1}
              onClick={() => setTheme(o.value)}
              onKeyDown={(e) => {
                if (e.key === "ArrowRight" || e.key === "ArrowDown") {
                  e.preventDefault();
                  move(i, 1);
                } else if (e.key === "ArrowLeft" || e.key === "ArrowUp") {
                  e.preventDefault();
                  move(i, -1);
                }
              }}
              className={cn(
                "flex h-10 items-center gap-2 rounded-lg border px-4 text-sm focus-visible:ring-2 focus-visible:ring-ring/50 focus-visible:outline-none",
                checked ? "border-primary bg-primary/8 font-medium" : "hover:bg-muted",
              )}
            >
              <o.icon className="size-4" aria-hidden /> {o.label}
            </button>
          );
        })}
      </div>
    </Card>
  );
}

export function PasswordForm({ email }: { email: string }) {
  const [pending, startTransition] = useTransition();
  const { register, handleSubmit, formState, reset, setError } = useForm<{ password: string; confirm: string }>({
    resolver: zodResolver(newPasswordSchema) as unknown as Resolver<{ password: string; confirm: string }>,
    defaultValues: { password: "", confirm: "" },
  });
  return (
    <Card id="security" title="Password" description="Change the password you sign in with.">
      <form
        noValidate
        className="grid gap-4 sm:max-w-sm"
        onSubmit={handleSubmit((values) =>
          startTransition(async () => {
            const r = await changePassword(values);
            toastResult(r);
            if (r.ok) reset();
            else for (const [k, m] of Object.entries(r.fieldErrors ?? {})) setError(k as "password" | "confirm", { message: m });
          }),
        )}
      >
        {/* Lets password managers file the new password under the right account. */}
        <input type="text" name="username" autoComplete="username" value={email} readOnly hidden />
        <Field id="np" label="New password" hint="At least 8 characters" error={formState.errors.password?.message}>
          <Input id="np" type="password" autoComplete="new-password" {...register("password")} />
        </Field>
        <Field id="npc" label="Confirm new password" error={formState.errors.confirm?.message}>
          <Input id="npc" type="password" autoComplete="new-password" {...register("confirm")} />
        </Field>
        <div>
          <SaveButton pending={pending} label="Change password" />
        </div>
      </form>
    </Card>
  );
}
