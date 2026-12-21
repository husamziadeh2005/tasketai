"use server";

import { revalidatePath } from "next/cache";
import { getUserContext } from "@/lib/data/session";
import { dbError, invalid, type ActionResult } from "@/lib/validation/action-result";
import { categorySchema, idSchema, projectSchema, tagSchema } from "@/lib/validation/schemas";

const refresh = () => revalidatePath("/", "layout");
const notFound = (what: string): ActionResult<never> => ({ ok: false, error: `That ${what} no longer exists.` });

function duplicateName(error: { code?: string } | null, what: string): ActionResult<never> | null {
  return error?.code === "23505"
    ? { ok: false, error: `You already have a ${what} with that name.`, fieldErrors: { name: "Name already used" } }
    : null;
}

// ---------------------------------------------------------------------------
// Projects
// ---------------------------------------------------------------------------

export async function saveProject(id: string | null, raw: unknown): Promise<ActionResult<{ id: string }>> {
  if (id !== null && !idSchema.safeParse(id).success) return notFound("project");
  const parsed = projectSchema.safeParse(raw);
  if (!parsed.success) return invalid(parsed.error);
  const { supabase, userId } = await getUserContext();
  const v = parsed.data;
  const row = {
    name: v.name,
    description: v.description,
    color: v.color,
    icon: v.icon,
    status: v.status,
    start_date: v.startDate,
    deadline: v.deadline,
    notes: v.notes,
  };
  const query = id
    ? supabase.from("tk_projects").update(row).eq("user_id", userId).eq("id", id).select("id").maybeSingle()
    : supabase
        .from("tk_projects")
        .insert({ ...row, user_id: userId, position: Math.floor(Date.now() / 1000) })
        .select("id")
        .single();
  const { data, error } = await query;
  if (error) return duplicateName(error, "project") ?? dbError(error, "Could not save the project.");
  if (!data) return notFound("project");
  refresh();
  return { ok: true, message: id ? "Project saved" : "Project created", data: { id: data.id } };
}

export async function setProjectStatus(id: string, status: "active" | "on_hold" | "completed" | "archived"): Promise<ActionResult> {
  if (!idSchema.safeParse(id).success || !["active", "on_hold", "completed", "archived"].includes(status)) return notFound("project");
  const { supabase, userId } = await getUserContext();
  const { error } = await supabase.from("tk_projects").update({ status }).eq("user_id", userId).eq("id", id);
  if (error) return dbError(error, "Could not update the project.");
  refresh();
  return { ok: true, message: status === "archived" ? "Project archived" : "Project updated" };
}

/** Deletes a project. Its tasks are kept and simply lose their project. */
export async function deleteProject(id: string): Promise<ActionResult> {
  if (!idSchema.safeParse(id).success) return notFound("project");
  const { supabase, userId } = await getUserContext();
  const { error } = await supabase.from("tk_projects").delete().eq("user_id", userId).eq("id", id);
  if (error) return dbError(error, "Could not delete the project.");
  refresh();
  return { ok: true, message: "Project deleted. Its tasks were kept." };
}

// ---------------------------------------------------------------------------
// Categories
// ---------------------------------------------------------------------------

export async function saveCategory(id: string | null, raw: unknown): Promise<ActionResult> {
  if (id !== null && !idSchema.safeParse(id).success) return notFound("category");
  const parsed = categorySchema.safeParse(raw);
  if (!parsed.success) return invalid(parsed.error);
  const { supabase, userId } = await getUserContext();
  const { error } = id
    ? await supabase.from("tk_categories").update(parsed.data).eq("user_id", userId).eq("id", id)
    : await supabase.from("tk_categories").insert({ ...parsed.data, user_id: userId, position: 100 });
  if (error) return duplicateName(error, "category") ?? dbError(error, "Could not save the category.");
  refresh();
  return { ok: true, message: id ? "Category saved" : "Category added" };
}

export async function deleteCategory(id: string): Promise<ActionResult> {
  if (!idSchema.safeParse(id).success) return notFound("category");
  const { supabase, userId } = await getUserContext();
  const { error } = await supabase.from("tk_categories").delete().eq("user_id", userId).eq("id", id);
  if (error) return dbError(error, "Could not delete the category.");
  refresh();
  return { ok: true, message: "Category deleted" };
}

// ---------------------------------------------------------------------------
// Tags
// ---------------------------------------------------------------------------

export async function saveTag(id: string | null, raw: unknown): Promise<ActionResult> {
  if (id !== null && !idSchema.safeParse(id).success) return notFound("tag");
  const parsed = tagSchema.safeParse(raw);
  if (!parsed.success) return invalid(parsed.error);
  const { supabase, userId } = await getUserContext();
  const { error } = id
    ? await supabase.from("tk_tags").update(parsed.data).eq("user_id", userId).eq("id", id)
    : await supabase.from("tk_tags").insert({ ...parsed.data, user_id: userId });
  if (error) return duplicateName(error, "tag") ?? dbError(error, "Could not save the tag.");
  refresh();
  return { ok: true, message: id ? "Tag saved" : "Tag added" };
}

export async function deleteTag(id: string): Promise<ActionResult> {
  if (!idSchema.safeParse(id).success) return notFound("tag");
  const { supabase, userId } = await getUserContext();
  const { error } = await supabase.from("tk_tags").delete().eq("user_id", userId).eq("id", id);
  if (error) return dbError(error, "Could not delete the tag.");
  refresh();
  return { ok: true, message: "Tag deleted" };
}
