"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { useTheme } from "next-themes";
import { CheckSquare, Moon, NotebookPen, Plus, Search, Timer } from "lucide-react";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { useTaskHost } from "@/components/tasks/task-host";
import { cn } from "@/lib/utils";
import { ALL_NAV } from "./nav";

export interface PaletteTask {
  id: string;
  title: string;
}

interface Command {
  id: string;
  label: string;
  hint?: string;
  icon: React.ComponentType<{ className?: string }>;
  group: "Actions" | "Go to" | "Tasks";
  run: () => void;
}

/** ⌘K / Ctrl+K: jump anywhere, run actions, find open tasks. */
export function CommandPalette({ tasks, open, onOpenChange }: { tasks: PaletteTask[]; open: boolean; onOpenChange: (open: boolean) => void }) {
  const router = useRouter();
  const { newTask, openTask } = useTaskHost();
  const { resolvedTheme, setTheme } = useTheme();
  const [query, setQuery] = useState("");
  const [index, setIndex] = useState(0);
  const listRef = useRef<HTMLUListElement>(null);

  const commands = useMemo<Command[]>(() => {
    const close = (fn: () => void) => () => {
      onOpenChange(false);
      fn();
    };
    const base: Command[] = [
      { id: "new-task", label: "New task", hint: "N", icon: Plus, group: "Actions", run: close(() => newTask()) },
      { id: "new-note", label: "New note", icon: NotebookPen, group: "Actions", run: close(() => router.push("/notes?new=1")) },
      { id: "focus", label: "Start a focus session", icon: Timer, group: "Actions", run: close(() => router.push("/focus")) },
      {
        id: "theme",
        label: resolvedTheme === "dark" ? "Switch to light theme" : "Switch to dark theme",
        icon: Moon,
        group: "Actions",
        run: close(() => setTheme(resolvedTheme === "dark" ? "light" : "dark")),
      },
      ...ALL_NAV.map((n) => ({
        id: `go-${n.href}`,
        label: n.label,
        hint: n.key ? `G ${n.key.toUpperCase()}` : undefined,
        icon: n.icon,
        group: "Go to" as const,
        run: close(() => router.push(n.href)),
      })),
    ];
    const q = query.trim().toLowerCase();
    const matched = q ? base.filter((c) => c.label.toLowerCase().includes(q)) : base;
    const taskMatches = q
      ? tasks
          .filter((t) => t.title.toLowerCase().includes(q))
          .slice(0, 8)
          .map((t) => ({ id: `task-${t.id}`, label: t.title, icon: CheckSquare, group: "Tasks" as const, run: close(() => openTask(t.id)) }))
      : [];
    return [...matched, ...taskMatches];
  }, [query, tasks, resolvedTheme, router, newTask, openTask, setTheme, onOpenChange]);

  // Reset the highlighted row when the palette opens.
  const [prevOpen, setPrevOpen] = useState(open);
  if (open !== prevOpen) {
    setPrevOpen(open);
    setIndex(0);
    if (!open) setQuery("");
  }
  useEffect(() => {
    listRef.current?.querySelector<HTMLElement>(`[data-index="${index}"]`)?.scrollIntoView({ block: "nearest" });
  }, [index]);

  return (
    <Dialog
      open={open}
      onOpenChange={(v) => {
        onOpenChange(v);
        if (!v) setQuery("");
      }}
    >
      <DialogContent showCloseButton={false} className="top-[15%] translate-y-0 gap-0 overflow-hidden p-0 sm:max-w-lg">
        <DialogTitle className="sr-only">Command palette</DialogTitle>
        <DialogDescription className="sr-only">Search pages, actions and tasks. Use arrow keys and Enter.</DialogDescription>
        <div className="flex items-center gap-2 border-b px-3">
          <Search className="size-4 text-muted-foreground" aria-hidden />
          <input
            autoFocus
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setIndex(0);
            }}
            onKeyDown={(e) => {
              if (e.key === "ArrowDown") {
                e.preventDefault();
                setIndex((i) => Math.min(commands.length - 1, i + 1));
              } else if (e.key === "ArrowUp") {
                e.preventDefault();
                setIndex((i) => Math.max(0, i - 1));
              } else if (e.key === "Enter") {
                e.preventDefault();
                commands[index]?.run();
              }
            }}
            placeholder="Search pages, actions and tasks…"
            aria-label="Search commands"
            role="combobox"
            aria-expanded
            aria-controls="command-list"
            aria-activedescendant={commands[index] ? `cmd-${commands[index].id}` : undefined}
            className="h-12 flex-1 bg-transparent text-sm outline-none placeholder:text-muted-foreground"
          />
        </div>
        <ul id="command-list" ref={listRef} role="listbox" className="max-h-80 overflow-y-auto p-1.5">
          {commands.length === 0 ? <li className="px-3 py-6 text-center text-sm text-muted-foreground">No matches</li> : null}
          {commands.map((c, i) => {
            const Icon = c.icon;
            const showGroup = i === 0 || commands[i - 1].group !== c.group;
            return (
              <li key={c.id} role="presentation">
                {showGroup ? <p className="px-2 pt-2 pb-1 text-xs text-muted-foreground">{c.group}</p> : null}
                <button
                  type="button"
                  id={`cmd-${c.id}`}
                  role="option"
                  aria-selected={i === index}
                  data-index={i}
                  onMouseMove={() => setIndex(i)}
                  onClick={c.run}
                  className={cn(
                    "flex w-full items-center gap-2.5 rounded-md px-2 py-1.5 text-left text-sm",
                    i === index && "bg-accent text-accent-foreground",
                  )}
                >
                  <Icon className="size-4 shrink-0 text-muted-foreground" />
                  <span className="truncate">{c.label}</span>
                  {c.hint ? <kbd className="ml-auto rounded border px-1.5 text-[10px] text-muted-foreground">{c.hint}</kbd> : null}
                </button>
              </li>
            );
          })}
        </ul>
      </DialogContent>
    </Dialog>
  );
}
