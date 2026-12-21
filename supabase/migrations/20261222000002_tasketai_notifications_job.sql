-- =============================================================================
-- Tasketai — server-side reminders and notifications
--
-- tk_private.process_notifications() runs every 5 minutes from pg_cron, inside
-- the database, so reminders fire whether or not any browser is open.
-- Every notification has a per-user dedupe_key, so re-runs never duplicate.
-- The function lives in a schema that is not exposed through the Data API and
-- only the postgres role (the cron job owner) may execute it.
-- =============================================================================

create extension if not exists pg_cron with schema pg_catalog;
grant usage on schema cron to postgres;

create or replace function tk_private.process_notifications()
returns void
language plpgsql
set search_path = ''
as $$
begin
  -- 1. Explicit reminders that are due.
  with due as (
    update public.tk_reminders r
       set sent_at = now()
     where r.sent_at is null
       and r.remind_at <= now()
    returning r.id, r.user_id, r.task_id, r.title
  )
  insert into public.tk_notifications (user_id, kind, title, body, link, task_id, dedupe_key)
  select d.user_id, 'reminder', left('Reminder: ' || d.title, 200), null,
         case when d.task_id is null then '/dashboard' else '/tasks?task=' || d.task_id end,
         d.task_id, 'reminder:' || d.id
    from due d
  on conflict (user_id, dedupe_key) do nothing;

  -- 2. Deadlines coming up within the user's lead time.
  insert into public.tk_notifications (user_id, kind, title, body, link, task_id, dedupe_key)
  select t.user_id, 'deadline', left('Due soon: ' || t.title, 200),
         'Due ' || to_char(t.due_date, 'Dy DD Mon') || coalesce(' at ' || to_char(t.due_time, 'HH24:MI'), ''),
         '/tasks?task=' || t.id, t.id, 'deadline:' || t.id || ':' || t.due_date
    from public.tk_tasks t
    join public.tk_preferences p on p.user_id = t.user_id
    join public.tk_profiles pr on pr.id = t.user_id
   where p.notify_deadlines
     and t.status not in ('done', 'cancelled')
     and t.due_date is not null
     and ((t.due_date + coalesce(t.due_time, time '23:59')) at time zone pr.timezone)
         between now() and now() + make_interval(hours => p.deadline_lead_hours)
  on conflict (user_id, dedupe_key) do nothing;

  -- 3. Tasks that just became overdue (looks back 14 days so a new user is not flooded).
  insert into public.tk_notifications (user_id, kind, title, body, link, task_id, dedupe_key)
  select t.user_id, 'overdue', left('Overdue: ' || t.title, 200),
         'Was due ' || to_char(t.due_date, 'Dy DD Mon') || coalesce(' at ' || to_char(t.due_time, 'HH24:MI'), ''),
         '/tasks?task=' || t.id, t.id, 'overdue:' || t.id || ':' || t.due_date
    from public.tk_tasks t
    join public.tk_preferences p on p.user_id = t.user_id
    join public.tk_profiles pr on pr.id = t.user_id
   where p.notify_overdue
     and t.status not in ('done', 'cancelled')
     and t.due_date is not null
     and ((t.due_date + coalesce(t.due_time, time '23:59')) at time zone pr.timezone) < now()
     and t.due_date >= ((now() at time zone pr.timezone)::date - 14)
  on conflict (user_id, dedupe_key) do nothing;

  -- 4. Morning planning prompt (within 4 hours after the chosen time).
  insert into public.tk_notifications (user_id, kind, title, body, link, dedupe_key)
  select u.user_id, 'daily_planning', 'Plan your day',
         case
           when u.today_count = 0 and u.overdue_count = 0 then 'Nothing is scheduled yet. Pick what matters today.'
           else u.today_count || ' task' || case when u.today_count = 1 then '' else 's' end || ' due today'
                || case when u.overdue_count > 0 then ', ' || u.overdue_count || ' overdue' else '' end || '.'
         end,
         '/dashboard', 'planning:' || u.local_date
    from (
      select p.user_id,
             (now() at time zone pr.timezone)::date as local_date,
             (now() at time zone pr.timezone) as local_now,
             p.daily_planning_time,
             (select count(*) from public.tk_tasks t
               where t.user_id = p.user_id and t.status not in ('done', 'cancelled')
                 and t.due_date = (now() at time zone pr.timezone)::date) as today_count,
             (select count(*) from public.tk_tasks t
               where t.user_id = p.user_id and t.status not in ('done', 'cancelled')
                 and t.due_date < (now() at time zone pr.timezone)::date) as overdue_count
        from public.tk_preferences p
        join public.tk_profiles pr on pr.id = p.user_id
       where p.notify_daily_planning
    ) u
   where u.local_now >= u.local_date + u.daily_planning_time
     and u.local_now < u.local_date + u.daily_planning_time + interval '4 hours'
  on conflict (user_id, dedupe_key) do nothing;

  -- 5. Evening review prompt.
  insert into public.tk_notifications (user_id, kind, title, body, link, dedupe_key)
  select p.user_id, 'daily_review', 'Review your day',
         'See what you finished and set priorities for tomorrow.',
         '/review', 'review:' || (now() at time zone pr.timezone)::date
    from public.tk_preferences p
    join public.tk_profiles pr on pr.id = p.user_id
   where p.notify_daily_review
     and (now() at time zone pr.timezone) >= (now() at time zone pr.timezone)::date + p.daily_review_time
     and (now() at time zone pr.timezone) < (now() at time zone pr.timezone)::date + p.daily_review_time + interval '3 hours'
  on conflict (user_id, dedupe_key) do nothing;

  -- 6. Habit reminders for habits scheduled today and not yet done.
  insert into public.tk_notifications (user_id, kind, title, body, link, dedupe_key)
  select h.user_id, 'habit', left('Habit: ' || h.name, 200), 'Keep your streak going today.',
         '/habits', 'habit:' || h.id || ':' || (now() at time zone pr.timezone)::date
    from public.tk_habits h
    join public.tk_preferences p on p.user_id = h.user_id
    join public.tk_profiles pr on pr.id = h.user_id
   where p.notify_habits
     and not h.archived
     and h.reminder_time is not null
     and extract(dow from (now() at time zone pr.timezone))::smallint = any (h.days_of_week)
     and (now() at time zone pr.timezone) >= (now() at time zone pr.timezone)::date + h.reminder_time
     and (now() at time zone pr.timezone) < (now() at time zone pr.timezone)::date + h.reminder_time + interval '3 hours'
     and not exists (
       select 1 from public.tk_habit_completions c
        where c.habit_id = h.id and c.completed_on = (now() at time zone pr.timezone)::date
     )
  on conflict (user_id, dedupe_key) do nothing;

  -- 7. Housekeeping: keep the notification list short.
  delete from public.tk_notifications
   where (read_at is not null and read_at < now() - interval '30 days')
      or created_at < now() - interval '120 days';
end;
$$;

revoke all on function tk_private.process_notifications() from public, anon, authenticated;

-- (Re)schedule the job idempotently.
do $$
begin
  if exists (select 1 from cron.job where jobname = 'tasketai-notifications') then
    perform cron.unschedule('tasketai-notifications');
  end if;
  perform cron.schedule('tasketai-notifications', '*/5 * * * *', 'select tk_private.process_notifications()');
end;
$$;
