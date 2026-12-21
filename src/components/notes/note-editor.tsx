"use client";

import { useEffect, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { ChevronLeft, Loader2, Pin, PinOff, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { NativeSelect } from "@/components/shared/form-field";
import { ConfirmDialog } from "@/components/shared/confirm-dialog";
import { ColorDot } from "@/components/shared/visual";
import { useAppData } from "@/components/app-context";
import { useTaskHost } from "@/components/tasks/task-host";
import { deleteNote, saveNote } from "@/app/actions/notes";
import { toastResult } from "@/lib/toast";
import { formatDate, dateOfInstant, timeOfInstant } from "@/lib/domain/dates";
import { cn } from "@/lib/utils";
import type { NoteItem } from "@/lib/data/queries";

interface Draft {
  title: string;
  content: string;
  categoryId: string;
  projectId: string;
  taskId: string;
  pinned: boolean;
  tagIds: string[];
}

function toDraft(note: NoteItem | null, defaults: { projectId?: string; taskId?: string }): Draft {
  return {
    title: note?.title ?? "",
    content: note?.content ?? "",
    categoryId: note?.category_id ?? "",
    projectId: note?.project_id ?? defaults.projectId ?? "",
    taskId: note?.task_id ?? defaults.taskId ?? "",
    pinned: note?.pinned ?? false,
    tagIds: note?.tag_ids ?? [],
  };
}

export function NoteEditor({
  note,
  tasks,
  defaults = {},
  backHref,
}: {
  note: NoteItem | null;
  tasks: { id: string; title: string }[];
  defaults?: { projectId?: string; taskId?: string };
  backHref: string;
}) {
  const app = useAppData();
  const router = useRouter();
  const { openTask } = useTaskHost();
  const [draft, setDraft] = useState<Draft>(() => toDraft(note, defaults));
  const [saved, setSaved] = useState<Draft>(() => toDraft(note, defaults));
  const [error, setError] = useState<string | null>(null);
  const [confirm, setConfirm] = useState(false);
  const [pending, startTransition] = useTransition();
  const dirty = JSON.stringify(draft) !== JSON.stringify(saved);
  const empty = !draft.title.trim() && !draft.content.trim();

  // Warn before leaving with unsaved changes.
  useEffect(() => {
    if (!dirty) return;
    const handler = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", handler);
    return () => window.removeEventListener("beforeunload", handler);
  }, [dirty]);

  const save = () => {
    if (empty || pending) return;
    startTransition(async () => {
      setError(null);
      const r = await saveNote(note?.id ?? null, {
        ...draft,
        categoryId: draft.categoryId || null,
        projectId: draft.projectId || null,
        taskId: draft.taskId || null,
      });
      if (!r.ok) {
        setError(r.error);
        return;
      }
      setSaved(draft);
      toastResult(r);
      if (!note && r.data) router.replace(`/notes?note=${r.data.id}`, { scroll: false });
    });
  };

  const set = <K extends keyof Draft>(key: K, value: Draft[K]) => setDraft((d) => ({ ...d, [key]: value }));
  const taskOptions =
    draft.taskId && !tasks.some((t) => t.id === draft.taskId) ? [{ id: draft.taskId, title: "Linked task (completed)" }, ...tasks] : tasks;

  return (
    <div
      className="flex h-full flex-col rounded-xl border bg-card"
      onKeyDown={(e) => {
        if ((e.metaKey || e.ctrlKey) && (e.key === "s" || e.key === "Enter")) {
          e.preventDefault();
          save();
        }
      }}
    >
      <div className="flex items-center gap-2 border-b px-3 py-2">
        <Link href={backHref} className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground lg:hidden">
          <ChevronLeft className="size-4" aria-hidden /> Notes
        </Link>
        <p className="text-xs text-muted-foreground">
          {note
            ? `Edited ${formatDate(dateOfInstant(note.updated_at, app.timezone), app.today)} at ${timeOfInstant(note.updated_at, app.timezone)}`
            : "New note"}
          {dirty ? " · unsaved changes" : ""}
        </p>
        <div className="ml-auto flex items-center gap-1">
          <Button
            variant="ghost"
            size="icon-sm"
            aria-pressed={draft.pinned}
            aria-label={draft.pinned ? "Unpin note" : "Pin note"}
            onClick={() => set("pinned", !draft.pinned)}
          >
            {draft.pinned ? <PinOff /> : <Pin />}
          </Button>
          {note ? (
            <Button variant="ghost" size="icon-sm" aria-label="Delete note" onClick={() => setConfirm(true)}>
              <Trash2 />
            </Button>
          ) : null}
          <Button size="sm" onClick={save} disabled={!dirty || empty || pending}>
            {pending ? <Loader2 className="animate-spin" aria-hidden /> : null}
            Save
          </Button>
        </div>
      </div>

      {error ? (
        <p role="alert" className="mx-4 mt-3 rounded-lg bg-destructive/10 px-3 py-2 text-sm text-destructive">
          {error}
        </p>
      ) : null}

      <div className="flex flex-1 flex-col gap-2 px-4 pt-4">
        <Input
          value={draft.title}
          onChange={(e) => set("title", e.target.value)}
          placeholder="Title"
          aria-label="Note title"
          maxLength={200}
          autoFocus={!note}
          className="h-auto border-0 px-0 font-heading text-xl font-semibold shadow-none focus-visible:ring-0"
        />
        <Textarea
          value={draft.content}
          onChange={(e) => set("content", e.target.value)}
          placeholder="Write anything: lecture notes, ideas, meeting notes…"
          aria-label="Note content"
          maxLength={100000}
          className="min-h-[300px] flex-1 resize-none border-0 px-0 text-[15px] leading-relaxed shadow-none focus-visible:ring-0"
        />
      </div>

      <div className="grid gap-3 border-t px-4 py-3 sm:grid-cols-3">
        <label className="grid gap-1 text-xs text-muted-foreground">
          Project
          <NativeSelect value={draft.projectId} onChange={(e) => set("projectId", e.target.value)} className="h-8">
            <option value="">None</option>
            {app.projects.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </NativeSelect>
        </label>
        <label className="grid gap-1 text-xs text-muted-foreground">
          Category
          <NativeSelect value={draft.categoryId} onChange={(e) => set("categoryId", e.target.value)} className="h-8">
            <option value="">None</option>
            {app.categories.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </NativeSelect>
        </label>
        <div className="grid gap-1 text-xs text-muted-foreground">
          <span className="flex items-center justify-between">
            <label htmlFor="note-task">Task</label>
            {draft.taskId ? (
              <button type="button" className="text-primary hover:underline" onClick={() => openTask(draft.taskId)}>
                Open task
              </button>
            ) : null}
          </span>
          <NativeSelect id="note-task" value={draft.taskId} onChange={(e) => set("taskId", e.target.value)} className="h-8">
            <option value="">None</option>
            {taskOptions.map((t) => (
              <option key={t.id} value={t.id}>
                {t.title}
              </option>
            ))}
          </NativeSelect>
        </div>
        <div className="sm:col-span-3">
          <p className="mb-1 text-xs text-muted-foreground">Tags</p>
          {app.tags.length ? (
            <div className="flex flex-wrap gap-1.5">
              {app.tags.map((t) => {
                const on = draft.tagIds.includes(t.id);
                return (
                  <button
                    key={t.id}
                    type="button"
                    aria-pressed={on}
                    onClick={() => set("tagIds", on ? draft.tagIds.filter((x) => x !== t.id) : [...draft.tagIds, t.id])}
                    className={cn(
                      "inline-flex h-7 items-center gap-1.5 rounded-full border px-2.5 text-xs focus-visible:ring-2 focus-visible:ring-ring/50 focus-visible:outline-none",
                      on ? "border-foreground/50 bg-foreground/5 font-medium" : "text-muted-foreground hover:bg-muted",
                    )}
                  >
                    <ColorDot color={t.color} className="size-1.5" /> {t.name}
                  </button>
                );
              })}
            </div>
          ) : (
            <p className="text-xs text-muted-foreground">
              No tags yet. Create them in{" "}
              <Link href="/settings#organise" className="text-primary hover:underline">
                Settings
              </Link>
              .
            </p>
          )}
        </div>
      </div>

      {note ? (
        <ConfirmDialog
          open={confirm}
          onOpenChange={setConfirm}
          title="Delete this note?"
          description="The note is permanently deleted."
          confirmLabel="Delete note"
          onConfirm={() => deleteNote(note.id)}
          onDone={() => router.replace(backHref)}
        />
      ) : null}
    </div>
  );
}
