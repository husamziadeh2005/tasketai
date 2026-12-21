import type { Metadata } from "next";
import { NotebookPen } from "lucide-react";
import { PageHeader } from "@/components/shared/page-header";
import { NotesList } from "@/components/notes/notes-list";
import { NoteEditor } from "@/components/notes/note-editor";
import { getNotes, getOpenTasks, type NoteItem } from "@/lib/data/queries";
import { getUserContext } from "@/lib/data/session";
import { cn } from "@/lib/utils";

export const metadata: Metadata = { title: "Notes" };

const UUID = /^[0-9a-f-]{36}$/i;
type Search = Record<string, string | string[] | undefined>;
const one = (v: string | string[] | undefined) => (typeof v === "string" ? v : undefined);

export default async function NotesPage({ searchParams }: { searchParams: Promise<Search> }) {
  const sp = await searchParams;
  const ctx = await getUserContext();
  const id = (k: string) => (UUID.test(one(sp[k]) ?? "") ? one(sp[k]) : undefined);
  const filter = {
    q: one(sp.q)?.trim().slice(0, 100) || undefined,
    projectId: id("project"),
    categoryId: id("category"),
    tagId: id("tag"),
    pinned: one(sp.pinned) === "1",
  };
  const selectedId = id("note") ?? null;
  const creating = one(sp.new) === "1" && !selectedId;

  const [notes, open] = await Promise.all([getNotes(filter), getOpenTasks()]);
  let selected: NoteItem | null = selectedId ? (notes.find((n) => n.id === selectedId) ?? null) : null;
  if (selectedId && !selected) {
    // The open note may be filtered out of the list; load it directly.
    const { data } = await ctx.supabase
      .from("tk_notes")
      .select("*, tk_note_tags(tag_id)")
      .eq("user_id", ctx.userId)
      .eq("id", selectedId)
      .maybeSingle();
    if (data) {
      const { tk_note_tags, ...note } = data as typeof data & { tk_note_tags: { tag_id: string }[] | null };
      selected = { ...note, tag_ids: (tk_note_tags ?? []).map((t) => t.tag_id) };
    }
  }

  const backParams = new URLSearchParams();
  for (const [k, v] of Object.entries(sp)) if (typeof v === "string" && k !== "note" && k !== "new") backParams.set(k, v);
  const backHref = `/notes${backParams.toString() ? `?${backParams}` : ""}`;
  const editing = Boolean(selected) || creating;
  const tasks = open.slice(0, 500).map((t) => ({ id: t.id, title: t.title }));

  return (
    <div>
      <PageHeader title="Notes" description="Ideas, lecture notes and references, linked to projects and tasks." />
      <div className="grid gap-4 lg:h-[calc(100dvh-12.5rem)] lg:min-h-[520px] lg:grid-cols-[340px_minmax(0,1fr)]">
        <div className={cn("min-h-0", editing && "hidden lg:block")}>
          <NotesList notes={notes} selectedId={selected?.id ?? null} />
        </div>
        <div className={cn("min-h-0", !editing && "hidden lg:block")}>
          {editing ? (
            <NoteEditor
              key={selected?.id ?? "new"}
              note={selected}
              tasks={tasks}
              defaults={{ projectId: creating ? filter.projectId : undefined, taskId: creating ? id("task") : undefined }}
              backHref={backHref}
            />
          ) : (
            <div className="flex h-full flex-col items-center justify-center gap-2 rounded-xl border border-dashed text-center">
              <NotebookPen className="size-6 text-muted-foreground" aria-hidden />
              <p className="text-sm font-medium">{selectedId ? "That note doesn't exist" : "Select a note"}</p>
              <p className="text-xs text-muted-foreground">Or start a new one with the New button.</p>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
