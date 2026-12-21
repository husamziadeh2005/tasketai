-- =============================================================================
-- Tasketai — core schema
--
-- This database is shared with another application, so every Tasketai object
-- is prefixed with `tk_` and nothing here touches the other app's tables or the
-- auth.users triggers. A user's Tasketai data is created lazily on first visit
-- by tk_bootstrap(), never by a trigger on auth.users.
--
-- Ownership model: every row carries user_id (defaulting to auth.uid()).
-- Child rows reference their parent through a composite (id, user_id) foreign
-- key, so a row can never point at another user's project/category/task even
-- if a client sends a foreign id. RLS restricts every table to its owner.
-- =============================================================================

create schema if not exists tk_private;
revoke all on schema tk_private from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- Helpers
-- ---------------------------------------------------------------------------

create or replace function public.tk_set_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

-- True when `tz` is an IANA time zone known to Postgres. Used by a CHECK
-- constraint so the reminder job can never fail on an invalid zone.
create or replace function public.tk_is_valid_timezone(tz text)
returns boolean
language sql
stable
set search_path = ''
as $$
  select exists (select 1 from pg_catalog.pg_timezone_names where name = tz);
$$;

-- Colour tokens understood by the UI.
create or replace function public.tk_is_color(c text)
returns boolean
language sql
immutable
set search_path = ''
as $$
  select c in ('slate','red','orange','amber','green','teal','cyan','blue','indigo','violet','pink','rose');
$$;

-- ---------------------------------------------------------------------------
-- Profiles & preferences
-- ---------------------------------------------------------------------------

create table public.tk_profiles (
  id          uuid primary key default auth.uid() references auth.users (id) on delete cascade,
  full_name   text check (full_name is null or char_length(full_name) <= 100),
  timezone    text not null default 'Asia/Amman' check (public.tk_is_valid_timezone(timezone)),
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);

create table public.tk_preferences (
  user_id                 uuid primary key default auth.uid() references auth.users (id) on delete cascade,
  work_start              time not null default '09:00',
  work_end                time not null default '18:00',
  -- 0 = Sunday … 6 = Saturday. Default is the Jordanian work week (Sun–Thu).
  work_days               smallint[] not null default '{0,1,2,3,4}',
  daily_capacity_minutes  integer not null default 360 check (daily_capacity_minutes between 30 and 1440),
  week_starts_on          smallint not null default 0 check (week_starts_on between 0 and 6),
  focus_minutes           integer not null default 25 check (focus_minutes between 5 and 180),
  short_break_minutes     integer not null default 5 check (short_break_minutes between 1 and 60),
  long_break_minutes      integer not null default 15 check (long_break_minutes between 1 and 120),
  long_break_every        integer not null default 4 check (long_break_every between 2 and 12),
  notify_deadlines        boolean not null default true,
  deadline_lead_hours     integer not null default 24 check (deadline_lead_hours between 1 and 168),
  notify_overdue          boolean not null default true,
  notify_daily_planning   boolean not null default true,
  daily_planning_time     time not null default '08:00',
  notify_daily_review     boolean not null default true,
  daily_review_time       time not null default '21:00',
  notify_habits           boolean not null default true,
  created_at              timestamptz not null default now(),
  updated_at              timestamptz not null default now(),
  constraint tk_preferences_work_hours check (work_end > work_start),
  constraint tk_preferences_work_days check (
    work_days <@ '{0,1,2,3,4,5,6}'::smallint[] and cardinality(work_days) between 1 and 7
  )
);

-- ---------------------------------------------------------------------------
-- Organisation: categories, projects, tags
-- ---------------------------------------------------------------------------

create table public.tk_categories (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null default auth.uid() references auth.users (id) on delete cascade,
  name        text not null check (char_length(btrim(name)) between 1 and 40),
  color       text not null default 'slate' check (public.tk_is_color(color)),
  icon        text not null default 'folder' check (char_length(icon) between 1 and 32),
  position    integer not null default 0,
  created_at  timestamptz not null default now(),
  constraint tk_categories_id_user unique (id, user_id)
);
create unique index tk_categories_user_name on public.tk_categories (user_id, lower(btrim(name)));

create table public.tk_projects (
  id           uuid primary key default gen_random_uuid(),
  user_id      uuid not null default auth.uid() references auth.users (id) on delete cascade,
  name         text not null check (char_length(btrim(name)) between 1 and 80),
  description  text check (description is null or char_length(description) <= 2000),
  color        text not null default 'blue' check (public.tk_is_color(color)),
  icon         text not null default 'folder' check (char_length(icon) between 1 and 32),
  status       text not null default 'active' check (status in ('active', 'on_hold', 'completed', 'archived')),
  start_date   date,
  deadline     date,
  notes        text check (notes is null or char_length(notes) <= 20000),
  position     integer not null default 0,
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now(),
  constraint tk_projects_id_user unique (id, user_id),
  constraint tk_projects_dates check (deadline is null or start_date is null or deadline >= start_date)
);
create unique index tk_projects_user_name on public.tk_projects (user_id, lower(btrim(name)));

create table public.tk_tags (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null default auth.uid() references auth.users (id) on delete cascade,
  name        text not null check (char_length(btrim(name)) between 1 and 32),
  color       text not null default 'slate' check (public.tk_is_color(color)),
  created_at  timestamptz not null default now(),
  constraint tk_tags_id_user unique (id, user_id)
);
create unique index tk_tags_user_name on public.tk_tags (user_id, lower(btrim(name)));

-- ---------------------------------------------------------------------------
-- Goals
-- ---------------------------------------------------------------------------

create table public.tk_goals (
  id               uuid primary key default gen_random_uuid(),
  user_id          uuid not null default auth.uid() references auth.users (id) on delete cascade,
  title            text not null check (char_length(btrim(title)) between 1 and 120),
  description      text check (description is null or char_length(description) <= 2000),
  horizon          text not null check (horizon in ('daily', 'weekly', 'monthly', 'long_term')),
  target_date      date,
  status           text not null default 'active' check (status in ('active', 'completed', 'abandoned')),
  -- 'tasks': progress = share of linked tasks completed. 'manual': manual_progress.
  progress_mode    text not null default 'tasks' check (progress_mode in ('tasks', 'manual')),
  manual_progress  integer not null default 0 check (manual_progress between 0 and 100),
  completed_at     timestamptz,
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now(),
  constraint tk_goals_id_user unique (id, user_id)
);

-- ---------------------------------------------------------------------------
-- Tasks
-- ---------------------------------------------------------------------------

create table public.tk_tasks (
  id                   uuid primary key default gen_random_uuid(),
  user_id              uuid not null default auth.uid() references auth.users (id) on delete cascade,
  title                text not null check (char_length(btrim(title)) between 1 and 200),
  description          text check (description is null or char_length(description) <= 5000),
  notes                text check (notes is null or char_length(notes) <= 20000),
  priority             text not null default 'medium' check (priority in ('urgent', 'high', 'medium', 'low')),
  status               text not null default 'todo' check (status in ('todo', 'in_progress', 'blocked', 'done', 'cancelled')),
  due_date             date,
  due_time             time,
  start_date           date,
  -- Start of the task's time block on the calendar; its length is estimated_minutes.
  scheduled_at         timestamptz,
  estimated_minutes    integer check (estimated_minutes between 1 and 1440),
  actual_minutes       integer check (actual_minutes between 0 and 100000),
  category_id          uuid,
  project_id           uuid,
  recurrence           text check (recurrence in ('daily', 'workdays', 'weekly', 'monthly', 'yearly')),
  recurrence_interval  integer not null default 1 check (recurrence_interval between 1 and 365),
  recurrence_until     date,
  -- Shared by every occurrence of a recurring task (the first occurrence's id).
  series_id            uuid,
  position             double precision not null default 0,
  completed_at         timestamptz,
  created_at           timestamptz not null default now(),
  updated_at           timestamptz not null default now(),
  constraint tk_tasks_id_user unique (id, user_id),
  constraint tk_tasks_category_fk foreign key (category_id, user_id)
    references public.tk_categories (id, user_id) on delete set null (category_id),
  constraint tk_tasks_project_fk foreign key (project_id, user_id)
    references public.tk_projects (id, user_id) on delete set null (project_id),
  constraint tk_tasks_due_time_needs_date check (due_time is null or due_date is not null),
  constraint tk_tasks_recurrence_needs_due check (recurrence is null or due_date is not null),
  constraint tk_tasks_completed_consistent check ((status = 'done') = (completed_at is not null))
);
create index tk_tasks_user_status_due on public.tk_tasks (user_id, status, due_date);
create index tk_tasks_user_scheduled on public.tk_tasks (user_id, scheduled_at) where scheduled_at is not null;
create index tk_tasks_user_completed on public.tk_tasks (user_id, completed_at) where completed_at is not null;
create index tk_tasks_project on public.tk_tasks (project_id) where project_id is not null;
create index tk_tasks_category on public.tk_tasks (category_id) where category_id is not null;
-- One occurrence per series per due date: makes next-occurrence generation idempotent.
create unique index tk_tasks_series_due on public.tk_tasks (series_id, due_date) where series_id is not null;

create table public.tk_subtasks (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null default auth.uid() references auth.users (id) on delete cascade,
  task_id     uuid not null,
  title       text not null check (char_length(btrim(title)) between 1 and 200),
  done        boolean not null default false,
  position    integer not null default 0,
  created_at  timestamptz not null default now(),
  constraint tk_subtasks_task_fk foreign key (task_id, user_id)
    references public.tk_tasks (id, user_id) on delete cascade
);
create index tk_subtasks_task on public.tk_subtasks (task_id, position);

create table public.tk_task_tags (
  task_id     uuid not null,
  tag_id      uuid not null,
  user_id     uuid not null default auth.uid() references auth.users (id) on delete cascade,
  primary key (task_id, tag_id),
  constraint tk_task_tags_task_fk foreign key (task_id, user_id)
    references public.tk_tasks (id, user_id) on delete cascade,
  constraint tk_task_tags_tag_fk foreign key (tag_id, user_id)
    references public.tk_tags (id, user_id) on delete cascade
);
create index tk_task_tags_tag on public.tk_task_tags (tag_id);

create table public.tk_goal_tasks (
  goal_id     uuid not null,
  task_id     uuid not null,
  user_id     uuid not null default auth.uid() references auth.users (id) on delete cascade,
  created_at  timestamptz not null default now(),
  primary key (goal_id, task_id),
  constraint tk_goal_tasks_goal_fk foreign key (goal_id, user_id)
    references public.tk_goals (id, user_id) on delete cascade,
  constraint tk_goal_tasks_task_fk foreign key (task_id, user_id)
    references public.tk_tasks (id, user_id) on delete cascade
);
create index tk_goal_tasks_task on public.tk_goal_tasks (task_id);

-- ---------------------------------------------------------------------------
-- Habits
-- ---------------------------------------------------------------------------

create table public.tk_habits (
  id             uuid primary key default gen_random_uuid(),
  user_id        uuid not null default auth.uid() references auth.users (id) on delete cascade,
  name           text not null check (char_length(btrim(name)) between 1 and 60),
  description    text check (description is null or char_length(description) <= 500),
  color          text not null default 'teal' check (public.tk_is_color(color)),
  icon           text not null default 'repeat' check (char_length(icon) between 1 and 32),
  days_of_week   smallint[] not null default '{0,1,2,3,4,5,6}',
  reminder_time  time,
  archived       boolean not null default false,
  position       integer not null default 0,
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now(),
  constraint tk_habits_id_user unique (id, user_id),
  constraint tk_habits_days check (
    days_of_week <@ '{0,1,2,3,4,5,6}'::smallint[] and cardinality(days_of_week) between 1 and 7
  )
);

create table public.tk_habit_completions (
  id            uuid primary key default gen_random_uuid(),
  habit_id      uuid not null,
  user_id       uuid not null default auth.uid() references auth.users (id) on delete cascade,
  completed_on  date not null,
  created_at    timestamptz not null default now(),
  constraint tk_habit_completions_once unique (habit_id, completed_on),
  constraint tk_habit_completions_habit_fk foreign key (habit_id, user_id)
    references public.tk_habits (id, user_id) on delete cascade
);
create index tk_habit_completions_user_day on public.tk_habit_completions (user_id, completed_on);

-- ---------------------------------------------------------------------------
-- Notes
-- ---------------------------------------------------------------------------

create table public.tk_notes (
  id           uuid primary key default gen_random_uuid(),
  user_id      uuid not null default auth.uid() references auth.users (id) on delete cascade,
  title        text not null default '' check (char_length(title) <= 200),
  content      text not null default '' check (char_length(content) <= 100000),
  category_id  uuid,
  project_id   uuid,
  task_id      uuid,
  pinned       boolean not null default false,
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now(),
  constraint tk_notes_id_user unique (id, user_id),
  constraint tk_notes_not_empty check (char_length(btrim(title)) > 0 or char_length(btrim(content)) > 0),
  constraint tk_notes_category_fk foreign key (category_id, user_id)
    references public.tk_categories (id, user_id) on delete set null (category_id),
  constraint tk_notes_project_fk foreign key (project_id, user_id)
    references public.tk_projects (id, user_id) on delete set null (project_id),
  constraint tk_notes_task_fk foreign key (task_id, user_id)
    references public.tk_tasks (id, user_id) on delete set null (task_id)
);
create index tk_notes_user_updated on public.tk_notes (user_id, pinned desc, updated_at desc);
create index tk_notes_project on public.tk_notes (project_id) where project_id is not null;
create index tk_notes_task on public.tk_notes (task_id) where task_id is not null;
create index tk_notes_category on public.tk_notes (category_id) where category_id is not null;

create table public.tk_note_tags (
  note_id  uuid not null,
  tag_id   uuid not null,
  user_id  uuid not null default auth.uid() references auth.users (id) on delete cascade,
  primary key (note_id, tag_id),
  constraint tk_note_tags_note_fk foreign key (note_id, user_id)
    references public.tk_notes (id, user_id) on delete cascade,
  constraint tk_note_tags_tag_fk foreign key (tag_id, user_id)
    references public.tk_tags (id, user_id) on delete cascade
);
create index tk_note_tags_tag on public.tk_note_tags (tag_id);

-- ---------------------------------------------------------------------------
-- Focus sessions
-- ---------------------------------------------------------------------------

create table public.tk_focus_sessions (
  id                uuid primary key default gen_random_uuid(),
  user_id           uuid not null default auth.uid() references auth.users (id) on delete cascade,
  task_id           uuid,
  kind              text not null default 'focus' check (kind in ('focus', 'short_break', 'long_break')),
  planned_minutes   integer not null check (planned_minutes between 1 and 240),
  duration_seconds  integer not null check (duration_seconds between 0 and 86400),
  started_at        timestamptz not null,
  ended_at          timestamptz not null,
  completed         boolean not null default true,
  created_at        timestamptz not null default now(),
  constraint tk_focus_sessions_order check (ended_at >= started_at),
  constraint tk_focus_sessions_task_fk foreign key (task_id, user_id)
    references public.tk_tasks (id, user_id) on delete set null (task_id)
);
create index tk_focus_sessions_user_started on public.tk_focus_sessions (user_id, started_at desc);
create index tk_focus_sessions_task on public.tk_focus_sessions (task_id) where task_id is not null;

-- ---------------------------------------------------------------------------
-- Reminders & notifications
-- ---------------------------------------------------------------------------

create table public.tk_reminders (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null default auth.uid() references auth.users (id) on delete cascade,
  task_id     uuid,
  title       text not null check (char_length(btrim(title)) between 1 and 200),
  remind_at   timestamptz not null,
  sent_at     timestamptz,
  created_at  timestamptz not null default now(),
  constraint tk_reminders_task_fk foreign key (task_id, user_id)
    references public.tk_tasks (id, user_id) on delete cascade
);
create index tk_reminders_pending on public.tk_reminders (remind_at) where sent_at is null;
create index tk_reminders_task on public.tk_reminders (task_id) where task_id is not null;
create index tk_reminders_user on public.tk_reminders (user_id, remind_at);

create table public.tk_notifications (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null default auth.uid() references auth.users (id) on delete cascade,
  kind        text not null check (kind in ('reminder', 'deadline', 'overdue', 'daily_planning', 'daily_review', 'habit', 'system')),
  title       text not null check (char_length(title) between 1 and 200),
  body        text check (body is null or char_length(body) <= 1000),
  -- In-app path only (never an external URL).
  link        text check (link is null or (link ~ '^/[^/\\]' or link = '/')),
  task_id     uuid,
  dedupe_key  text not null check (char_length(dedupe_key) <= 200),
  read_at     timestamptz,
  created_at  timestamptz not null default now(),
  constraint tk_notifications_dedupe unique (user_id, dedupe_key),
  constraint tk_notifications_task_fk foreign key (task_id, user_id)
    references public.tk_tasks (id, user_id) on delete cascade
);
create index tk_notifications_user_created on public.tk_notifications (user_id, created_at desc);
create index tk_notifications_unread on public.tk_notifications (user_id) where read_at is null;
create index tk_notifications_task on public.tk_notifications (task_id) where task_id is not null;

-- ---------------------------------------------------------------------------
-- Triggers
-- ---------------------------------------------------------------------------

create trigger tk_profiles_updated before update on public.tk_profiles
  for each row execute function public.tk_set_updated_at();
create trigger tk_preferences_updated before update on public.tk_preferences
  for each row execute function public.tk_set_updated_at();
create trigger tk_projects_updated before update on public.tk_projects
  for each row execute function public.tk_set_updated_at();
create trigger tk_goals_updated before update on public.tk_goals
  for each row execute function public.tk_set_updated_at();
create trigger tk_habits_updated before update on public.tk_habits
  for each row execute function public.tk_set_updated_at();
create trigger tk_notes_updated before update on public.tk_notes
  for each row execute function public.tk_set_updated_at();

-- Keeps completed_at in step with status, assigns series ids to recurring
-- tasks and maintains updated_at. Clients never have to manage these fields.
create or replace function public.tk_tasks_before_write()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.status = 'done' then
    if tg_op = 'UPDATE' and old.status = 'done' then
      new.completed_at := coalesce(new.completed_at, old.completed_at, now());
    else
      new.completed_at := now();
    end if;
  else
    new.completed_at := null;
  end if;

  if new.recurrence is not null and new.series_id is null then
    new.series_id := new.id;
  end if;

  if tg_op = 'UPDATE' then
    new.updated_at := now();
  end if;
  return new;
end;
$$;

create trigger tk_tasks_before_write before insert or update on public.tk_tasks
  for each row execute function public.tk_tasks_before_write();

-- Goals: completed_at follows status.
create or replace function public.tk_goals_before_write()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.status = 'completed' then
    new.completed_at := coalesce(new.completed_at, now());
  else
    new.completed_at := null;
  end if;
  return new;
end;
$$;

create trigger tk_goals_before_write before insert or update on public.tk_goals
  for each row execute function public.tk_goals_before_write();

-- Next date of a recurring series after `p_from`.
--   daily/weekly/yearly: fixed steps; monthly keeps the series' day of month
--   (clamped to short months); workdays uses the user's work week.
create or replace function public.tk_next_occurrence(
  p_from date,
  p_rule text,
  p_interval integer,
  p_anchor_day integer,
  p_work_days smallint[]
)
returns date
language plpgsql
immutable
set search_path = ''
as $$
declare
  v_next date;
  v_month_start date;
  v_last_day integer;
  v_guard integer := 0;
begin
  if p_rule = 'daily' then
    return p_from + p_interval;
  elsif p_rule = 'weekly' then
    return p_from + 7 * p_interval;
  elsif p_rule = 'yearly' then
    return (p_from + make_interval(years => p_interval))::date;
  elsif p_rule = 'monthly' then
    v_month_start := (date_trunc('month', p_from) + make_interval(months => p_interval))::date;
    v_last_day := extract(day from (v_month_start + interval '1 month' - interval '1 day'))::integer;
    return v_month_start + (least(coalesce(p_anchor_day, extract(day from p_from)::integer), v_last_day) - 1);
  elsif p_rule = 'workdays' then
    v_next := p_from;
    loop
      v_next := v_next + 1;
      v_guard := v_guard + 1;
      exit when extract(dow from v_next)::smallint = any (coalesce(p_work_days, '{0,1,2,3,4}'::smallint[]))
        or v_guard > 7;
    end loop;
    return v_next;
  end if;
  return null;
end;
$$;

-- When a recurring task is completed, create its next occurrence (with copies
-- of its subtasks, tags, goal links and future reminders). Runs as the user,
-- so RLS still applies. Idempotent thanks to tk_tasks_series_due.
create or replace function public.tk_spawn_next_occurrence()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  v_tz         text;
  v_today      date;
  v_work_days  smallint[];
  v_anchor     integer;
  v_next       date;
  v_shift      integer;
  v_new_id     uuid;
  v_guard      integer := 0;
begin
  select p.timezone into v_tz from public.tk_profiles p where p.id = new.user_id;
  v_today := (now() at time zone coalesce(v_tz, 'Asia/Amman'))::date;

  select pr.work_days into v_work_days from public.tk_preferences pr where pr.user_id = new.user_id;

  select extract(day from t.due_date)::integer into v_anchor
  from public.tk_tasks t where t.id = new.series_id;

  -- Skip occurrences that are already in the past (e.g. a daily task completed late).
  v_next := new.due_date;
  loop
    v_next := public.tk_next_occurrence(v_next, new.recurrence, new.recurrence_interval, v_anchor, v_work_days);
    v_guard := v_guard + 1;
    exit when v_next is null or v_next >= v_today or v_guard > 1000;
  end loop;

  if v_next is null or (new.recurrence_until is not null and v_next > new.recurrence_until) then
    return new;
  end if;

  v_shift := v_next - new.due_date;

  insert into public.tk_tasks (
    user_id, title, description, notes, priority, status, due_date, due_time, start_date,
    scheduled_at, estimated_minutes, category_id, project_id, recurrence, recurrence_interval,
    recurrence_until, series_id, position
  ) values (
    new.user_id, new.title, new.description, new.notes, new.priority, 'todo', v_next, new.due_time,
    new.start_date + v_shift,
    new.scheduled_at + make_interval(days => v_shift),
    new.estimated_minutes, new.category_id, new.project_id, new.recurrence, new.recurrence_interval,
    new.recurrence_until, coalesce(new.series_id, new.id), new.position
  )
  on conflict (series_id, due_date) where series_id is not null do nothing
  returning id into v_new_id;

  if v_new_id is not null then
    insert into public.tk_subtasks (user_id, task_id, title, position)
      select s.user_id, v_new_id, s.title, s.position from public.tk_subtasks s where s.task_id = new.id;
    insert into public.tk_task_tags (user_id, task_id, tag_id)
      select tt.user_id, v_new_id, tt.tag_id from public.tk_task_tags tt where tt.task_id = new.id;
    insert into public.tk_goal_tasks (user_id, goal_id, task_id)
      select gt.user_id, gt.goal_id, v_new_id from public.tk_goal_tasks gt where gt.task_id = new.id;
    insert into public.tk_reminders (user_id, task_id, title, remind_at)
      select r.user_id, v_new_id, r.title, r.remind_at + make_interval(days => v_shift)
      from public.tk_reminders r
      where r.task_id = new.id and r.remind_at + make_interval(days => v_shift) > now();
  end if;

  return new;
end;
$$;

create trigger tk_tasks_spawn_next after update of status on public.tk_tasks
  for each row
  when (new.status = 'done' and old.status is distinct from 'done' and new.recurrence is not null)
  execute function public.tk_spawn_next_occurrence();

-- ---------------------------------------------------------------------------
-- First-visit setup: profile, preferences, starter categories and projects.
-- SECURITY INVOKER: it can only ever write rows owned by the caller.
-- ---------------------------------------------------------------------------

create or replace function public.tk_bootstrap(p_full_name text default null, p_timezone text default 'Asia/Amman')
returns void
language plpgsql
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_tz  text := case when public.tk_is_valid_timezone(p_timezone) then p_timezone else 'Asia/Amman' end;
begin
  if v_uid is null then
    raise exception 'Not authenticated' using errcode = '42501';
  end if;

  insert into public.tk_profiles (id, full_name, timezone)
  values (v_uid, nullif(left(btrim(coalesce(p_full_name, '')), 100), ''), v_tz)
  on conflict (id) do nothing;

  if not found then
    return; -- already set up
  end if;

  insert into public.tk_preferences (user_id) values (v_uid) on conflict (user_id) do nothing;

  insert into public.tk_categories (user_id, name, color, icon, position) values
    (v_uid, 'University',       'blue',   'graduation-cap', 0),
    (v_uid, 'Programming',      'indigo', 'code',           1),
    (v_uid, 'Startup',          'orange', 'rocket',         2),
    (v_uid, 'Career',           'teal',   'briefcase',      3),
    (v_uid, 'Learning',         'violet', 'book-open',      4),
    (v_uid, 'Personal',         'pink',   'user',           5),
    (v_uid, 'Health & Fitness', 'green',  'dumbbell',       6),
    (v_uid, 'Administrative',   'slate',  'file-text',      7)
  on conflict do nothing;

  insert into public.tk_projects (user_id, name, description, color, icon, position) values
    (v_uid, 'University',                'Courses, assignments, studying and exams.',          'blue',   'graduation-cap', 0),
    (v_uid, 'Workly Startup',            'Product, customers and business development.',       'orange', 'rocket',         1),
    (v_uid, 'Programming & Development', 'Side projects and engineering practice.',            'indigo', 'code',           2),
    (v_uid, 'Certifications & Learning', 'Courses, certifications and technical study.',       'violet', 'award',          3),
    (v_uid, 'Career Development',        'CV, internships, networking and interviews.',        'teal',   'briefcase',      4),
    (v_uid, 'Personal Responsibilities', 'Home, family, errands and paperwork.',               'pink',   'home',           5)
  on conflict do nothing;
end;
$$;

-- ---------------------------------------------------------------------------
-- Row Level Security
-- ---------------------------------------------------------------------------

alter table public.tk_profiles          enable row level security;
alter table public.tk_preferences       enable row level security;
alter table public.tk_categories        enable row level security;
alter table public.tk_projects          enable row level security;
alter table public.tk_tags              enable row level security;
alter table public.tk_goals             enable row level security;
alter table public.tk_tasks             enable row level security;
alter table public.tk_subtasks          enable row level security;
alter table public.tk_task_tags         enable row level security;
alter table public.tk_goal_tasks        enable row level security;
alter table public.tk_habits            enable row level security;
alter table public.tk_habit_completions enable row level security;
alter table public.tk_notes             enable row level security;
alter table public.tk_note_tags         enable row level security;
alter table public.tk_focus_sessions    enable row level security;
alter table public.tk_reminders         enable row level security;
alter table public.tk_notifications     enable row level security;

-- Profiles are keyed by id rather than user_id.
create policy "tk_profiles_select_own" on public.tk_profiles for select to authenticated
  using ((select auth.uid()) = id);
create policy "tk_profiles_insert_own" on public.tk_profiles for insert to authenticated
  with check ((select auth.uid()) = id);
create policy "tk_profiles_update_own" on public.tk_profiles for update to authenticated
  using ((select auth.uid()) = id) with check ((select auth.uid()) = id);

-- Owner-only CRUD for every user_id table.
do $$
declare
  t text;
begin
  foreach t in array array[
    'tk_preferences', 'tk_categories', 'tk_projects', 'tk_tags', 'tk_goals', 'tk_tasks',
    'tk_subtasks', 'tk_task_tags', 'tk_goal_tasks', 'tk_habits', 'tk_habit_completions',
    'tk_notes', 'tk_note_tags', 'tk_focus_sessions', 'tk_reminders'
  ] loop
    execute format('create policy %I on public.%I for select to authenticated using ((select auth.uid()) = user_id)', t || '_select_own', t);
    execute format('create policy %I on public.%I for insert to authenticated with check ((select auth.uid()) = user_id)', t || '_insert_own', t);
    execute format('create policy %I on public.%I for update to authenticated using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id)', t || '_update_own', t);
    execute format('create policy %I on public.%I for delete to authenticated using ((select auth.uid()) = user_id)', t || '_delete_own', t);
  end loop;
end;
$$;

-- Notifications are written only by the reminder job; users read, mark read and delete.
create policy "tk_notifications_select_own" on public.tk_notifications for select to authenticated
  using ((select auth.uid()) = user_id);
create policy "tk_notifications_update_own" on public.tk_notifications for update to authenticated
  using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
create policy "tk_notifications_delete_own" on public.tk_notifications for delete to authenticated
  using ((select auth.uid()) = user_id);

-- ---------------------------------------------------------------------------
-- Grants: nothing for anon; least privilege for authenticated.
-- ---------------------------------------------------------------------------

do $$
declare
  t text;
begin
  foreach t in array array[
    'tk_profiles', 'tk_preferences', 'tk_categories', 'tk_projects', 'tk_tags', 'tk_goals',
    'tk_tasks', 'tk_subtasks', 'tk_task_tags', 'tk_goal_tasks', 'tk_habits',
    'tk_habit_completions', 'tk_notes', 'tk_note_tags', 'tk_focus_sessions', 'tk_reminders',
    'tk_notifications'
  ] loop
    execute format('revoke all on table public.%I from anon, authenticated', t);
    execute format('grant select, insert, update, delete on table public.%I to authenticated', t);
  end loop;
end;
$$;

revoke insert on table public.tk_notifications from authenticated;
revoke delete on table public.tk_profiles from authenticated;
revoke update on table public.tk_notifications from authenticated;
grant update (read_at) on table public.tk_notifications to authenticated;

revoke execute on function public.tk_bootstrap(text, text) from public, anon;
grant execute on function public.tk_bootstrap(text, text) to authenticated;
revoke execute on function public.tk_spawn_next_occurrence() from public, anon, authenticated;
revoke execute on function public.tk_tasks_before_write() from public, anon, authenticated;
revoke execute on function public.tk_goals_before_write() from public, anon, authenticated;
revoke execute on function public.tk_set_updated_at() from public, anon, authenticated;
