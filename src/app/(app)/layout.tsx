import { AppShell } from "@/components/layout/app-shell";
import { getLookups, getNotifications, getOpenTasks } from "@/lib/data/queries";
import { getUserContext } from "@/lib/data/session";
import { inView } from "@/lib/domain/task-views";

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const ctx = await getUserContext();
  const [lookups, notifications, open] = await Promise.all([getLookups(), getNotifications(), getOpenTasks()]);
  const scoreCtx = { today: ctx.today, nowMinutes: ctx.nowMinutes };

  const counts = {
    today: open.filter((t) => inView(t, "today", scoreCtx)).length,
    overdue: open.filter((t) => inView(t, "overdue", scoreCtx)).length,
    upcoming: open.filter((t) => inView(t, "upcoming", scoreCtx)).length,
  };

  return (
    <AppShell
      data={{
        userName: ctx.profile.full_name ?? "",
        email: ctx.email,
        timezone: ctx.timezone,
        today: ctx.today,
        nowMinutes: ctx.nowMinutes,
        prefs: ctx.prefs,
        ...lookups,
      }}
      counts={counts}
      notifications={notifications}
      paletteTasks={open.slice(0, 1500).map((t) => ({ id: t.id, title: t.title }))}
    >
      {children}
    </AppShell>
  );
}
