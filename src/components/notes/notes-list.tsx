"use client";

import { useEffect, useState, useTransition } from "react";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { NotebookPen, Pin, Plus, Search } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { NativeSelect } from "@/components/shared/form-field";
import { ColorDot } from "@/components/shared/visual";
import { useAppData, useLookup } from "@/components/app-context";
import { dateOfInstant, relativeDay } from "@/lib/domain/dates";
import { cn } from "@/lib/utils";
import type { NoteItem } from "@/lib/data/queries";

export function NotesList({ notes, selectedId }: { notes: NoteItem[]; selectedId: string | null }) {
  const app = useAppData();
  const lookup = useLookup();
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();
  const [, startTransition] = useTransition();
  const [q, setQ] = useState(params.get("q") ?? "");

  const setParam = (key: string, value: string | null) => {
    const next = new URLSearchParams(params.toString());
    if (value) next.set(key, value);
    else next.delete(key);
    startTransition(() => router.replace(`${pathname}?${next.toString()}`, { scroll: false }));
  };
  useEffect(() => {
    if ((params.get("q") ?? "") === q) return;
    const id = setTimeout(() => setParam("q", q.trim() || null), 250);
    return () => clearTimeout(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [q]);

  const hrefFor = (id: string) => {
    const next = new URLSearchParams(params.toString());
    next.set("note", id);
    next.delete("new");
    return `${pathname}?${next.toString()}`;
  };
  const newHref = (() => {
    const next = new URLSearchParams(params.toString());
    next.delete("note");
    next.set("new", "1");
    return `${pathname}?${next.toString()}`;
  })();

  return (
    <div className="flex h-full flex-col gap-3">
      <div className="flex gap-2">
        <div className="relative flex-1">
          <Search className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden />
          <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search notes" aria-label="Search notes" className="h-9 bg-card pl-8" />
        </div>
        <Button nativeButton={false} render={<Link href={newHref} />} aria-label="New note">
          <Plus /> <span className="max-sm:sr-only">New</span>
        </Button>
      </div>
      <div className="grid grid-cols-2 gap-2">
        <NativeSelect
          aria-label="Filter by project"
          value={params.get("project") ?? ""}
          onChange={(e) => setParam("project", e.target.value || null)}
          className="h-8 w-full"
        >
          <option value="">All projects</option>
          {app.projects.map((p) => (
            <option key={p.id} value={p.id}>
              {p.name}
            </option>
          ))}
        </NativeSelect>
        <NativeSelect
          aria-label="Filter by category"
          value={params.get("category") ?? ""}
          onChange={(e) => setParam("category", e.target.value || null)}
          className="h-8 w-full"
        >
          <option value="">All categories</option>
          {app.categories.map((c) => (
            <option key={c.id} value={c.id}>
              {c.name}
            </option>
          ))}
        </NativeSelect>
        {app.tags.length ? (
          <NativeSelect
            aria-label="Filter by tag"
            value={params.get("tag") ?? ""}
            onChange={(e) => setParam("tag", e.target.value || null)}
            className="h-8 w-full"
          >
            <option value="">All tags</option>
            {app.tags.map((t) => (
              <option key={t.id} value={t.id}>
                {t.name}
              </option>
            ))}
          </NativeSelect>
        ) : null}
        <Button
          variant={params.get("pinned") ? "secondary" : "outline"}
          size="sm"
          aria-pressed={Boolean(params.get("pinned"))}
          onClick={() => setParam("pinned", params.get("pinned") ? null : "1")}
          className={app.tags.length ? "h-8" : "col-span-2 h-8"}
        >
          <Pin /> Pinned
        </Button>
      </div>

      {notes.length === 0 ? (
        <div className="flex flex-col items-center gap-2 rounded-xl border border-dashed px-4 py-10 text-center">
          <NotebookPen className="size-5 text-muted-foreground" aria-hidden />
          <p className="text-sm font-medium">{params.toString().replace(/(^|&)(note|new)=[^&]*/g, "") ? "No notes match" : "No notes yet"}</p>
          <p className="text-xs text-muted-foreground">Capture ideas from My Day, or start a new note.</p>
        </div>
      ) : (
        <ul className="min-h-0 flex-1 space-y-1 overflow-y-auto pr-1" aria-label="Notes">
          {notes.map((n) => {
            const project = lookup.project(n.project_id);
            const title = n.title || n.content.split("\n")[0].slice(0, 80) || "Untitled";
            const snippet = n.title ? n.content : n.content.split("\n").slice(1).join(" ");
            return (
              <li key={n.id}>
                <Link
                  href={hrefFor(n.id)}
                  scroll={false}
                  aria-current={n.id === selectedId ? "page" : undefined}
                  className={cn(
                    "block rounded-lg border px-3 py-2.5 transition-colors hover:bg-muted/50 focus-visible:ring-2 focus-visible:ring-ring/50 focus-visible:outline-none",
                    n.id === selectedId ? "border-primary/40 bg-primary/5" : "bg-card",
                  )}
                >
                  <div className="flex items-center gap-1.5">
                    {n.pinned ? <Pin className="size-3 shrink-0 text-now" aria-label="Pinned" /> : null}
                    <p className="min-w-0 flex-1 truncate text-sm font-medium">{title}</p>
                    <span className="shrink-0 text-[11px] text-muted-foreground">
                      {relativeDay(dateOfInstant(n.updated_at, app.timezone), app.today)}
                    </span>
                  </div>
                  {snippet.trim() ? <p className="mt-0.5 line-clamp-2 text-xs text-muted-foreground">{snippet}</p> : null}
                  {project || n.tag_ids.length ? (
                    <div className="mt-1.5 flex flex-wrap items-center gap-x-2.5 gap-y-1 text-[11px] text-muted-foreground">
                      {project ? (
                        <span className="inline-flex items-center gap-1">
                          <ColorDot color={project.color} className="size-1.5" />
                          {project.name}
                        </span>
                      ) : null}
                      {n.tag_ids.map((id) => {
                        const t = lookup.tag(id);
                        return t ? <span key={id}>#{t.name}</span> : null;
                      })}
                    </div>
                  ) : null}
                </Link>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
