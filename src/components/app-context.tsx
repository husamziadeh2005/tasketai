"use client";

import { createContext, useContext } from "react";
import type { CategoryRow, GoalRow, PreferencesRow, ProjectRow, TagRow } from "@/types/database";
import type { ISODate } from "@/lib/domain/dates";

export interface AppData {
  userName: string;
  email: string;
  timezone: string;
  today: ISODate;
  /** Minutes since local midnight when the page was rendered. */
  nowMinutes: number;
  prefs: PreferencesRow;
  projects: ProjectRow[];
  categories: CategoryRow[];
  tags: TagRow[];
  goals: GoalRow[];
}

const AppDataContext = createContext<AppData | null>(null);

export function AppDataProvider({ value, children }: { value: AppData; children: React.ReactNode }) {
  return <AppDataContext.Provider value={value}>{children}</AppDataContext.Provider>;
}

export function useAppData(): AppData {
  const ctx = useContext(AppDataContext);
  if (!ctx) throw new Error("useAppData must be used inside AppDataProvider");
  return ctx;
}

/** Lookup helpers for ids shown in lists. */
export function useLookup() {
  const { projects, categories, tags, goals } = useAppData();
  return {
    project: (id: string | null | undefined) => (id ? projects.find((p) => p.id === id) : undefined),
    category: (id: string | null | undefined) => (id ? categories.find((c) => c.id === id) : undefined),
    tag: (id: string) => tags.find((t) => t.id === id),
    goal: (id: string) => goals.find((g) => g.id === id),
  };
}
