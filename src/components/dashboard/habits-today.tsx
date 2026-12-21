"use client";

import { useOptimistic, useTransition } from "react";
import Link from "next/link";
import { Check, Repeat } from "lucide-react";
import { Button } from "@/components/ui/button";
import { EntityIcon, COLOR_CLASSES } from "@/components/shared/visual";
import { useAppData } from "@/components/app-context";
import { setHabitDone } from "@/app/actions/planning";
import { toastResult } from "@/lib/toast";
import { cn } from "@/lib/utils";
import type { ColorToken } from "@/types/database";

export interface HabitToday {
  id: string;
  name: string;
  color: ColorToken;
  icon: string;
  done: boolean;
  streak: number;
}

function HabitItem({ habit }: { habit: HabitToday }) {
  const app = useAppData();
  const [, startTransition] = useTransition();
  const [done, setDone] = useOptimistic(habit.done);
  const c = COLOR_CLASSES[habit.color];
  // The server streak counts today only once it is done; adjust while the toggle is in flight.
  const streak = habit.streak + (done === habit.done ? 0 : done ? 1 : -1);

  const toggle = () =>
    startTransition(async () => {
      setDone(!done);
      const r = await setHabitDone(habit.id, app.today, !done);
      if (!r.ok) toastResult(r);
    });

  return (
    <li className="flex items-center gap-3 py-2">
      <span className={cn("flex size-8 shrink-0 items-center justify-center rounded-lg", c.soft, c.text)}>
        <EntityIcon icon={habit.icon} className="size-4" />
      </span>
      <div className="min-w-0 flex-1">
        <p className={cn("truncate text-sm font-medium", done && "text-muted-foreground")}>{habit.name}</p>
        <p className="text-xs text-muted-foreground tabular">{streak > 0 ? `${streak}-day streak` : "No streak yet"}</p>
      </div>
      <button
        type="button"
        role="checkbox"
        aria-checked={done}
        aria-label={done ? `Mark ${habit.name} as not done today` : `Mark ${habit.name} as done today`}
        onClick={toggle}
        className={cn(
          "flex size-8 items-center justify-center rounded-full border-[1.5px] transition-colors focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none",
          done ? "border-positive bg-positive text-white" : "border-muted-foreground/40 hover:border-positive hover:bg-positive/10",
        )}
      >
        {done ? <Check className="size-4" aria-hidden /> : null}
      </button>
    </li>
  );
}

export function HabitsToday({ habits }: { habits: HabitToday[] }) {
  if (habits.length === 0) {
    return (
      <div className="rounded-lg bg-muted/60 px-3 py-3 text-sm text-muted-foreground">
        <p>No habits scheduled today.</p>
        <Button variant="link" size="sm" className="h-auto px-0" nativeButton={false} render={<Link href="/habits" />}>
          <Repeat /> Set up a habit
        </Button>
      </div>
    );
  }
  return (
    <ul className="divide-y">
      {habits.map((h) => (
        <HabitItem key={h.id} habit={h} />
      ))}
    </ul>
  );
}
