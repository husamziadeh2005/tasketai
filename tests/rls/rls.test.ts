/**
 * Row Level Security tests against the real database.
 *
 * Creates two throwaway accounts (email prefix "tasketai-rls-") through the
 * normal sign-up API and checks that neither can read, change or reference
 * the other's data, and that signed-out requests get nothing. Only the
 * publishable key is used. Delete the accounts afterwards (see README).
 */
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
if (!url || !key) throw new Error("Set NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY (e.g. in .env.local).");

const client = () => createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
const run = `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
const password = `Rls-${crypto.randomUUID()}`;

async function signUp(label: string): Promise<{ db: SupabaseClient; id: string }> {
  const db = client();
  const { data, error } = await db.auth.signUp({ email: `tasketai-rls-${label}-${run}@example.com`, password });
  if (error) throw error;
  if (!data.session || !data.user) throw new Error("Sign-up returned no session: email confirmation must be off.");
  const boot = await db.rpc("tk_bootstrap", { p_full_name: `RLS ${label}`, p_timezone: "Asia/Amman" });
  if (boot.error) throw boot.error;
  return { db, id: data.user.id };
}

let a: { db: SupabaseClient; id: string };
let b: { db: SupabaseClient; id: string };
const anon = client();
const ids: Record<string, string> = {};

beforeAll(async () => {
  a = await signUp("a");
  b = await signUp("b");

  const project = await a.db.from("tk_projects").select("id").eq("name", "University").single();
  ids.project = project.data!.id;
  const category = await a.db.from("tk_categories").select("id").limit(1).single();
  ids.category = category.data!.id;
  const task = await a.db
    .from("tk_tasks")
    .insert({ title: "A's private task", project_id: ids.project, due_date: "2026-12-30" })
    .select("id")
    .single();
  if (task.error) throw task.error;
  ids.task = task.data.id;
  const note = await a.db.from("tk_notes").insert({ title: "A's note", content: "secret" }).select("id").single();
  ids.note = note.data!.id;
  const tag = await a.db.from("tk_tags").insert({ name: "a-tag" }).select("id").single();
  ids.tag = tag.data!.id;
  const habit = await a.db.from("tk_habits").insert({ name: "A's habit" }).select("id").single();
  if (habit.error) throw habit.error;
  ids.habit = habit.data.id;
  const goal = await a.db.from("tk_goals").insert({ title: "A's goal", horizon: "weekly" }).select("id").single();
  ids.goal = goal.data!.id;
});

afterAll(async () => {
  await a?.db.auth.signOut();
  await b?.db.auth.signOut();
});

describe("bootstrap", () => {
  it("seeds each new account with its own projects and categories", async () => {
    const projects = await b.db.from("tk_projects").select("name, user_id");
    expect(projects.error).toBeNull();
    expect(projects.data!.map((p) => p.name).sort()).toEqual(
      [
        "Career Development",
        "Certifications and Learning",
        "Personal Responsibilities",
        "Programming and Development",
        "University",
        "Workly Startup",
      ].sort(),
    );
    expect(projects.data!.every((p) => p.user_id === b.id)).toBe(true);

    const categories = await b.db.from("tk_categories").select("name");
    expect(categories.data).toHaveLength(8);
  });

  it("is idempotent", async () => {
    const again = await b.db.rpc("tk_bootstrap", { p_full_name: "Changed", p_timezone: "UTC" });
    expect(again.error).toBeNull();
    const projects = await b.db.from("tk_projects").select("id");
    expect(projects.data).toHaveLength(6);
  });
});

describe("signed-out requests", () => {
  const tables = ["tk_tasks", "tk_projects", "tk_notes", "tk_profiles", "tk_preferences", "tk_habits", "tk_notifications", "tk_focus_sessions"];

  it.each(tables)("cannot read %s", async (table) => {
    const { data, error } = await anon.from(table).select("*").limit(1);
    // Either refused outright or (never) an empty set: no rows can leak.
    expect(error?.code === "42501" || (data ?? []).length === 0).toBe(true);
    expect(error?.code).toBe("42501");
  });

  it("cannot insert", async () => {
    const { error } = await anon.from("tk_tasks").insert({ title: "anon", user_id: a.id });
    expect(error?.code).toBe("42501");
  });

  it("cannot run bootstrap", async () => {
    const { error } = await anon.rpc("tk_bootstrap", {});
    expect(error).not.toBeNull();
  });
});

describe("cross-account isolation", () => {
  const owned: [string, string][] = [
    ["tk_tasks", "task"],
    ["tk_projects", "project"],
    ["tk_categories", "category"],
    ["tk_notes", "note"],
    ["tk_tags", "tag"],
    ["tk_habits", "habit"],
    ["tk_goals", "goal"],
  ];

  it.each(owned)("B cannot see A's row in %s", async (table, k) => {
    const { data, error } = await b.db.from(table).select("id").eq("id", ids[k]);
    expect(error).toBeNull();
    expect(data).toEqual([]);
  });

  it("B sees none of A's rows when listing", async () => {
    const tasks = await b.db.from("tk_tasks").select("user_id");
    expect((tasks.data ?? []).every((t) => t.user_id === b.id)).toBe(true);
    const profiles = await b.db.from("tk_profiles").select("id");
    expect(profiles.data!.map((p) => p.id)).toEqual([b.id]);
  });

  it("B cannot update or delete A's task", async () => {
    const upd = await b.db.from("tk_tasks").update({ title: "hijacked" }).eq("id", ids.task).select("id");
    expect(upd.data ?? []).toEqual([]);
    const del = await b.db.from("tk_tasks").delete().eq("id", ids.task).select("id");
    expect(del.data ?? []).toEqual([]);

    const mine = await a.db.from("tk_tasks").select("title").eq("id", ids.task).single();
    expect(mine.data?.title).toBe("A's private task");
  });

  it("B cannot insert rows owned by A", async () => {
    const { error } = await b.db.from("tk_tasks").insert({ title: "planted", user_id: a.id });
    expect(error?.code).toBe("42501");
  });

  it("A cannot hand a row over to B", async () => {
    const { data, error } = await a.db.from("tk_tasks").update({ user_id: b.id }).eq("id", ids.task).select("id");
    expect(error?.code === "42501" || (data ?? []).length === 0).toBe(true);
    const still = await a.db.from("tk_tasks").select("user_id").eq("id", ids.task).single();
    expect(still.data?.user_id).toBe(a.id);
  });
});

describe("references across accounts", () => {
  it("B cannot file a task under A's project", async () => {
    const { error } = await b.db.from("tk_tasks").insert({ title: "x", project_id: ids.project });
    expect(error?.code).toBe("23503");
  });

  it("B cannot use A's category on a note", async () => {
    const { error } = await b.db.from("tk_notes").insert({ title: "x", category_id: ids.category });
    expect(error?.code).toBe("23503");
  });

  it("B cannot add a subtask to A's task", async () => {
    const { error } = await b.db.from("tk_subtasks").insert({ task_id: ids.task, title: "x" });
    expect(error?.code).toBe("23503");
  });

  it("B cannot tag A's task or link it to a goal", async () => {
    const own = await b.db.from("tk_tags").insert({ name: "b-tag" }).select("id").single();
    const tagLink = await b.db.from("tk_task_tags").insert({ task_id: ids.task, tag_id: own.data!.id });
    expect(tagLink.error?.code).toBe("23503");

    const goal = await b.db.from("tk_goals").insert({ title: "B goal", horizon: "daily" }).select("id").single();
    const goalLink = await b.db.from("tk_goal_tasks").insert({ goal_id: goal.data!.id, task_id: ids.task });
    expect(goalLink.error?.code).toBe("23503");
  });

  it("B cannot log completions or focus time against A's habit or task", async () => {
    const done = await b.db.from("tk_habit_completions").insert({ habit_id: ids.habit, completed_on: "2026-12-22" });
    expect(done.error?.code).toBe("23503");
    const focus = await b.db.from("tk_focus_sessions").insert({
      task_id: ids.task,
      kind: "focus",
      started_at: new Date(Date.now() - 25 * 60_000).toISOString(),
      ended_at: new Date().toISOString(),
      planned_minutes: 25,
      duration_seconds: 1500,
      completed: true,
    });
    expect(focus.error?.code).toBe("23503");
  });
});

describe("restricted operations", () => {
  it("users cannot create notifications (only the scheduler does)", async () => {
    const { error } = await a.db.from("tk_notifications").insert({ kind: "system", title: "fake", dedupe_key: "x" });
    expect(error?.code).toBe("42501");
  });

  it("users cannot delete their profile row directly", async () => {
    const { error } = await a.db.from("tk_profiles").delete().eq("id", a.id);
    expect(error?.code).toBe("42501");
  });

  it("users cannot run internal functions", async () => {
    const { error } = await a.db.rpc("tk_spawn_next_occurrence");
    expect(error).not.toBeNull();
  });
});

describe("recurring tasks", () => {
  it("completing a recurring task creates the next occurrence for the same user", async () => {
    const created = await a.db
      .from("tk_tasks")
      .insert({ title: "Weekly review", due_date: "2026-12-21", recurrence: "weekly" })
      .select("id")
      .single();
    expect(created.error).toBeNull();
    const done = await a.db.from("tk_tasks").update({ status: "done", completed_at: new Date().toISOString() }).eq("id", created.data!.id);
    expect(done.error).toBeNull();

    const next = await a.db.from("tk_tasks").select("due_date, status, user_id").eq("title", "Weekly review").eq("status", "todo");
    expect(next.data).toEqual([{ due_date: "2026-12-28", status: "todo", user_id: a.id }]);
  });
});
