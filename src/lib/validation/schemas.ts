import { z } from "zod";
import { isISODate } from "@/lib/domain/dates";

/**
 * Zod schemas shared by client forms (React Hook Form) and Server Actions.
 * The server always re-validates: client validation is only for feedback.
 * Form-friendly inputs (empty strings, numeric strings) are normalised to
 * nulls and numbers in the parsed output.
 */

export const COLORS = ["slate", "red", "orange", "amber", "green", "teal", "cyan", "blue", "indigo", "violet", "pink", "rose"] as const;
export const PRIORITY_VALUES = ["urgent", "high", "medium", "low"] as const;
export const STATUS_VALUES = ["todo", "in_progress", "blocked", "done", "cancelled"] as const;
export const RECURRENCE_VALUES = ["daily", "workdays", "weekly", "monthly", "yearly"] as const;

const emptyToNull = (v: unknown) => (v === "" || v === undefined ? null : v);

export const idSchema = z.uuid({ message: "Invalid id" });

const optionalId = z.preprocess(emptyToNull, idSchema.nullable());

const optionalText = (max: number) =>
  z.preprocess(
    (v) => (typeof v === "string" ? (v.trim() === "" ? null : v.trim()) : emptyToNull(v)),
    z.string().max(max, `Keep it under ${max} characters`).nullable(),
  );

export const dateSchema = z.string().refine(isISODate, "Enter a valid date");
const optionalDate = z.preprocess(emptyToNull, dateSchema.nullable());

export const timeSchema = z
  .string()
  .regex(/^([01]\d|2[0-3]):[0-5]\d(:[0-5]\d)?$/, "Enter a valid time")
  .transform((v) => v.slice(0, 5));
const optionalTime = z.preprocess(emptyToNull, timeSchema.nullable());

const optionalInt = (min: number, max: number, label: string) =>
  z.preprocess(
    (v) => (v === "" || v === null || v === undefined ? null : Number(v)),
    z
      .number({ message: `${label} must be a number` })
      .int(`${label} must be a whole number`)
      .min(min, `${label} must be at least ${min}`)
      .max(max, `${label} must be at most ${max}`)
      .nullable(),
  );

const intIn = (min: number, max: number, label: string) =>
  z.preprocess(
    (v) => (v === "" ? undefined : Number(v)),
    z
      .number({ message: `${label} is required` })
      .int()
      .min(min, `${label} must be at least ${min}`)
      .max(max, `${label} must be at most ${max}`),
  );

const colorSchema = z.enum(COLORS);
const nameSchema = (max: number, label: string) =>
  z.string().trim().min(1, `${label} is required`).max(max, `${label} must be under ${max} characters`);

// ---------------------------------------------------------------------------
// Auth
// ---------------------------------------------------------------------------

export const emailSchema = z.string().trim().toLowerCase().pipe(z.email("Enter a valid email address")).pipe(z.string().max(254));
const passwordSchema = z.string().min(8, "Use at least 8 characters").max(72, "Use at most 72 characters");

export const signInSchema = z.object({ email: emailSchema, password: z.string().min(1, "Enter your password").max(72) });
export const signUpSchema = z.object({
  fullName: z.string().trim().min(1, "Enter your name").max(100),
  email: emailSchema,
  password: passwordSchema,
});
export const newPasswordSchema = z
  .object({ password: passwordSchema, confirm: z.string() })
  .refine((v) => v.password === v.confirm, { message: "Passwords don't match", path: ["confirm"] });

// ---------------------------------------------------------------------------
// Tasks
// ---------------------------------------------------------------------------

export const subtaskInputSchema = z.object({
  id: idSchema.optional(),
  title: nameSchema(200, "Subtask"),
  done: z.boolean().default(false),
});

export const reminderInputSchema = z.object({
  id: idSchema.optional(),
  date: dateSchema,
  time: timeSchema,
});

export const taskSchema = z
  .object({
    title: nameSchema(200, "Title"),
    description: optionalText(5000),
    notes: optionalText(20000),
    priority: z.enum(PRIORITY_VALUES),
    status: z.enum(STATUS_VALUES),
    dueDate: optionalDate,
    dueTime: optionalTime,
    startDate: optionalDate,
    scheduledDate: optionalDate,
    scheduledTime: optionalTime,
    estimatedMinutes: optionalInt(1, 1440, "Estimate"),
    actualMinutes: optionalInt(0, 100000, "Actual time"),
    categoryId: optionalId,
    projectId: optionalId,
    recurrence: z.preprocess(emptyToNull, z.enum(RECURRENCE_VALUES).nullable()),
    recurrenceInterval: intIn(1, 365, "Interval").default(1),
    recurrenceUntil: optionalDate,
    tagIds: z.array(idSchema).max(20).default([]),
    goalIds: z.array(idSchema).max(20).default([]),
    subtasks: z.array(subtaskInputSchema).max(50, "Up to 50 subtasks").default([]),
    reminders: z.array(reminderInputSchema).max(5, "Up to 5 reminders").default([]),
  })
  .superRefine((v, ctx) => {
    if (v.dueTime && !v.dueDate) ctx.addIssue({ code: "custom", path: ["dueDate"], message: "Pick a due date for the time" });
    if (v.recurrence && !v.dueDate) ctx.addIssue({ code: "custom", path: ["dueDate"], message: "Recurring tasks need a due date" });
    if (v.scheduledTime && !v.scheduledDate) ctx.addIssue({ code: "custom", path: ["scheduledDate"], message: "Pick a day for the time block" });
    if (v.scheduledDate && !v.scheduledTime) ctx.addIssue({ code: "custom", path: ["scheduledTime"], message: "Pick a start time" });
    if (v.recurrenceUntil && v.dueDate && v.recurrenceUntil < v.dueDate) {
      ctx.addIssue({ code: "custom", path: ["recurrenceUntil"], message: "End date must be after the due date" });
    }
    if (v.startDate && v.dueDate && v.startDate > v.dueDate) {
      ctx.addIssue({ code: "custom", path: ["startDate"], message: "Start date must be on or before the due date" });
    }
  });

export type TaskFormInput = z.input<typeof taskSchema>;
export type TaskInput = z.output<typeof taskSchema>;

export const quickAddSchema = z.object({
  text: z.string().trim().min(1, "Type a task").max(500, "Keep it under 500 characters"),
  defaults: z
    .object({
      dueDate: optionalDate.optional(),
      projectId: optionalId.optional(),
      scheduledAt: z.iso.datetime({ offset: true }).optional(),
    })
    .optional(),
});

export const taskPatchSchema = z.object({
  status: z.enum(STATUS_VALUES).optional(),
  priority: z.enum(PRIORITY_VALUES).optional(),
  projectId: optionalId.optional(),
  categoryId: optionalId.optional(),
  dueDate: optionalDate.optional(),
  /** ISO instant or null to clear the time block. */
  scheduledAt: z.preprocess(emptyToNull, z.iso.datetime({ offset: true }).nullable()).optional(),
  estimatedMinutes: optionalInt(1, 1440, "Estimate").optional(),
  actualMinutes: optionalInt(0, 100000, "Actual time").optional(),
});
export type TaskPatch = z.infer<typeof taskPatchSchema>;

export const idListSchema = z.array(idSchema).min(1, "Select at least one task").max(500);

// ---------------------------------------------------------------------------
// Projects, categories, tags
// ---------------------------------------------------------------------------

export const projectSchema = z
  .object({
    name: nameSchema(80, "Name"),
    description: optionalText(2000),
    color: colorSchema,
    icon: z.string().min(1).max(32),
    status: z.enum(["active", "on_hold", "completed", "archived"]),
    startDate: optionalDate,
    deadline: optionalDate,
    notes: optionalText(20000),
  })
  .refine((v) => !v.startDate || !v.deadline || v.deadline >= v.startDate, {
    path: ["deadline"],
    message: "Deadline must be after the start date",
  });
export type ProjectFormInput = z.input<typeof projectSchema>;

export const categorySchema = z.object({ name: nameSchema(40, "Name"), color: colorSchema, icon: z.string().min(1).max(32) });
export const tagSchema = z.object({ name: nameSchema(32, "Name").transform((s) => s.replace(/^[#+]/, "")), color: colorSchema });

// ---------------------------------------------------------------------------
// Goals & habits
// ---------------------------------------------------------------------------

export const goalSchema = z.object({
  title: nameSchema(120, "Title"),
  description: optionalText(2000),
  horizon: z.enum(["daily", "weekly", "monthly", "long_term"]),
  targetDate: optionalDate,
  status: z.enum(["active", "completed", "abandoned"]),
  progressMode: z.enum(["tasks", "manual"]),
  manualProgress: intIn(0, 100, "Progress").default(0),
  taskIds: z.array(idSchema).max(200).default([]),
});
export type GoalFormInput = z.input<typeof goalSchema>;

export const habitSchema = z.object({
  name: nameSchema(60, "Name"),
  description: optionalText(500),
  color: colorSchema,
  icon: z.string().min(1).max(32),
  daysOfWeek: z.array(z.number().int().min(0).max(6)).min(1, "Pick at least one day").max(7),
  reminderTime: optionalTime,
});
export type HabitFormInput = z.input<typeof habitSchema>;

// ---------------------------------------------------------------------------
// Notes & focus
// ---------------------------------------------------------------------------

export const noteSchema = z
  .object({
    title: z.string().trim().max(200, "Title must be under 200 characters"),
    content: z.string().max(100000, "Note is too long"),
    categoryId: optionalId,
    projectId: optionalId,
    taskId: optionalId,
    pinned: z.boolean().default(false),
    tagIds: z.array(idSchema).max(20).default([]),
  })
  .refine((v) => v.title.trim().length > 0 || v.content.trim().length > 0, { path: ["content"], message: "Write something first" });
export type NoteFormInput = z.input<typeof noteSchema>;

export const focusSessionSchema = z
  .object({
    taskId: optionalId,
    kind: z.enum(["focus", "short_break", "long_break"]),
    plannedMinutes: z.number().int().min(1).max(240),
    durationSeconds: z.number().int().min(1).max(86400),
    startedAt: z.iso.datetime({ offset: true }),
    endedAt: z.iso.datetime({ offset: true }),
    completed: z.boolean(),
  })
  .refine((v) => new Date(v.endedAt) >= new Date(v.startedAt), { path: ["endedAt"], message: "Session ends before it starts" })
  .refine((v) => new Date(v.endedAt).getTime() <= Date.now() + 5 * 60_000, { path: ["endedAt"], message: "Session is in the future" });

// ---------------------------------------------------------------------------
// Settings
// ---------------------------------------------------------------------------

export const profileSchema = z.object({
  fullName: z.string().trim().max(100),
  timezone: z.string().min(1).max(64),
});

export const preferencesSchema = z
  .object({
    workStart: timeSchema,
    workEnd: timeSchema,
    workDays: z.array(z.number().int().min(0).max(6)).min(1, "Pick at least one work day").max(7),
    dailyCapacityMinutes: intIn(30, 1440, "Daily capacity"),
    weekStartsOn: intIn(0, 6, "Week start"),
    focusMinutes: intIn(5, 180, "Focus length"),
    shortBreakMinutes: intIn(1, 60, "Short break"),
    longBreakMinutes: intIn(1, 120, "Long break"),
    longBreakEvery: intIn(2, 12, "Long break interval"),
    notifyDeadlines: z.boolean(),
    deadlineLeadHours: intIn(1, 168, "Lead time"),
    notifyOverdue: z.boolean(),
    notifyDailyPlanning: z.boolean(),
    dailyPlanningTime: timeSchema,
    notifyDailyReview: z.boolean(),
    dailyReviewTime: timeSchema,
    notifyHabits: z.boolean(),
  })
  .refine((v) => v.workEnd > v.workStart, { path: ["workEnd"], message: "Work must end after it starts" });
export type PreferencesFormInput = z.input<typeof preferencesSchema>;

export const changePasswordSchema = newPasswordSchema;
