"use client";

import { useState, useTransition } from "react";
import { CalendarPlus, Loader2, NotebookPen } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { useAppData } from "@/components/app-context";
import { bulkUpdateTasks, updateTask } from "@/app/actions/tasks";
import { captureNote } from "@/app/actions/notes";
import { addDays, formatLongDate } from "@/lib/domain/dates";
import { toastResult } from "@/lib/toast";

/** Moves every listed task to tomorrow, only when the user clicks. */
export function MoveAllToTomorrow({ ids }: { ids: string[] }) {
  const app = useAppData();
  const [pending, startTransition] = useTransition();
  if (!ids.length) return null;
  return (
    <Button
      size="sm"
      variant="outline"
      disabled={pending}
      onClick={() => startTransition(async () => toastResult(await bulkUpdateTasks(ids, { dueDate: addDays(app.today, 1), scheduledAt: null })))}
    >
      {pending ? <Loader2 className="animate-spin" /> : <CalendarPlus />}
      Move {ids.length} to tomorrow
    </Button>
  );
}

export function PlanForTomorrow({ id }: { id: string }) {
  const app = useAppData();
  const [pending, startTransition] = useTransition();
  const [done, setDone] = useState(false);
  if (done) return <span className="text-xs font-medium text-positive">Added to tomorrow</span>;
  return (
    <Button
      size="xs"
      variant="outline"
      disabled={pending}
      onClick={() =>
        startTransition(async () => {
          const r = await updateTask(id, { dueDate: addDays(app.today, 1) });
          if (r.ok) setDone(true);
          else toastResult(r);
        })
      }
    >
      <CalendarPlus /> Plan for tomorrow
    </Button>
  );
}

export function Reflection() {
  const app = useAppData();
  const [text, setText] = useState("");
  const [pending, startTransition] = useTransition();
  return (
    <div className="space-y-2">
      <Textarea
        value={text}
        onChange={(e) => setText(e.target.value)}
        rows={4}
        maxLength={5000}
        placeholder={"What went well today?\nWhat got in the way?\nWhat matters most tomorrow?"}
        aria-label="Reflection"
        className="bg-card"
      />
      <Button
        size="sm"
        disabled={!text.trim() || pending}
        onClick={() =>
          startTransition(async () => {
            const r = await captureNote(`Daily review: ${formatLongDate(app.today)}\n${text.trim()}`);
            if (r.ok) {
              toast.success("Reflection saved to Notes");
              setText("");
            } else toast.error(r.error);
          })
        }
      >
        {pending ? <Loader2 className="animate-spin" aria-hidden /> : <NotebookPen />} Save to Notes
      </Button>
    </div>
  );
}
