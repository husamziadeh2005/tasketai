"use client";

import { useEffect, useState, useTransition } from "react";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { Loader2, Search, X } from "lucide-react";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { NativeSelect } from "@/components/shared/form-field";
import { useAppData } from "@/components/app-context";
import { PRIORITIES, STATUSES } from "@/lib/domain/tasks";
import { TASK_SORTS, TASK_VIEWS, type TaskView } from "@/lib/domain/task-views";
import { cn } from "@/lib/utils";

const FILTER_KEYS = ["q", "priority", "status", "project", "category", "tag", "sort"] as const;

export function TaskFilters({ view, counts }: { view: TaskView; counts: Partial<Record<TaskView, number>> }) {
  const app = useAppData();
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();
  const [pending, startTransition] = useTransition();
  const [q, setQ] = useState(params.get("q") ?? "");

  const setParam = (key: string, value: string | null) => {
    const next = new URLSearchParams(params.toString());
    if (value) next.set(key, value);
    else next.delete(key);
    startTransition(() => router.replace(`${pathname}?${next.toString()}`, { scroll: false }));
  };

  // Debounced search.
  useEffect(() => {
    if ((params.get("q") ?? "") === q) return;
    const id = setTimeout(() => setParam("q", q.trim() || null), 250);
    return () => clearTimeout(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [q]);

  const active = FILTER_KEYS.some((k) => k !== "sort" && params.get(k));
  const viewHref = (v: TaskView) => {
    const next = new URLSearchParams(params.toString());
    next.set("view", v);
    next.delete("sort");
    return `${pathname}?${next.toString()}`;
  };

  return (
    <div className="space-y-3">
      <nav aria-label="Task views" className="-mx-1 flex gap-1 overflow-x-auto px-1 pb-1">
        {TASK_VIEWS.map((v) => (
          <Link
            key={v.value}
            href={viewHref(v.value)}
            aria-current={v.value === view ? "page" : undefined}
            className={cn(
              "flex h-8 shrink-0 items-center gap-1.5 rounded-full border px-3 text-sm transition-colors hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring/50 focus-visible:outline-none",
              v.value === view ? "border-foreground bg-foreground text-background hover:bg-foreground/90" : "bg-card text-muted-foreground",
            )}
          >
            {v.label}
            {counts[v.value] !== undefined ? (
              <span
                className={cn(
                  "text-xs tabular",
                  v.value === view ? "text-background/70" : v.value === "overdue" && counts.overdue ? "text-destructive" : "",
                )}
              >
                {counts[v.value]}
              </span>
            ) : null}
          </Link>
        ))}
      </nav>

      <div className="flex flex-wrap items-center gap-2">
        <div className="relative min-w-48 flex-1 sm:max-w-xs">
          <Search className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden />
          <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search tasks" aria-label="Search tasks" className="h-8 bg-card pl-8" />
          {pending ? (
            <Loader2 className="absolute top-1/2 right-2.5 size-3.5 -translate-y-1/2 animate-spin text-muted-foreground" aria-hidden />
          ) : null}
        </div>
        <NativeSelect
          aria-label="Filter by priority"
          value={params.get("priority") ?? ""}
          onChange={(e) => setParam("priority", e.target.value || null)}
          className="h-8 w-auto"
        >
          <option value="">Any priority</option>
          {PRIORITIES.map((p) => (
            <option key={p.value} value={p.value}>
              {p.label}
            </option>
          ))}
        </NativeSelect>
        {view !== "completed" ? (
          <NativeSelect
            aria-label="Filter by status"
            value={params.get("status") ?? ""}
            onChange={(e) => setParam("status", e.target.value || null)}
            className="h-8 w-auto"
          >
            <option value="">Any status</option>
            {STATUSES.filter((s) => s.value !== "done" && s.value !== "cancelled").map((s) => (
              <option key={s.value} value={s.value}>
                {s.label}
              </option>
            ))}
          </NativeSelect>
        ) : null}
        <NativeSelect
          aria-label="Filter by project"
          value={params.get("project") ?? ""}
          onChange={(e) => setParam("project", e.target.value || null)}
          className="h-8 w-auto max-w-44"
        >
          <option value="">Any project</option>
          <option value="none">No project</option>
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
          className="h-8 w-auto max-w-40"
        >
          <option value="">Any category</option>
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
            className="h-8 w-auto max-w-36"
          >
            <option value="">Any tag</option>
            {app.tags.map((t) => (
              <option key={t.id} value={t.id}>
                {t.name}
              </option>
            ))}
          </NativeSelect>
        ) : null}
        {view !== "completed" ? (
          <NativeSelect
            aria-label="Sort tasks"
            value={params.get("sort") ?? ""}
            onChange={(e) => setParam("sort", e.target.value || null)}
            className="h-8 w-auto"
          >
            <option value="">Default order</option>
            {TASK_SORTS.map((s) => (
              <option key={s.value} value={s.value}>
                {s.label}
              </option>
            ))}
          </NativeSelect>
        ) : null}
        {active ? (
          <Button
            variant="ghost"
            size="sm"
            onClick={() => {
              setQ("");
              const next = new URLSearchParams();
              next.set("view", view);
              startTransition(() => router.replace(`${pathname}?${next.toString()}`, { scroll: false }));
            }}
          >
            <X /> Clear filters
          </Button>
        ) : null}
      </div>
    </div>
  );
}
