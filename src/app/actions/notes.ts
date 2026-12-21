"use server";

import { revalidatePath } from "next/cache";
import { getUserContext } from "@/lib/data/session";
import { clientKey, rateLimit } from "@/lib/rate-limit";
import { dbError, invalid, type ActionResult } from "@/lib/validation/action-result";
import { idSchema, noteSchema } from "@/lib/validation/schemas";

const refresh = () => revalidatePath("/", "layout");

export async function saveNote(id: string | null, raw: unknown): Promise<ActionResult<{ id: string }>> {
  if (id !== null && !idSchema.safeParse(id).success) return { ok: false, error: "That note no longer exists." };
  const parsed = noteSchema.safeParse(raw);
  if (!parsed.success) return invalid(parsed.error);
  const { supabase, userId } = await getUserContext();
  const v = parsed.data;
  const row = {
    title: v.title.trim(),
    content: v.content,
    category_id: v.categoryId,
    project_id: v.projectId,
    task_id: v.taskId,
    pinned: v.pinned,
  };
  const { data, error } = id
    ? await supabase.from("tk_notes").update(row).eq("user_id", userId).eq("id", id).select("id").maybeSingle()
    : await supabase
        .from("tk_notes")
        .insert({ ...row, user_id: userId })
        .select("id")
        .single();
  if (error) return dbError(error, "Could not save the note.");
  if (!data) return { ok: false, error: "That note no longer exists." };

  let del = supabase.from("tk_note_tags").delete().eq("user_id", userId).eq("note_id", data.id);
  if (v.tagIds.length) del = del.not("tag_id", "in", `(${v.tagIds.join(",")})`);
  const { error: delError } = await del;
  if (delError) return dbError(delError, "Saved the note, but its tags could not be updated.");
  if (v.tagIds.length) {
    const { error: tagError } = await supabase.from("tk_note_tags").upsert(
      v.tagIds.map((tag_id) => ({ note_id: data.id, tag_id, user_id: userId })),
      { onConflict: "note_id,tag_id", ignoreDuplicates: true },
    );
    if (tagError) return dbError(tagError, "Saved the note, but its tags could not be updated.");
  }
  refresh();
  return { ok: true, message: id ? "Note saved" : "Note created", data: { id: data.id } };
}

/** Quick capture: saves text straight into notes; the first line becomes the title. */
export async function captureNote(text: string): Promise<ActionResult> {
  const clean = typeof text === "string" ? text.trim() : "";
  if (!clean) return { ok: false, error: "Type something to capture." };
  if (clean.length > 10000) return { ok: false, error: "That's too long for a quick capture." };
  if (!rateLimit(await clientKey("capture"), 60, 60_000)) return { ok: false, error: "Slow down a little and try again." };
  const { supabase, userId } = await getUserContext();
  const [first, ...rest] = clean.split("\n");
  const title = rest.length ? first.slice(0, 200) : "";
  const content = rest.length ? rest.join("\n").trim() : clean;
  const { error } = await supabase.from("tk_notes").insert({ user_id: userId, title, content: content || first });
  if (error) return dbError(error, "Could not save the note.");
  refresh();
  return { ok: true, message: "Captured to Notes" };
}

export async function setNotePinned(id: string, pinned: boolean): Promise<ActionResult> {
  if (!idSchema.safeParse(id).success) return { ok: false, error: "That note no longer exists." };
  const { supabase, userId } = await getUserContext();
  const { error } = await supabase
    .from("tk_notes")
    .update({ pinned: Boolean(pinned) })
    .eq("user_id", userId)
    .eq("id", id);
  if (error) return dbError(error, "Could not update the note.");
  refresh();
  return { ok: true, message: pinned ? "Pinned" : "Unpinned" };
}

export async function deleteNote(id: string): Promise<ActionResult> {
  if (!idSchema.safeParse(id).success) return { ok: false, error: "That note no longer exists." };
  const { supabase, userId } = await getUserContext();
  const { error } = await supabase.from("tk_notes").delete().eq("user_id", userId).eq("id", id);
  if (error) return dbError(error, "Could not delete the note.");
  refresh();
  return { ok: true, message: "Note deleted" };
}
