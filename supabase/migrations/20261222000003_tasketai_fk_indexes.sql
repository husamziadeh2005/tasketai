-- Covering indexes for the composite (child_id, user_id) foreign keys and the
-- user_id foreign keys, so cascades and owner-scoped lookups stay index-backed.

drop index if exists public.tk_tasks_project;
drop index if exists public.tk_tasks_category;
create index tk_tasks_project on public.tk_tasks (project_id, user_id);
create index tk_tasks_category on public.tk_tasks (category_id, user_id);

drop index if exists public.tk_subtasks_task;
create index tk_subtasks_task on public.tk_subtasks (task_id, user_id);
create index tk_subtasks_user on public.tk_subtasks (user_id);

drop index if exists public.tk_task_tags_tag;
create index tk_task_tags_tag on public.tk_task_tags (tag_id, user_id);
create index tk_task_tags_task on public.tk_task_tags (task_id, user_id);
create index tk_task_tags_user on public.tk_task_tags (user_id);

drop index if exists public.tk_goal_tasks_task;
create index tk_goal_tasks_task on public.tk_goal_tasks (task_id, user_id);
create index tk_goal_tasks_goal on public.tk_goal_tasks (goal_id, user_id);
create index tk_goal_tasks_user on public.tk_goal_tasks (user_id);

create index tk_goals_user on public.tk_goals (user_id, status);
create index tk_habits_user on public.tk_habits (user_id, archived);
create index tk_habit_completions_habit on public.tk_habit_completions (habit_id, user_id);

drop index if exists public.tk_notes_project;
drop index if exists public.tk_notes_task;
drop index if exists public.tk_notes_category;
create index tk_notes_project on public.tk_notes (project_id, user_id);
create index tk_notes_task on public.tk_notes (task_id, user_id);
create index tk_notes_category on public.tk_notes (category_id, user_id);

drop index if exists public.tk_note_tags_tag;
create index tk_note_tags_tag on public.tk_note_tags (tag_id, user_id);
create index tk_note_tags_note on public.tk_note_tags (note_id, user_id);
create index tk_note_tags_user on public.tk_note_tags (user_id);

drop index if exists public.tk_focus_sessions_task;
create index tk_focus_sessions_task on public.tk_focus_sessions (task_id, user_id);

drop index if exists public.tk_reminders_task;
create index tk_reminders_task on public.tk_reminders (task_id, user_id);

drop index if exists public.tk_notifications_task;
create index tk_notifications_task on public.tk_notifications (task_id, user_id);
