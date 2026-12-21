"use client";

import { Suspense, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { useTheme } from "next-themes";
import { LogOut, Menu, Moon, Plus, Search, Settings, Sun } from "lucide-react";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { Sheet, SheetContent, SheetDescription, SheetTitle } from "@/components/ui/sheet";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { AppDataProvider, useAppData, type AppData } from "@/components/app-context";
import { TaskHost, useTaskHost } from "@/components/tasks/task-host";
import { signOut } from "@/app/actions/auth";
import type { NotificationRow } from "@/types/database";
import { CommandPalette, type PaletteTask } from "./command-palette";
import { NotificationBell } from "./notification-bell";
import { SidebarContent, type SidebarCounts } from "./sidebar";
import { ALL_NAV } from "./nav";

interface AppShellProps {
  data: AppData;
  counts: SidebarCounts;
  notifications: { items: NotificationRow[]; unread: number };
  paletteTasks: PaletteTask[];
  children: React.ReactNode;
}

export function AppShell({ data, counts, notifications, paletteTasks, children }: AppShellProps) {
  return (
    <AppDataProvider value={data}>
      <Suspense>
        <TaskHost>
          <Frame counts={counts} notifications={notifications} paletteTasks={paletteTasks}>
            {children}
          </Frame>
        </TaskHost>
      </Suspense>
    </AppDataProvider>
  );
}

function Frame({ counts, notifications, paletteTasks, children }: Omit<AppShellProps, "data">) {
  const [mobileOpen, setMobileOpen] = useState(false);
  const [paletteOpen, setPaletteOpen] = useState(false);
  const router = useRouter();
  const { newTask } = useTaskHost();
  const pendingG = useRef(false);

  // Keyboard: ⌘K palette, "n" new task, "g x" navigation.
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    function onKey(e: KeyboardEvent) {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setPaletteOpen((v) => !v);
        return;
      }
      const el = e.target as HTMLElement | null;
      if (e.metaKey || e.ctrlKey || e.altKey || el?.closest("input, textarea, select, [contenteditable=true], [role=dialog]")) return;
      if (pendingG.current) {
        pendingG.current = false;
        const item = ALL_NAV.find((n) => n.key === e.key.toLowerCase());
        if (item) {
          e.preventDefault();
          router.push(item.href);
        }
        return;
      }
      if (e.key === "n") {
        e.preventDefault();
        newTask();
        return;
      }
      if (e.key === "g") {
        pendingG.current = true;
        clearTimeout(timer);
        timer = setTimeout(() => (pendingG.current = false), 1200);
      }
    }
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("keydown", onKey);
      clearTimeout(timer);
    };
  }, [router, newTask]);

  // Keep "now", counts and notifications fresh while the tab is visible.
  useEffect(() => {
    const id = setInterval(() => {
      if (document.visibilityState === "visible") router.refresh();
    }, 5 * 60_000);
    return () => clearInterval(id);
  }, [router]);

  return (
    <div className="flex min-h-dvh">
      <a
        href="#main"
        className="sr-only z-50 rounded-md bg-primary px-3 py-2 text-primary-foreground focus:not-sr-only focus:fixed focus:top-2 focus:left-2"
      >
        Skip to content
      </a>
      <aside className="sticky top-0 hidden h-dvh w-60 shrink-0 border-r bg-sidebar lg:block">
        <SidebarContent counts={counts} />
      </aside>

      <Sheet open={mobileOpen} onOpenChange={setMobileOpen}>
        <SheetContent side="left" className="w-72 bg-sidebar p-0">
          <SheetTitle className="sr-only">Navigation</SheetTitle>
          <SheetDescription className="sr-only">Main navigation</SheetDescription>
          <SidebarContent counts={counts} onNavigate={() => setMobileOpen(false)} />
        </SheetContent>
      </Sheet>

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-30 flex h-14 items-center gap-2 border-b bg-background/85 px-3 backdrop-blur supports-[backdrop-filter]:bg-background/70 sm:px-5">
          <Button variant="ghost" size="icon" className="lg:hidden" aria-label="Open navigation" onClick={() => setMobileOpen(true)}>
            <Menu />
          </Button>
          <button
            type="button"
            onClick={() => setPaletteOpen(true)}
            className="flex h-9 w-full max-w-sm items-center gap-2 rounded-lg border bg-card px-3 text-sm text-muted-foreground transition-colors hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none"
          >
            <Search className="size-4" aria-hidden />
            <span className="truncate">Search or jump to…</span>
            <kbd className="ml-auto hidden rounded border px-1.5 text-[10px] sm:inline">⌘K</kbd>
          </button>
          <div className="ml-auto flex items-center gap-1">
            <Button size="sm" onClick={() => newTask()} className="max-sm:size-8 max-sm:px-0">
              <Plus /> <span className="max-sm:sr-only">New task</span>
            </Button>
            <NotificationBell items={notifications.items} unread={notifications.unread} />
            <UserMenu />
          </div>
        </header>
        <main id="main" className="flex-1 px-3 py-5 sm:px-6 lg:px-8 lg:py-7">
          <div className="mx-auto w-full max-w-6xl">{children}</div>
        </main>
      </div>

      <CommandPalette tasks={paletteTasks} open={paletteOpen} onOpenChange={setPaletteOpen} />
    </div>
  );
}

function UserMenu() {
  const { userName, email } = useAppData();
  const { resolvedTheme, setTheme } = useTheme();
  const initials = (userName || email)
    .split(/[\s@.]+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((s) => s[0]?.toUpperCase())
    .join("");

  return (
    <DropdownMenu>
      <DropdownMenuTrigger render={<Button variant="ghost" size="icon" className="rounded-full" aria-label="Account menu" />}>
        <span className="flex size-7 items-center justify-center rounded-full bg-primary text-[11px] font-semibold text-primary-foreground">
          {initials || "?"}
        </span>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-56">
        <DropdownMenuGroup>
          <DropdownMenuLabel className="font-normal">
            <span className="block truncate text-sm font-medium text-foreground">{userName || "Your account"}</span>
            <span className="block truncate text-xs text-muted-foreground">{email}</span>
          </DropdownMenuLabel>
        </DropdownMenuGroup>
        <DropdownMenuSeparator />
        <DropdownMenuItem onClick={() => setTheme(resolvedTheme === "dark" ? "light" : "dark")}>
          {resolvedTheme === "dark" ? <Sun /> : <Moon />} {resolvedTheme === "dark" ? "Light theme" : "Dark theme"}
        </DropdownMenuItem>
        <DropdownMenuItem render={<Link href="/settings" />}>
          <Settings /> Settings
        </DropdownMenuItem>
        <DropdownMenuSeparator />
        <DropdownMenuItem onClick={() => void signOut()}>
          <LogOut /> Sign out
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
