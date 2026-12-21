"use client";

import { useState, useTransition } from "react";
import Link from "next/link";
import { AlarmClock, Bell, CalendarClock, CheckCheck, ClipboardCheck, Repeat, Sun, TriangleAlert, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { EmptyState } from "@/components/shared/empty-state";
import { useAppData } from "@/components/app-context";
import { deleteNotification, markAllNotificationsRead, markNotificationRead } from "@/app/actions/account";
import { dateOfInstant, relativeDay, timeOfInstant } from "@/lib/domain/dates";
import { toastResult } from "@/lib/toast";
import { cn } from "@/lib/utils";
import type { NotificationKind, NotificationRow } from "@/types/database";

const KIND_ICON: Record<NotificationKind, typeof Bell> = {
  reminder: AlarmClock,
  deadline: CalendarClock,
  overdue: TriangleAlert,
  daily_planning: Sun,
  daily_review: ClipboardCheck,
  habit: Repeat,
  system: Bell,
};

export function NotificationBell({ items, unread }: { items: NotificationRow[]; unread: number }) {
  const app = useAppData();
  const [pending, startTransition] = useTransition();
  const [open, setOpen] = useState(false);

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger
        render={<Button variant="ghost" size="icon" className="relative" aria-label={unread ? `Notifications, ${unread} unread` : "Notifications"} />}
      >
        <Bell />
        {unread > 0 ? (
          <span className="absolute top-1 right-1 flex min-w-4 items-center justify-center rounded-full bg-destructive px-1 text-[10px] leading-4 font-semibold text-white tabular">
            {unread > 9 ? "9+" : unread}
          </span>
        ) : null}
      </PopoverTrigger>
      <PopoverContent align="end" className="w-[min(24rem,calc(100vw-1rem))] gap-0 p-0">
        <div className="flex items-center justify-between border-b px-3 py-2">
          <p className="text-sm font-medium">Notifications</p>
          <Button
            variant="ghost"
            size="xs"
            disabled={!unread || pending}
            onClick={() => startTransition(async () => toastResult(await markAllNotificationsRead()))}
          >
            <CheckCheck /> Mark all read
          </Button>
        </div>
        {items.length === 0 ? (
          <EmptyState icon={Bell} title="No notifications" description="Reminders, deadlines and daily prompts appear here." className="py-8" />
        ) : (
          <ul className="max-h-[min(28rem,70dvh)] overflow-y-auto">
            {items.map((n) => {
              const Icon = KIND_ICON[n.kind] ?? Bell;
              const day = dateOfInstant(n.created_at, app.timezone);
              const body = (
                <>
                  <Icon
                    className={cn(
                      "mt-0.5 size-4 shrink-0",
                      n.kind === "overdue" ? "text-destructive" : n.kind === "deadline" ? "text-warning" : "text-muted-foreground",
                    )}
                    aria-hidden
                  />
                  <span className="min-w-0 flex-1">
                    <span className={cn("block truncate text-sm", !n.read_at && "font-medium")}>{n.title}</span>
                    {n.body ? <span className="block truncate text-xs text-muted-foreground">{n.body}</span> : null}
                    <span className="block text-[11px] text-muted-foreground">
                      {relativeDay(day, app.today)} · {timeOfInstant(n.created_at, app.timezone)}
                    </span>
                  </span>
                  {!n.read_at ? <span className="mt-1.5 size-2 shrink-0 rounded-full bg-primary" aria-label="Unread" /> : null}
                </>
              );
              return (
                <li key={n.id} className="group relative border-b last:border-b-0">
                  {n.link ? (
                    <Link
                      href={n.link}
                      onClick={() => {
                        setOpen(false);
                        if (!n.read_at) startTransition(async () => void (await markNotificationRead(n.id)));
                      }}
                      className="flex gap-3 px-3 py-2.5 pr-9 hover:bg-muted/60 focus-visible:bg-muted/60 focus-visible:outline-none"
                    >
                      {body}
                    </Link>
                  ) : (
                    <button
                      type="button"
                      onClick={() => !n.read_at && startTransition(async () => void (await markNotificationRead(n.id)))}
                      className="flex w-full gap-3 px-3 py-2.5 pr-9 text-left hover:bg-muted/60"
                    >
                      {body}
                    </button>
                  )}
                  <Button
                    variant="ghost"
                    size="icon-xs"
                    aria-label="Dismiss notification"
                    className="absolute top-2 right-2 opacity-0 group-hover:opacity-100 focus-visible:opacity-100"
                    onClick={() => startTransition(async () => void (await deleteNotification(n.id)))}
                  >
                    <X />
                  </Button>
                </li>
              );
            })}
          </ul>
        )}
        <div className="border-t px-3 py-2 text-xs text-muted-foreground">
          <Link href="/settings#notifications" onClick={() => setOpen(false)} className="hover:text-foreground hover:underline">
            Notification settings
          </Link>
        </div>
      </PopoverContent>
    </Popover>
  );
}
