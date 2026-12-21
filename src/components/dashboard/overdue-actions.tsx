"use client";

import { useTransition } from "react";
import { CalendarCheck } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useAppData } from "@/components/app-context";
import { bulkUpdateTasks } from "@/app/actions/tasks";
import { toastResult } from "@/lib/toast";

/** Explicit, user-triggered: moves every overdue task's due date to today. */
export function RescheduleOverdue({ ids }: { ids: string[] }) {
  const app = useAppData();
  const [pending, startTransition] = useTransition();
  if (!ids.length) return null;
  return (
    <Button
      variant="ghost"
      size="sm"
      disabled={pending}
      onClick={() => startTransition(async () => toastResult(await bulkUpdateTasks(ids, { dueDate: app.today })))}
    >
      <CalendarCheck /> Move all to today
    </Button>
  );
}
