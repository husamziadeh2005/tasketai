-- Use the exact names from the product brief for seeded projects and categories
-- ("and" rather than "&"), and rename rows already seeded with the old names.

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
    (v_uid, 'Health and Fitness', 'green', 'dumbbell',     6),
    (v_uid, 'Administrative',   'slate',  'file-text',      7)
  on conflict do nothing;

  insert into public.tk_projects (user_id, name, description, color, icon, position) values
    (v_uid, 'University',                'Courses, assignments, studying and exams.',          'blue',   'graduation-cap', 0),
    (v_uid, 'Workly Startup',            'Product, customers and business development.',       'orange', 'rocket',         1),
    (v_uid, 'Programming and Development', 'Side projects and engineering practice.',            'indigo', 'code',           2),
    (v_uid, 'Certifications and Learning', 'Courses, certifications and technical study.',       'violet', 'award',          3),
    (v_uid, 'Career Development',        'CV, internships, networking and interviews.',        'teal',   'briefcase',      4),
    (v_uid, 'Personal Responsibilities', 'Home, family, errands and paperwork.',               'pink',   'home',           5)
  on conflict do nothing;
end;
$$;

update public.tk_projects set name = 'Programming and Development' where name = 'Programming & Development';
update public.tk_projects set name = 'Certifications and Learning' where name = 'Certifications & Learning';
update public.tk_categories set name = 'Health and Fitness' where name = 'Health & Fitness';

revoke execute on function public.tk_bootstrap(text, text) from public, anon;
grant execute on function public.tk_bootstrap(text, text) to authenticated;
