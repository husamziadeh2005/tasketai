"use client";

import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import { useAppData } from "@/components/app-context";
import { ColorDot } from "@/components/shared/visual";
import { cn } from "@/lib/utils";
import { Logo } from "./logo";
import { PRIMARY_NAV, SECONDARY_NAV, isActive, type NavItem } from "./nav";

export interface SidebarCounts {
  today: number;
  overdue: number;
  upcoming: number;
}

function NavLink({ item, active, badge, onNavigate }: { item: NavItem; active: boolean; badge?: React.ReactNode; onNavigate?: () => void }) {
  const Icon = item.icon;
  return (
    <Link
      href={item.href}
      onClick={onNavigate}
      aria-current={active ? "page" : undefined}
      className={cn(
        "flex h-8 items-center gap-2.5 rounded-md px-2 text-sm text-sidebar-foreground/80 transition-colors hover:bg-sidebar-accent hover:text-sidebar-accent-foreground focus-visible:ring-2 focus-visible:ring-sidebar-ring focus-visible:outline-none",
        active && "bg-sidebar-accent font-medium text-sidebar-accent-foreground",
      )}
    >
      <Icon className={cn("size-4 shrink-0", active ? "text-primary" : "opacity-70")} aria-hidden />
      <span className="truncate">{item.label}</span>
      {badge ? <span className="ml-auto">{badge}</span> : null}
    </Link>
  );
}

function SubLink({
  href,
  label,
  count,
  tone,
  active,
  onNavigate,
}: {
  href: string;
  label: string;
  count: number;
  tone?: "danger";
  active: boolean;
  onNavigate?: () => void;
}) {
  return (
    <Link
      href={href}
      onClick={onNavigate}
      aria-current={active ? "page" : undefined}
      className={cn(
        "flex h-7 items-center rounded-md pr-2 pl-8 text-[13px] text-sidebar-foreground/70 hover:bg-sidebar-accent hover:text-sidebar-accent-foreground focus-visible:ring-2 focus-visible:ring-sidebar-ring focus-visible:outline-none",
        active && "bg-sidebar-accent text-sidebar-accent-foreground",
      )}
    >
      {label}
      {count > 0 ? (
        <span className={cn("ml-auto text-xs tabular", tone === "danger" ? "font-medium text-destructive" : "text-muted-foreground")}>{count}</span>
      ) : null}
    </Link>
  );
}

export function SidebarContent({ counts, onNavigate }: { counts: SidebarCounts; onNavigate?: () => void }) {
  const pathname = usePathname();
  const params = useSearchParams();
  const view = params.get("view") ?? "today";
  const { projects } = useAppData();
  const activeProjects = projects.filter((p) => p.status === "active" || p.status === "on_hold").slice(0, 8);

  return (
    <div className="flex h-full flex-col gap-4 px-3 py-4">
      <div className="px-2">
        <Logo />
      </div>

      <nav aria-label="Main" className="space-y-0.5">
        {PRIMARY_NAV.map((item) => (
          <div key={item.href}>
            <NavLink
              item={item}
              active={isActive(pathname, item.href)}
              onNavigate={onNavigate}
              badge={
                item.href === "/dashboard" && counts.today > 0 ? (
                  <span className="text-xs text-muted-foreground tabular">{counts.today}</span>
                ) : undefined
              }
            />
            {item.href === "/tasks" ? (
              <div className="mt-0.5 space-y-0.5">
                <SubLink
                  href="/tasks?view=today"
                  label="Today"
                  count={counts.today}
                  active={pathname === "/tasks" && view === "today"}
                  onNavigate={onNavigate}
                />
                <SubLink
                  href="/tasks?view=upcoming"
                  label="Upcoming"
                  count={counts.upcoming}
                  active={pathname === "/tasks" && view === "upcoming"}
                  onNavigate={onNavigate}
                />
                <SubLink
                  href="/tasks?view=overdue"
                  label="Overdue"
                  count={counts.overdue}
                  tone="danger"
                  active={pathname === "/tasks" && view === "overdue"}
                  onNavigate={onNavigate}
                />
              </div>
            ) : null}
          </div>
        ))}
      </nav>

      {activeProjects.length ? (
        <nav aria-label="Projects" className="space-y-0.5">
          <p className="px-2 pb-1 text-xs font-medium text-muted-foreground">Projects</p>
          {activeProjects.map((p) => {
            const href = `/projects/${p.id}`;
            const active = pathname === href;
            return (
              <Link
                key={p.id}
                href={href}
                onClick={onNavigate}
                aria-current={active ? "page" : undefined}
                className={cn(
                  "flex h-7 items-center gap-2.5 rounded-md px-2 text-[13px] text-sidebar-foreground/75 hover:bg-sidebar-accent hover:text-sidebar-accent-foreground focus-visible:ring-2 focus-visible:ring-sidebar-ring focus-visible:outline-none",
                  active && "bg-sidebar-accent text-sidebar-accent-foreground",
                )}
              >
                <ColorDot color={p.color} className="mx-1" />
                <span className="truncate">{p.name}</span>
              </Link>
            );
          })}
        </nav>
      ) : null}

      <nav aria-label="More" className="mt-auto space-y-0.5">
        {SECONDARY_NAV.map((item) => (
          <NavLink key={item.href} item={item} active={isActive(pathname, item.href)} onNavigate={onNavigate} />
        ))}
      </nav>
    </div>
  );
}
