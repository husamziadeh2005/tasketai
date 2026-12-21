/**
 * Database types for the Tasketai tables (tk_*).
 *
 * Derived from `supabase gen types` for this project and trimmed to the tables
 * this app owns (the database is shared with another app). Text columns that
 * are constrained by CHECKs in the migrations are narrowed to literal unions.
 * Regenerate and re-trim after schema changes.
 */

export type Json = string | number | boolean | null | { [key: string]: Json | undefined } | Json[];

export type Priority = "urgent" | "high" | "medium" | "low";
export type TaskStatus = "todo" | "in_progress" | "blocked" | "done" | "cancelled";
export type Recurrence = "daily" | "workdays" | "weekly" | "monthly" | "yearly";
export type ProjectStatus = "active" | "on_hold" | "completed" | "archived";
export type GoalHorizon = "daily" | "weekly" | "monthly" | "long_term";
export type GoalStatus = "active" | "completed" | "abandoned";
export type GoalProgressMode = "tasks" | "manual";
export type FocusKind = "focus" | "short_break" | "long_break";
export type NotificationKind = "reminder" | "deadline" | "overdue" | "daily_planning" | "daily_review" | "habit" | "system";
export type ColorToken = "slate" | "red" | "orange" | "amber" | "green" | "teal" | "cyan" | "blue" | "indigo" | "violet" | "pink" | "rose";

/** Insert shape: `Req` keys are required, everything else optional. */
type Ins<R, Req extends keyof R> = Pick<R, Req> & Partial<Omit<R, Req>>;

type Rel<Name extends string, Cols extends string[], Ref extends string> = {
  foreignKeyName: Name;
  columns: Cols;
  isOneToOne: false;
  referencedRelation: Ref;
  referencedColumns: ["id", "user_id"];
};

export type ProfileRow = {
  id: string;
  full_name: string | null;
  timezone: string;
  created_at: string;
  updated_at: string;
};

export type PreferencesRow = {
  user_id: string;
  work_start: string;
  work_end: string;
  work_days: number[];
  daily_capacity_minutes: number;
  week_starts_on: number;
  focus_minutes: number;
  short_break_minutes: number;
  long_break_minutes: number;
  long_break_every: number;
  notify_deadlines: boolean;
  deadline_lead_hours: number;
  notify_overdue: boolean;
  notify_daily_planning: boolean;
  daily_planning_time: string;
  notify_daily_review: boolean;
  daily_review_time: string;
  notify_habits: boolean;
  created_at: string;
  updated_at: string;
};

export type CategoryRow = {
  id: string;
  user_id: string;
  name: string;
  color: ColorToken;
  icon: string;
  position: number;
  created_at: string;
};

export type ProjectRow = {
  id: string;
  user_id: string;
  name: string;
  description: string | null;
  color: ColorToken;
  icon: string;
  status: ProjectStatus;
  start_date: string | null;
  deadline: string | null;
  notes: string | null;
  position: number;
  created_at: string;
  updated_at: string;
};

export type TagRow = {
  id: string;
  user_id: string;
  name: string;
  color: ColorToken;
  created_at: string;
};

export type GoalRow = {
  id: string;
  user_id: string;
  title: string;
  description: string | null;
  horizon: GoalHorizon;
  target_date: string | null;
  status: GoalStatus;
  progress_mode: GoalProgressMode;
  manual_progress: number;
  completed_at: string | null;
  created_at: string;
  updated_at: string;
};

export type TaskRow = {
  id: string;
  user_id: string;
  title: string;
  description: string | null;
  notes: string | null;
  priority: Priority;
  status: TaskStatus;
  due_date: string | null;
  due_time: string | null;
  start_date: string | null;
  scheduled_at: string | null;
  estimated_minutes: number | null;
  actual_minutes: number | null;
  category_id: string | null;
  project_id: string | null;
  recurrence: Recurrence | null;
  recurrence_interval: number;
  recurrence_until: string | null;
  series_id: string | null;
  position: number;
  completed_at: string | null;
  created_at: string;
  updated_at: string;
};

export type SubtaskRow = {
  id: string;
  user_id: string;
  task_id: string;
  title: string;
  done: boolean;
  position: number;
  created_at: string;
};

export type TaskTagRow = { task_id: string; tag_id: string; user_id: string };
export type GoalTaskRow = { goal_id: string; task_id: string; user_id: string; created_at: string };

export type HabitRow = {
  id: string;
  user_id: string;
  name: string;
  description: string | null;
  color: ColorToken;
  icon: string;
  days_of_week: number[];
  reminder_time: string | null;
  archived: boolean;
  position: number;
  created_at: string;
  updated_at: string;
};

export type HabitCompletionRow = {
  id: string;
  habit_id: string;
  user_id: string;
  completed_on: string;
  created_at: string;
};

export type NoteRow = {
  id: string;
  user_id: string;
  title: string;
  content: string;
  category_id: string | null;
  project_id: string | null;
  task_id: string | null;
  pinned: boolean;
  created_at: string;
  updated_at: string;
};

export type NoteTagRow = { note_id: string; tag_id: string; user_id: string };

export type FocusSessionRow = {
  id: string;
  user_id: string;
  task_id: string | null;
  kind: FocusKind;
  planned_minutes: number;
  duration_seconds: number;
  started_at: string;
  ended_at: string;
  completed: boolean;
  created_at: string;
};

export type ReminderRow = {
  id: string;
  user_id: string;
  task_id: string | null;
  title: string;
  remind_at: string;
  sent_at: string | null;
  created_at: string;
};

export type NotificationRow = {
  id: string;
  user_id: string;
  kind: NotificationKind;
  title: string;
  body: string | null;
  link: string | null;
  task_id: string | null;
  dedupe_key: string;
  read_at: string | null;
  created_at: string;
};

export type Database = {
  __InternalSupabase: { PostgrestVersion: "17.2" };
  public: {
    Tables: {
      tk_profiles: { Row: ProfileRow; Insert: Partial<ProfileRow>; Update: Partial<ProfileRow>; Relationships: [] };
      tk_preferences: { Row: PreferencesRow; Insert: Partial<PreferencesRow>; Update: Partial<PreferencesRow>; Relationships: [] };
      tk_categories: { Row: CategoryRow; Insert: Ins<CategoryRow, "name">; Update: Partial<CategoryRow>; Relationships: [] };
      tk_projects: { Row: ProjectRow; Insert: Ins<ProjectRow, "name">; Update: Partial<ProjectRow>; Relationships: [] };
      tk_tags: { Row: TagRow; Insert: Ins<TagRow, "name">; Update: Partial<TagRow>; Relationships: [] };
      tk_goals: { Row: GoalRow; Insert: Ins<GoalRow, "title" | "horizon">; Update: Partial<GoalRow>; Relationships: [] };
      tk_tasks: {
        Row: TaskRow;
        Insert: Ins<TaskRow, "title">;
        Update: Partial<TaskRow>;
        Relationships: [
          Rel<"tk_tasks_category_fk", ["category_id", "user_id"], "tk_categories">,
          Rel<"tk_tasks_project_fk", ["project_id", "user_id"], "tk_projects">,
        ];
      };
      tk_subtasks: {
        Row: SubtaskRow;
        Insert: Ins<SubtaskRow, "task_id" | "title">;
        Update: Partial<SubtaskRow>;
        Relationships: [Rel<"tk_subtasks_task_fk", ["task_id", "user_id"], "tk_tasks">];
      };
      tk_task_tags: {
        Row: TaskTagRow;
        Insert: Ins<TaskTagRow, "task_id" | "tag_id">;
        Update: Partial<TaskTagRow>;
        Relationships: [
          Rel<"tk_task_tags_tag_fk", ["tag_id", "user_id"], "tk_tags">,
          Rel<"tk_task_tags_task_fk", ["task_id", "user_id"], "tk_tasks">,
        ];
      };
      tk_goal_tasks: {
        Row: GoalTaskRow;
        Insert: Ins<GoalTaskRow, "goal_id" | "task_id">;
        Update: Partial<GoalTaskRow>;
        Relationships: [
          Rel<"tk_goal_tasks_goal_fk", ["goal_id", "user_id"], "tk_goals">,
          Rel<"tk_goal_tasks_task_fk", ["task_id", "user_id"], "tk_tasks">,
        ];
      };
      tk_habits: { Row: HabitRow; Insert: Ins<HabitRow, "name">; Update: Partial<HabitRow>; Relationships: [] };
      tk_habit_completions: {
        Row: HabitCompletionRow;
        Insert: Ins<HabitCompletionRow, "habit_id" | "completed_on">;
        Update: Partial<HabitCompletionRow>;
        Relationships: [Rel<"tk_habit_completions_habit_fk", ["habit_id", "user_id"], "tk_habits">];
      };
      tk_notes: {
        Row: NoteRow;
        Insert: Partial<NoteRow>;
        Update: Partial<NoteRow>;
        Relationships: [
          Rel<"tk_notes_category_fk", ["category_id", "user_id"], "tk_categories">,
          Rel<"tk_notes_project_fk", ["project_id", "user_id"], "tk_projects">,
          Rel<"tk_notes_task_fk", ["task_id", "user_id"], "tk_tasks">,
        ];
      };
      tk_note_tags: {
        Row: NoteTagRow;
        Insert: Ins<NoteTagRow, "note_id" | "tag_id">;
        Update: Partial<NoteTagRow>;
        Relationships: [
          Rel<"tk_note_tags_note_fk", ["note_id", "user_id"], "tk_notes">,
          Rel<"tk_note_tags_tag_fk", ["tag_id", "user_id"], "tk_tags">,
        ];
      };
      tk_focus_sessions: {
        Row: FocusSessionRow;
        Insert: Ins<FocusSessionRow, "planned_minutes" | "duration_seconds" | "started_at" | "ended_at">;
        Update: Partial<FocusSessionRow>;
        Relationships: [Rel<"tk_focus_sessions_task_fk", ["task_id", "user_id"], "tk_tasks">];
      };
      tk_reminders: {
        Row: ReminderRow;
        Insert: Ins<ReminderRow, "title" | "remind_at">;
        Update: Partial<ReminderRow>;
        Relationships: [Rel<"tk_reminders_task_fk", ["task_id", "user_id"], "tk_tasks">];
      };
      tk_notifications: {
        Row: NotificationRow;
        Insert: Ins<NotificationRow, "kind" | "title" | "dedupe_key">;
        Update: Partial<NotificationRow>;
        Relationships: [Rel<"tk_notifications_task_fk", ["task_id", "user_id"], "tk_tasks">];
      };
    };
    Views: { [_ in never]: never };
    Functions: {
      tk_bootstrap: { Args: { p_full_name?: string; p_timezone?: string }; Returns: undefined };
    };
    Enums: { [_ in never]: never };
    CompositeTypes: { [_ in never]: never };
  };
};
