"use client";

import { useMemo, useRef, useState, useTransition } from "react";
import { CornerDownLeft, Loader2, Plus } from "lucide-react";
import { toast } from "sonner";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { useAppData } from "@/components/app-context";
import { quickAddTask } from "@/app/actions/tasks";
import { parseQuickAdd } from "@/lib/domain/quick-add";
import { cn } from "@/lib/utils";

interface QuickAddProps {
  defaults?: { dueDate?: string; projectId?: string; scheduledAt?: string };
  placeholder?: string;
  autoFocus?: boolean;
  onAdded?: () => void;
  className?: string;
}

/**
 * One-line task entry. Understands dates, times, priorities, projects,
 * categories, tags, estimates and repeats (see lib/domain/quick-add.ts) and
 * shows what it recognised before you press Enter.
 */
export function QuickAdd({
  defaults,
  placeholder = "Add a task — try “Read chapter 4 tomorrow 8pm !high #University ~45m”",
  autoFocus,
  onAdded,
  className,
}: QuickAddProps) {
  const app = useAppData();
  const [text, setText] = useState("");
  const [pending, startTransition] = useTransition();
  const inputRef = useRef<HTMLInputElement>(null);

  const preview = useMemo(
    () =>
      text.trim()
        ? parseQuickAdd(text, {
            today: app.today,
            weekStartsOn: app.prefs.week_starts_on,
            projects: app.projects.filter((p) => p.status !== "archived"),
            categories: app.categories,
            tags: app.tags,
          })
        : null,
    [text, app],
  );

  const submit = () => {
    if (!text.trim() || pending) return;
    startTransition(async () => {
      const r = await quickAddTask({ text, defaults });
      if (r.ok) {
        toast.success(r.message);
        setText("");
        onAdded?.();
        inputRef.current?.focus();
      } else toast.error(r.error);
    });
  };

  return (
    <div className={cn("space-y-1.5", className)}>
      <div className="relative">
        <Plus className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden />
        <Input
          ref={inputRef}
          value={text}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter") {
              e.preventDefault();
              submit();
            }
          }}
          autoFocus={autoFocus}
          maxLength={500}
          aria-label="Quick add task"
          placeholder={placeholder}
          className="h-10 bg-card pr-24 pl-9"
        />
        <div className="absolute top-1/2 right-1.5 flex -translate-y-1/2 items-center gap-1">
          <SyntaxHelp />
          <Button size="sm" onClick={submit} disabled={!text.trim() || pending} aria-label="Add task">
            {pending ? <Loader2 className="animate-spin" /> : <CornerDownLeft />}
          </Button>
        </div>
      </div>
      {preview && (preview.chips.length || !preview.title) ? (
        <div className="flex flex-wrap items-center gap-1.5 px-1 text-xs" aria-live="polite">
          {preview.title ? null : <span className="text-destructive">Add a title</span>}
          {preview.chips.map((c) => (
            <span key={c} className="rounded-md bg-accent px-1.5 py-0.5 text-accent-foreground">
              {c}
            </span>
          ))}
        </div>
      ) : null}
    </div>
  );
}

function SyntaxHelp() {
  return (
    <Popover>
      <PopoverTrigger render={<Button variant="ghost" size="icon-sm" aria-label="Quick add syntax" className="text-muted-foreground" />}>
        <span className="text-xs font-semibold">?</span>
      </PopoverTrigger>
      <PopoverContent align="end" className="w-72 text-xs">
        <p className="mb-2 text-sm font-medium">Quick add shortcuts</p>
        <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1.5">
          <dt className="font-medium">tomorrow, fri, 24 dec</dt>
          <dd className="text-muted-foreground">Due date</dd>
          <dt className="font-medium">5pm, 17:30</dt>
          <dd className="text-muted-foreground">Due time</dd>
          <dt className="font-medium">!urgent !high !low</dt>
          <dd className="text-muted-foreground">Priority</dd>
          <dt className="font-medium">#project</dt>
          <dd className="text-muted-foreground">Project (first letters work)</dd>
          <dt className="font-medium">@category</dt>
          <dd className="text-muted-foreground">Category</dd>
          <dt className="font-medium">+tag</dt>
          <dd className="text-muted-foreground">Tag (created if new)</dd>
          <dt className="font-medium">~45m ~2h</dt>
          <dd className="text-muted-foreground">Estimate</dd>
          <dt className="font-medium">every week</dt>
          <dd className="text-muted-foreground">Repeat</dd>
        </dl>
      </PopoverContent>
    </Popover>
  );
}
