import {
  BarChart3,
  CalendarDays,
  ClipboardCheck,
  FolderKanban,
  ListTodo,
  NotebookPen,
  Repeat,
  Settings,
  Sun,
  Target,
  Timer,
  type LucideIcon,
} from "lucide-react";

export interface NavItem {
  href: string;
  label: string;
  icon: LucideIcon;
  /** Single-key shortcut shown in the command palette (g + key). */
  key?: string;
}

export const PRIMARY_NAV: NavItem[] = [
  { href: "/dashboard", label: "My Day", icon: Sun, key: "d" },
  { href: "/tasks", label: "Tasks", icon: ListTodo, key: "t" },
  { href: "/calendar", label: "Calendar", icon: CalendarDays, key: "c" },
  { href: "/projects", label: "Projects", icon: FolderKanban, key: "p" },
  { href: "/goals", label: "Goals", icon: Target, key: "o" },
  { href: "/habits", label: "Habits", icon: Repeat, key: "h" },
  { href: "/focus", label: "Focus", icon: Timer, key: "f" },
  { href: "/notes", label: "Notes", icon: NotebookPen, key: "n" },
];

export const SECONDARY_NAV: NavItem[] = [
  { href: "/analytics", label: "Analytics", icon: BarChart3, key: "a" },
  { href: "/review", label: "Daily review", icon: ClipboardCheck, key: "r" },
  { href: "/settings", label: "Settings", icon: Settings, key: "s" },
];

export const ALL_NAV = [...PRIMARY_NAV, ...SECONDARY_NAV];

export function isActive(pathname: string, href: string) {
  return pathname === href || pathname.startsWith(`${href}/`);
}
