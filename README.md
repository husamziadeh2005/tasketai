# Tasketai

A personal productivity app: tasks, calendar time blocking, projects, goals, habits, Pomodoro focus sessions, notes, analytics and a daily plan built from your own deadlines and priorities.

Built with Next.js (App Router), TypeScript, Tailwind CSS, shadcn/ui and Supabase (Auth, Postgres with Row Level Security, pg_cron).

Live: https://tasketai.vercel.app

## Features

| Area | What it does |
| --- | --- |
| My Day | Greeting, progress ring, today's time-block strip with a live "now" line, a suggested order for today with the reason for each position, capacity check, overdue list, high-priority tasks, habits, reminders, quick capture and a week overview. |
| Tasks | Title, description, notes, priority, status, due date and time, start date, time block, estimate and actual time, project, category, tags, subtasks, reminders, recurrence, goal links. Create, edit, duplicate, complete, delete with confirmation, bulk actions, drag-and-drop ordering. Views: Today, Upcoming, Overdue, My priorities, All, Completed. Search, filters and sorting. Natural-language quick add (`Read chapter 4 tomorrow 8pm !high #University ~45m`). |
| Calendar | Month, week and day views. Drag tasks between days or onto time slots to block time. Recurring tasks show their next occurrences as previews. Days over your capacity are flagged. |
| Projects | Six starter projects, progress, deadlines, overdue counts, a detail page with the project's tasks and notes. |
| Goals | Daily, weekly, monthly and long-term goals; progress from linked tasks or set manually. |
| Habits | Scheduled weekdays, ticks for the last 7 days (backfill up to 60 days), streaks, 12-week history, 30-day rate. |
| Focus | Pomodoro timer with custom durations, linked to a task, survives reloads, saves every session (full or partial) and adds the time to the task. |
| Notes | Search, project/category/tag filters, pinning, links to projects and tasks, quick capture from My Day. |
| Notifications | Due soon, overdue, task reminders, morning plan, evening review and habit reminders. Created by a database job every 5 minutes, so they don't depend on a browser being open. Each type can be turned off in Settings. |
| Analytics | Throughput, focus time, overdue trend, priority breakdown, best weekdays, projects, categories, estimate accuracy, habit consistency and deadlines met. Computed only from your data. Every chart has a table view. |
| Daily review | What got done, what didn't (move it to tomorrow in one click), a suggested plan for tomorrow and a reflection saved to Notes. |
| Settings | Name, time zone (default Asia/Amman), work hours and days, daily capacity, focus durations, notification preferences, categories and tags, theme, password. |

Nothing is moved, rescheduled or deleted automatically. Every change to your plan happens only when you click.

## Tech stack

- Next.js 16 (App Router, Server Components, Server Actions, `src/proxy.ts` for session refresh)
- React 19, TypeScript (strict)
- Tailwind CSS 4, shadcn/ui on Base UI, Lucide icons
- React Hook Form and Zod for forms and validation (Zod also validates every Server Action input)
- Supabase: Auth (email and password), Postgres with RLS, pg_cron
- Recharts, date-fns with `@date-fns/tz`, dnd-kit, sonner, next-themes
- Vitest for unit and database (RLS) tests, ESLint, Prettier

## Getting started

Requirements: Node.js 22 or later and a Supabase project.

```bash
git clone https://github.com/husamziadeh2005/tasketai.git
cd tasketai
npm install
cp .env.example .env.local   # then fill in the values
npm run dev                  # http://localhost:3000
```

### Environment variables

| Name | Where to find it | Notes |
| --- | --- | --- |
| `NEXT_PUBLIC_SUPABASE_URL` | Supabase dashboard, Project Settings, API | Public. |
| `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | Supabase dashboard, API Keys (publishable key, `sb_publishable_…`) | Public by design; every table is protected by RLS. |
| `NEXT_PUBLIC_SITE_URL` | The app's public origin, e.g. `https://your-app.vercel.app` | Used in password-reset links. |

The app never uses the service-role or secret key. Don't add one.

## Database

The schema lives in `supabase/migrations/` and is applied in filename order:

1. `…0001_tasketai_schema.sql`: tables, triggers, functions, RLS policies and grants
2. `…0002_tasketai_notifications_job.sql`: the notification job (pg_cron, every 5 minutes)
3. `…0003_tasketai_fk_indexes.sql`: indexes for foreign keys
4. `…0004_tasketai_seed_names.sql`: starter project and category names

Apply them with the Supabase CLI (`supabase link` then `supabase db push`), or paste them in order into the SQL editor. The pg_cron extension must be enabled (Database, Extensions).

Design notes:

- Every table is prefixed `tk_`, so Tasketai can share a Supabase project with other apps.
- Every table has RLS enabled. Policies are `TO authenticated` and check `(select auth.uid()) = user_id` for select, insert, update (with `WITH CHECK`) and delete.
- References between a user's rows use composite foreign keys `(id, user_id)`, so a row can never point at another user's project, task, tag, habit or goal, even with a guessed id.
- Users can't create notifications, delete their profile or call internal functions. The notification job runs in a private schema that the Data API doesn't expose.
- There are no triggers on `auth.users`. On first sign-in the app calls `tk_bootstrap()`, which creates the profile, preferences, 8 categories and 6 starter projects. It is idempotent.
- Completing a recurring task creates the next occurrence in the database (one per series per date).

### Supabase Auth settings

In Authentication, Sign In / Providers, Email:

- Turn off **Confirm email**. Sign-up then signs the user in immediately, as the app expects.

In Authentication, URL Configuration, add the app's URLs to **Redirect URLs** so password-reset links work:

```
https://<your-domain>/auth/confirm
http://localhost:3000/auth/confirm
```

Supabase's built-in email service only delivers to members of your Supabase organisation and is rate-limited. For password-reset emails to reach any address, configure custom SMTP (Authentication, Emails, SMTP settings).

Recommended: turn on leaked-password protection (Authentication, Attack Protection).

## Scripts

| Command | What it does |
| --- | --- |
| `npm run dev` | Development server |
| `npm run build` / `npm start` | Production build and server |
| `npm run typecheck` | TypeScript check |
| `npm run lint` | ESLint |
| `npm run format` / `npm run format:check` | Prettier |
| `npm test` | Unit tests (dates, planning and scoring, quick add, habits, analytics, calendar layout) |
| `npm run test:rls` | Database tests against the real project (see below) |

### RLS tests

`npm run test:rls` signs up two throwaway accounts (`tasketai-rls-…@example.com`) with the publishable key and checks that:

- signed-out requests can't read or write anything
- one account can't read, change, delete or take over the other's rows
- cross-account references fail on the composite foreign keys
- restricted operations are refused
- recurring tasks spawn their next occurrence for the right user

Afterwards, delete the test accounts in the SQL editor:

```sql
delete from auth.users where email like 'tasketai-rls-%@example.com';
```

## Deployment (Vercel)

1. Import the GitHub repository in Vercel (framework preset: Next.js).
2. Add the three environment variables above for Production and Preview. Set `NEXT_PUBLIC_SITE_URL` to the production URL.
3. In Project Settings, Functions, set the region to the one closest to your Supabase project (the live app uses `fra1` for a Frankfurt database).
4. Deploy. Once the repository is connected in Project Settings, Git, every push to `main` deploys to production.
5. Add `https://<production-domain>/auth/confirm` to Supabase Redirect URLs.

The live project (`tasketai` on Vercel) is not connected to the repository yet, because the Vercel GitHub App was not given access to it. Until it is, pushes do not deploy. To connect it: on GitHub, go to Settings, Applications, Vercel, Configure, and add `tasketai` to the repositories. Then in Vercel go to the project, Settings, Git, and connect `husamziadeh2005/tasketai`. In the meantime, deploy from your machine with the Vercel CLI: run `npx vercel link` once (pick the `tasketai` project), then `npx vercel --prod`. The dashboard's Redeploy button rebuilds the same commit, so it does not pick up new pushes.

## Project structure

```
src/
  app/
    (auth)/            sign in, sign up, forgot and reset password
    (app)/             signed-in pages: dashboard, tasks, calendar, projects, goals,
                       habits, focus, notes, analytics, review, settings
    actions/           Server Actions (auth, tasks, organize, planning, notes, account)
    auth/confirm/      email link handler (password recovery)
  components/          UI by feature; ui/ holds the shadcn components
  lib/
    domain/            pure logic with unit tests: dates and time zones, scoring and
                       planning, quick add, habits, analytics, calendar layout
    data/              server-side queries and the session helper
    supabase/          browser, server and proxy clients
    validation/        Zod schemas and the action result type
  proxy.ts             refreshes the session and protects routes
  types/database.ts    table types
supabase/migrations/   database schema
tests/rls/             database (RLS) tests
```

## Maintenance

- **Schema changes**: add a new numbered file in `supabase/migrations/`, apply it, keep every new table prefixed `tk_` with RLS enabled and `TO authenticated` ownership policies, then extend `tests/rls` and run `npm run test:rls`.
- **Before each push**: `npm run typecheck && npm run lint && npm test && npm run build`.
- **Notification job**: check runs with `select * from cron.job_run_details where jobid = (select jobid from cron.job where jobname = 'tasketai-notifications') order by start_time desc limit 20;`. Read notifications are removed after 30 days, all after 120.
- **Dependencies**: versions are pinned in `package.json` and `package-lock.json`. Upgrade deliberately and re-run the checks above.
- **Secrets**: `.env*` files are git-ignored (except `.env.example`). Keep the Supabase secret key out of this app entirely.
