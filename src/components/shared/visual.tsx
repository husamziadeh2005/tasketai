import {
  Award,
  BookOpen,
  Briefcase,
  Code,
  Dumbbell,
  FileText,
  Flag,
  Folder,
  GraduationCap,
  Heart,
  Home,
  Lightbulb,
  Music,
  Repeat,
  Rocket,
  ShoppingCart,
  Star,
  Sun,
  Target,
  User,
  Users,
  Wallet,
  type LucideIcon,
} from "lucide-react";
import type { ColorToken, Priority } from "@/types/database";
import { cn } from "@/lib/utils";
import { priorityLabel } from "@/lib/domain/tasks";

/** Literal class names so Tailwind keeps them. */
export const COLOR_CLASSES: Record<ColorToken, { dot: string; soft: string; text: string; bar: string }> = {
  slate: { dot: "bg-slate-500", soft: "bg-slate-500/12", text: "text-slate-600 dark:text-slate-300", bar: "bg-slate-500" },
  red: { dot: "bg-red-500", soft: "bg-red-500/12", text: "text-red-600 dark:text-red-300", bar: "bg-red-500" },
  orange: { dot: "bg-orange-500", soft: "bg-orange-500/12", text: "text-orange-600 dark:text-orange-300", bar: "bg-orange-500" },
  amber: { dot: "bg-amber-500", soft: "bg-amber-500/14", text: "text-amber-700 dark:text-amber-300", bar: "bg-amber-500" },
  green: { dot: "bg-green-600", soft: "bg-green-600/12", text: "text-green-700 dark:text-green-300", bar: "bg-green-600" },
  teal: { dot: "bg-teal-600", soft: "bg-teal-600/12", text: "text-teal-700 dark:text-teal-300", bar: "bg-teal-600" },
  cyan: { dot: "bg-cyan-600", soft: "bg-cyan-600/12", text: "text-cyan-700 dark:text-cyan-300", bar: "bg-cyan-600" },
  blue: { dot: "bg-blue-600", soft: "bg-blue-600/12", text: "text-blue-700 dark:text-blue-300", bar: "bg-blue-600" },
  indigo: { dot: "bg-indigo-500", soft: "bg-indigo-500/12", text: "text-indigo-600 dark:text-indigo-300", bar: "bg-indigo-500" },
  violet: { dot: "bg-violet-500", soft: "bg-violet-500/12", text: "text-violet-600 dark:text-violet-300", bar: "bg-violet-500" },
  pink: { dot: "bg-pink-500", soft: "bg-pink-500/12", text: "text-pink-600 dark:text-pink-300", bar: "bg-pink-500" },
  rose: { dot: "bg-rose-500", soft: "bg-rose-500/12", text: "text-rose-600 dark:text-rose-300", bar: "bg-rose-500" },
};

export const COLOR_OPTIONS = Object.keys(COLOR_CLASSES) as ColorToken[];

export const ICONS: Record<string, LucideIcon> = {
  folder: Folder,
  "graduation-cap": GraduationCap,
  code: Code,
  rocket: Rocket,
  briefcase: Briefcase,
  "book-open": BookOpen,
  user: User,
  users: Users,
  dumbbell: Dumbbell,
  "file-text": FileText,
  award: Award,
  home: Home,
  heart: Heart,
  lightbulb: Lightbulb,
  target: Target,
  star: Star,
  flag: Flag,
  repeat: Repeat,
  sun: Sun,
  music: Music,
  wallet: Wallet,
  "shopping-cart": ShoppingCart,
};
export const ICON_OPTIONS = Object.keys(ICONS);

export function EntityIcon({ icon, className }: { icon: string; className?: string }) {
  const Icon = ICONS[icon] ?? Folder;
  return <Icon className={className} aria-hidden />;
}

export function ColorDot({ color, className }: { color: ColorToken; className?: string }) {
  return <span aria-hidden className={cn("inline-block size-2 shrink-0 rounded-full", COLOR_CLASSES[color]?.dot ?? "bg-slate-400", className)} />;
}

/** Icon on a soft tinted square, used for projects, categories and habits. */
export function EntityBadge({ icon, color, className }: { icon: string; color: ColorToken; className?: string }) {
  const c = COLOR_CLASSES[color] ?? COLOR_CLASSES.slate;
  return (
    <span className={cn("inline-flex size-7 shrink-0 items-center justify-center rounded-md", c.soft, c.text, className)}>
      <EntityIcon icon={icon} className="size-4" />
    </span>
  );
}

export const PRIORITY_TEXT: Record<Priority, string> = {
  urgent: "text-p-urgent",
  high: "text-p-high",
  medium: "text-p-medium",
  low: "text-p-low",
};
export const PRIORITY_BG: Record<Priority, string> = {
  urgent: "bg-p-urgent",
  high: "bg-p-high",
  medium: "bg-p-medium",
  low: "bg-p-low",
};
export const PRIORITY_BORDER: Record<Priority, string> = {
  urgent: "border-p-urgent",
  high: "border-p-high",
  medium: "border-p-medium",
  low: "border-p-low",
};

/** Four ascending bars; filled count encodes priority (colour is not the only cue). */
export function PriorityGlyph({ priority, className }: { priority: Priority; className?: string }) {
  const filled = { urgent: 4, high: 3, medium: 2, low: 1 }[priority];
  return (
    <span
      role="img"
      aria-label={`${priorityLabel(priority)} priority`}
      title={`${priorityLabel(priority)} priority`}
      className={cn("inline-flex h-3 items-end gap-[2px]", PRIORITY_TEXT[priority], className)}
    >
      {[0, 1, 2, 3].map((i) => (
        <span
          key={i}
          className={cn("w-[3px] rounded-[1px]", i < filled ? "bg-current" : "bg-current opacity-20")}
          style={{ height: `${4 + i * 2.5}px` }}
        />
      ))}
    </span>
  );
}
